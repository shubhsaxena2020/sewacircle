"""Scheme eligibility checker: deterministic rules, no LLM, nothing stored.

The data (data/schemes.json) is a set of SIMPLIFIED DEMO rules for well-known government youth schemes. A rule is
``checked: true`` only if its official page was read and states it (a scheme only if all its rules are, with ``checked_on`` and
``source_page``); the result is never an official eligibility decision. Every rule evaluates to one of three states, a scheme rolls up to one of three verdicts:

* rule:   ``pass`` | ``fail`` | ``unknown`` (a needed fact has not been given yet)
* scheme: ``eligible`` (every rule passes) | ``not_eligible`` (at least one rule fails) | ``need_info`` (no fail, at least one unknown)

Unknown never becomes "not eligible". The explanation of each rule is rendered from the templates in the same data
file, so the text always matches the numbers that were checked.

Privacy: ``declared`` (income band, category, gender, student, bank account) is a plain argument. It is read, never
written anywhere: no module in this file touches the profile store, and the API layer does not keep it.
"""
from __future__ import annotations

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal, Mapping

from .models import EDUCATION_ORDER, Profile

DATA_PATH = Path(__file__).resolve().parent / "data" / "schemes.json"
Lang = Literal["en", "hi"]
RULE_TYPES = ("age_range", "education_min", "domicile", "district_in", "income_max", "category_in", "student_status", "bank_account")
DECLARED_FIELDS = ("income_band", "category", "gender", "student", "bank_account")
CONFIDENCE = ("high", "medium", "low")
KINDS = ("apprenticeship", "skilling", "internship", "volunteering", "state_skilling", "self_employment")
HOME_STATE = "Uttar Pradesh"


@lru_cache(maxsize=1)
def load() -> dict[str, Any]:
    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    validate(data)
    return data


def validate(data: Mapping[str, Any]) -> None:
    """Raise ValueError if the data file breaks its own contract (used at load time and by the tests)."""
    for key in ("disclaimer", "privacy"):
        if set(data[key]) != {"en", "hi"} or not all(data[key].values()):
            raise ValueError(f"{key} needs en and hi")
    bands = [o["value"] for o in data["fields"]["income_band"]["options"]]
    if set(data["fields"]) != set(DECLARED_FIELDS):
        raise ValueError("fields must be exactly " + ", ".join(DECLARED_FIELDS))
    if set(data["education"]) != set(EDUCATION_ORDER):
        raise ValueError("education labels must cover the education levels")
    seen: set[str] = set()
    for s in data["schemes"]:
        sid = s["id"]
        if sid in seen:
            raise ValueError("duplicate scheme id " + sid)
        seen.add(sid)
        if not isinstance(s["checked"], bool) or s["checked"] != all(r.get("checked") is True for r in s["rules"]):
            raise ValueError(f"{sid}: scheme checked must be true exactly when every rule is checked")
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(s.get("checked_on", ""))) or not str(s.get("source_page", "")).startswith("https://"):
            raise ValueError(f"{sid}: needs checked_on (YYYY-MM-DD) and an https source_page")
        if "status_note" in s and (set(s["status_note"]) != {"en", "hi"} or not all(s["status_note"].values())):
            raise ValueError(f"{sid}: status_note needs en and hi")
        if not str(s.get("source_url", "")).startswith("https://"):
            raise ValueError(f"{sid}: source_url must be an https official site")
        if s["kind"] not in KINDS:
            raise ValueError(f"{sid}: unknown kind {s['kind']}")
        for key in ("name", "summary"):
            if set(s[key]) != {"en", "hi"} or not all(s[key].values()):
                raise ValueError(f"{sid}: {key} needs en and hi")
        if set(s["documents"]) != {"en", "hi"} or not s["documents"]["en"] or len(s["documents"]["en"]) != len(s["documents"]["hi"]):
            raise ValueError(f"{sid}: documents need matching en and hi lists")
        if not s["rules"]:
            raise ValueError(f"{sid}: at least one rule")
        for r in s["rules"]:
            t = r["type"]
            if t not in RULE_TYPES:
                raise ValueError(f"{sid}: unknown rule type {t}")
            if r.get("confidence") not in CONFIDENCE:
                raise ValueError(f"{sid}: rule {t} needs a confidence")
            if not isinstance(r.get("checked"), bool) or not r.get("note"):
                raise ValueError(f"{sid}: rule {t} needs a checked flag and a note naming what was read")
            if t not in data["templates"]:
                raise ValueError(f"{sid}: no template for {t}")
            if t == "age_range" and r.get("min") is None and r.get("max") is None:
                raise ValueError(f"{sid}: age_range needs min or max")
            if t == "education_min" and r["level"] not in EDUCATION_ORDER:
                raise ValueError(f"{sid}: bad education level")
            if t == "domicile" and r["state"] != HOME_STATE:
                raise ValueError(f"{sid}: only {HOME_STATE} domicile is modelled")
            if t == "district_in" and not r["districts"]:
                raise ValueError(f"{sid}: district_in needs districts")
            if t == "income_max" and r["band"] not in bands:
                raise ValueError(f"{sid}: unknown income band")
            if t == "category_in":
                cats = {o["value"] for o in data["fields"]["category"]["options"]}
                genders = {o["value"] for o in data["fields"]["gender"]["options"]}
                if not r["categories"] or not set(r["categories"]) <= cats or r.get("or_gender", "female") not in genders:
                    raise ValueError(f"{sid}: bad category_in")
            if t == "student_status" and r["required"] not in ("student", "not_student"):
                raise ValueError(f"{sid}: bad student_status")


def _opt_label(data: Mapping[str, Any], field: str, value: str, lang: Lang) -> str:
    return next(o[lang] for o in data["fields"][field]["options"] if o["value"] == value)


def _student(profile: Profile, declared: Mapping[str, str]) -> bool | None:
    """Declared answer wins; otherwise an undergraduate course means studying; anything else is not known."""
    if declared.get("student") in ("yes", "no"):
        return declared["student"] == "yes"
    return True if profile.education == "ug_student" else None


def evaluate_rule(rule: Mapping[str, Any], profile: Profile, declared: Mapping[str, str], lang: Lang = "en",
                  data: Mapping[str, Any] | None = None) -> dict[str, Any]:
    """One rule -> {type, status, text, approximate, confidence, note, needs}. ``needs`` is the declared field to ask for, or None."""
    data = data or load()
    t = rule["type"]
    tpl = data["templates"][t]
    status: str
    needs: str | None = None
    if t == "age_range":
        lo, hi = rule.get("min"), rule.get("max")
        status = "pass" if (lo is None or profile.age >= lo) and (hi is None or profile.age <= hi) else "fail"
        if lo is not None and hi is not None:
            text = tpl[status][lang].format(age=profile.age, range=tpl["range_both"][lang].format(min=lo, max=hi))
        else:   # open ended: "meets the minimum of 14" reads better than "is within 14 or above"
            text = tpl[f"{status}_{'min' if lo is not None else 'max'}"][lang].format(age=profile.age, min=lo, max=hi)
    elif t == "education_min":
        status = "pass" if EDUCATION_ORDER.index(profile.education) >= EDUCATION_ORDER.index(rule["level"]) else "fail"
        text = tpl[status][lang].format(need=data["education"][rule["level"]][lang], have=data["education"][profile.education][lang])
    elif t == "domicile":
        status = "pass" if profile.domicile_up else "fail"
        text = tpl[status][lang].format(state=rule["state"])
    elif t == "district_in":
        listed = ", ".join(rule["districts"])
        if not profile.district.strip():
            status = "unknown"
        else:
            status = "pass" if profile.district.strip().lower() in {d.lower() for d in rule["districts"]} else "fail"
        text = tpl[status][lang].format(list=listed, district=profile.district.strip())
    elif t == "income_max":
        bands = [o["value"] for o in data["fields"]["income_band"]["options"]]
        have = declared.get("income_band")
        limit = _opt_label(data, "income_band", rule["band"], lang)
        if have not in bands:
            status, needs = "unknown", "income_band"
            text = tpl["unknown"][lang].format(limit=limit)
        else:
            status = "pass" if bands.index(have) <= bands.index(rule["band"]) else "fail"
            text = tpl[status][lang].format(limit=limit, have=_opt_label(data, "income_band", have, lang))
    elif t == "category_in":
        cats, gender_ok = rule["categories"], rule.get("or_gender")
        cat, gender = declared.get("category"), declared.get("gender")
        names = [_opt_label(data, "category", c, lang) for c in cats]
        if gender_ok:
            names.append(tpl["or_women"][lang])
        listed = ", ".join(names)
        if cat in cats or (gender_ok and gender == gender_ok):
            status = "pass"
        elif cat is not None and (not gender_ok or gender is not None):
            status = "fail"
        else:
            status = "unknown"
            needs = "category" if cat is None else "gender"
        if status == "unknown":
            text = tpl["unknown"][lang].format(list=listed)
        else:
            have = _opt_label(data, "gender", gender, lang) if cat not in cats and gender_ok and gender == gender_ok else _opt_label(data, "category", cat, lang)
            text = tpl[status][lang].format(list=listed, have=have)
    elif t == "student_status":
        want_student = rule["required"] == "student"
        s = _student(profile, declared)
        if s is None:
            status, needs = "unknown", "student"
            text = tpl["unknown_" + rule["required"]][lang]
        else:
            status = "pass" if s == want_student else "fail"
            text = tpl[f"{status}_{rule['required']}"][lang]
    else:  # bank_account
        have = declared.get("bank_account")
        if have not in ("yes", "no"):
            status, needs = "unknown", "bank_account"
        else:
            status = "pass" if have == "yes" else "fail"
        text = tpl[status][lang]
    return {"type": t, "status": status, "text": text, "confidence": rule["confidence"], "approximate": rule["confidence"] != "high",
            "note": rule.get("note", ""), "needs": needs}


def evaluate_scheme(scheme: Mapping[str, Any], profile: Profile, declared: Mapping[str, str], lang: Lang = "en",
                    data: Mapping[str, Any] | None = None) -> dict[str, Any]:
    data = data or load()
    rules = [evaluate_rule(r, profile, declared, lang, data) for r in scheme["rules"]]
    statuses = {r["status"] for r in rules}
    verdict = "not_eligible" if "fail" in statuses else "need_info" if "unknown" in statuses else "eligible"
    missing = [] if verdict != "need_info" else sorted({r["needs"] for r in rules if r["needs"]}, key=DECLARED_FIELDS.index)
    return {"id": scheme["id"], "name": scheme["name"][lang], "kind": scheme["kind"], "summary": scheme["summary"][lang], "verdict": verdict,
            "rules": rules, "missing_fields": missing, "documents": list(scheme["documents"][lang]),
            "source_url": scheme["source_url"], "source_page": scheme["source_page"], "checked": scheme["checked"], "checked_on": scheme["checked_on"],
            "status_note": scheme["status_note"][lang] if "status_note" in scheme else None}


def rule_fields(rule: Mapping[str, Any]) -> tuple[str, ...]:
    """The self-declared fields a rule can read."""
    t = rule["type"]
    return (("income_band",) if t == "income_max" else ("category",) + (("gender",) if rule.get("or_gender") else ()) if t == "category_in"
            else ("student",) if t == "student_status" else ("bank_account",) if t == "bank_account" else ())


def questions(results: list[dict[str, Any]], lang: Lang, data: Mapping[str, Any] | None = None,
              declared: Mapping[str, str] | None = None) -> list[dict[str, Any]]:
    """The extra facts worth asking for: fields a still-undecided (need_info) scheme is waiting for (``needed_by`` lists them),
    plus fields the youth already answered (``needed_by`` empty) so an answer can be changed or cleared."""
    data = data or load()
    asked: dict[str, list[str]] = {}
    for r in results:
        for f in r["missing_fields"]:
            asked.setdefault(f, []).append(r["id"])
    used = {f for s in data["schemes"] for r in s["rules"] for f in rule_fields(r)}
    for f in (declared or {}):
        if f in used:
            asked.setdefault(f, [])
    return [{"field": f, "label": data["fields"][f]["label"][lang], "options": [{"value": o["value"], "label": o[lang]} for o in data["fields"][f]["options"]],
             "needed_by": asked[f]} for f in DECLARED_FIELDS if f in asked]


def check(profile: Profile, declared: Mapping[str, str] | None = None, lang: Lang = "en") -> dict[str, Any]:
    """Every scheme against the profile and the (session-only) declared answers."""
    data = load()
    decl = {k: v for k, v in (declared or {}).items() if k in DECLARED_FIELDS and v}
    results = [evaluate_scheme(s, profile, decl, lang, data) for s in data["schemes"]]
    counts = {v: sum(1 for r in results if r["verdict"] == v) for v in ("eligible", "need_info", "not_eligible")}
    return {"youth_id": profile.youth_id, "lang": lang, "disclaimer": data["disclaimer"][lang], "privacy": data["privacy"][lang], "counts": counts,
            "schemes": results, "questions": questions(results, lang, data, decl), "stored": False}
