"""Skill-gap "what if": re-run the real match on a COPY of the profile and record with a skill or some verified hours added.

Nothing here has its own scoring. It calls ``match.match_all`` twice (as-is and hypothetical) and reports the difference, so every
number a youth sees is one the Pathway page would show after the same change. Nothing stored is mutated: the profile and the
record are copied, and the hypothetical hours are one synthetic entry in the COPY (no skills, so no skill relevance is invented).

What counts as "opens up" (stated in the response ``rule``)
  unlocked      a row that is locked now and open after (only verified hours can do this: eligibility has no skill rule)
  newly_strong  an open row that rises to STRONG_MATCH (60, the agent's default minimum) or more from below it
  opens         unlocked + newly_strong, counted once each
Held postings (scam-shield, reported drives) stay locked in both runs, so they are never unlocked or suggested.
"""
from __future__ import annotations

import re
from datetime import date, datetime
from typing import Iterable, Literal, Mapping, Optional, Union

from ..taxonomy import SKILLS
from . import seed
from .agent import gap_candidates
from .match import VERIFIED_HOURS_REF, match_all
from .models import Opportunity, OppMatch, Profile, VerifiedEntry, VerifiedRecord
from .skilllex import canon, lexicon_terms

STRONG_MATCH = 60
MAX_HOURS = 24
MAX_SKILLS = 5
TOP_N = 10
SUGGEST_PER_ASK = 2
CHANGED_CAP = 20
SUGGEST_CHIPS = 5
HOURS_CHIP = 8

NOTE_EN = ("This is a projection from the listings open today, not a promise of selection. Organisers decide who is chosen, and "
           "listings, seats and deadlines can change.")
NOTE_HI = ("यह आज खुले अवसरों के आधार पर अनुमान है, चयन का वादा नहीं। चयन संस्था तय करती है, और अवसर, सीटें और अंतिम तिथियाँ बदल सकती हैं।")
RULE_EN = ("Opens up = a locked row that becomes open, plus an open row that rises to 60% or more. Scores come from the same match as the "
           "Pathway page; only added verified hours can unlock a row.")
RULE_HI = ("खुलना = बंद पंक्ति का खुल जाना, और खुली पंक्ति का 60% या उससे ऊपर पहुँच जाना। अंक वही हैं जो पाथवे पेज पर दिखते हैं; "
           "केवल जोड़े गए सत्यापित घंटे ही बंद पंक्ति खोल सकते हैं।")

# Hindi names for the skills a youth is most likely to pick. Anything else keeps its English label (skills are mostly loan words).
SKILL_HI = {
    "ms excel": "एमएस एक्सेल", "excel formulas": "एक्सेल फ़ॉर्मूले", "python": "पायथन", "canva": "कैनवा", "typing": "टाइपिंग",
    "computer basics": "कंप्यूटर की बुनियादी जानकारी", "data entry": "डेटा एंट्री", "social media": "सोशल मीडिया", "communication": "संवाद कौशल",
    "english": "अंग्रेज़ी", "hindi": "हिंदी", "public speaking": "सार्वजनिक भाषण", "first aid": "प्राथमिक चिकित्सा", "first_aid": "प्राथमिक चिकित्सा",
    "health_education": "स्वास्थ्य शिक्षा", "hygiene_promotion": "स्वच्छता प्रचार", "documentation_reporting": "दस्तावेज़ और रिपोर्टिंग",
    "community_mobilisation": "सामुदायिक सहभागिता", "team_leadership": "टीम नेतृत्व", "customer service": "ग्राहक सेवा", "sales": "बिक्री",
    "testing": "टेस्टिंग", "selenium": "सेलेनियम", "html": "एचटीएमएल", "css": "सीएसएस", "javascript": "जावास्क्रिप्ट",
    "content writing": "कंटेंट लेखन", "field survey": "क्षेत्र सर्वेक्षण", "data collection": "डेटा संग्रह", "documentation": "दस्तावेज़ीकरण",
    "digital marketing": "डिजिटल मार्केटिंग", "tech_digital_support": "डिजिटल सहायता", "event_coordination": "कार्यक्रम समन्वय",
    "teaching_literacy": "शिक्षण और साक्षरता", "graphic_design": "ग्राफ़िक डिज़ाइन", "photography_video": "फ़ोटो और वीडियो",
}


def skill_label(skill: str, lang: str = "en") -> str:
    if lang == "hi" and skill in SKILL_HI:
        return SKILL_HI[skill]
    return SKILLS.get(skill, skill.replace("_", " "))


def _all_have(profile: Profile, record: VerifiedRecord) -> set[str]:
    from .match import _person_skills
    return _person_skills(profile, record)


def normalise_skills(raw: Iterable[str]) -> list[str]:
    """Canonical forms (alias folded, taxonomy id when one exists), unique, blanks dropped, at most MAX_SKILLS."""
    out: list[str] = []
    for r in raw:
        c = canon(r) if r and r.strip() else ""
        if c and c not in out:
            out.append(c)
    return out[:MAX_SKILLS]


def lookup(q: str, lang: str = "en", limit: int = 8) -> list[dict]:
    """Autocomplete: skills (lexicon terms and taxonomy labels) containing the typed text, prefix matches first. Each row gives the
    canonical skill the what-if will use, so what the youth picks is what is projected."""
    q = re.sub(r"\s+", " ", (q or "").strip().lower())
    if len(q) < 1:
        return []
    cands: dict[str, str] = {}
    for t in lexicon_terms():
        cands.setdefault(canon(t), t)
    for sid, lab in SKILLS.items():
        cands.setdefault(sid, lab)
    rows = []
    for key, shown in cands.items():
        lab_en, lab_hi = skill_label(key, "en"), skill_label(key, "hi")
        hay = [key.lower(), key.replace("_", " ").lower(), lab_en.lower(), lab_hi.lower(), shown.lower()]
        if any(q in h for h in hay):
            starts = any(h.startswith(q) or any(w.startswith(q) for w in h.split()) for h in hay)
            rows.append((0 if starts else 1, len(lab_en), lab_en, key, lab_hi))
    rows.sort()
    return [{"skill": k, "label": skill_label(k, lang)} for _, _, _, k, _ in rows[:limit]]


# ---------------------------------------------------------------- the projection

def _summary(ms: list[OppMatch]) -> dict:
    open_ = [m for m in ms if not m.locked]
    by_type: dict[str, int] = {}
    for m in open_:
        by_type[m.type] = by_type.get(m.type, 0) + 1
    top = sorted((m.percent for m in open_), reverse=True)[:TOP_N]
    return {"open": len(open_), "by_type": by_type, "strong": sum(1 for m in open_ if m.percent >= STRONG_MATCH),
            "avg_top10": round(sum(top) / len(top), 1) if top else 0.0}


def _hypothetical(profile: Profile, record: VerifiedRecord, skills: list[str], hours: float) -> tuple[Profile, VerifiedRecord]:
    prof = profile.model_copy(deep=True)
    prof.skills = [*prof.skills, *[s for s in skills if s not in prof.skills]]
    rec = record.model_copy(deep=True)
    if hours > 0:
        rec.entries.append(VerifiedEntry(opportunity_id="whatif-projection", title="Projection", hours=float(hours), skills=[],
                                         confirmed_by="projection (not a real confirmation)", confirmed_at=datetime(2000, 1, 1)))
    return prof, rec


def _row(opp_id: str, m: OppMatch) -> dict:
    return {"id": opp_id, "type": m.type, "title": m.title, "org_name": m.org_name}


def _moved(b: OppMatch, a: OppMatch) -> list[dict]:
    bb = {p.key: p for p in b.parts}
    out = []
    for p in a.parts:
        q = bb.get(p.key)
        if q is not None and q.score != p.score:
            out.append({"key": p.key, "before": q.score, "after": p.score, "weight": p.weight})
    return out


def _closers(opps: list[Opportunity], before: dict[str, OppMatch], held: set[str], profile: Profile, record: VerifiedRecord,
             skill: Optional[str], lang: str) -> list[dict]:
    """On-platform ways to get a skill (or hours when skill is None): free, open, not held, not locked for this person.
    Same candidate logic as the overnight agent's skill-gap closer (agent.gap_candidates)."""
    if skill is None:
        cands = gap_candidates(opps, before, [], True, profile.age, done=held, free_only=True)
        way_en, way_hi = "Volunteer drive that earns verified hours", "स्वयंसेवा अभियान जिससे सत्यापित घंटे मिलते हैं"
    else:
        missing = list({skill, skill.replace("_", " "), SKILLS.get(skill, skill), skill_label(skill, "en")})
        cands = gap_candidates(opps, before, missing, False, profile.age, done=held, free_only=True, teaches_only=True)
        way_en, way_hi = "Free " + "{kind}" + " that builds it", "निःशुल्क {kind} जो यह कौशल सिखाता है"
    kind_en = {"workshop": "workshop", "program": "programme", "volunteer_drive": "volunteer drive"}
    kind_hi = {"workshop": "कार्यशाला", "program": "कौशल कार्यक्रम", "volunteer_drive": "स्वयंसेवा अभियान"}
    out = []
    for _, oid, o in cands[:SUGGEST_PER_ASK]:
        m = before[oid]
        why = (way_hi if lang == "hi" else way_en)
        why = why.replace("{kind}", (kind_hi if lang == "hi" else kind_en)[o.type])
        out.append({**_row(oid, m), "percent": m.percent, "free": True, "why": why})
    return out


def whatif(profile: Profile, record: VerifiedRecord, add_skills: Iterable[str], add_verified_hours: float, lang: Literal["en", "hi"] = "en",
           today: Optional[date] = None, held: Union[Iterable[str], Mapping[str, tuple]] = (),
           opps: Optional[list[Opportunity]] = None) -> dict:
    from .config import demo_today
    today = today or demo_today()
    opps = opps if opps is not None else seed.list_opportunities()
    hours = max(0.0, min(float(MAX_HOURS), float(add_verified_hours or 0)))
    skills = normalise_skills(add_skills)
    have = _all_have(profile, record)
    held_ids = set(held)

    before = match_all(profile, opps, record, lang, today, held=held)
    hp, hr = _hypothetical(profile, record, skills, hours)
    after = match_all(hp, opps, hr, lang, today, held=held)
    b_by, a_by = {m.opportunity_id: m for m in before}, {m.opportunity_id: m for m in after}

    unlocked, changed, strong_new = [], [], []
    for oid, b in b_by.items():
        a = a_by[oid]
        if oid in held_ids:
            continue
        if b.locked and not a.locked:
            unlocked.append({**_row(oid, a), "was_locked": b.locked, "percent": a.percent, "strong": a.percent >= STRONG_MATCH})
        elif not b.locked and not a.locked and a.percent != b.percent:
            crosses = b.percent < STRONG_MATCH <= a.percent
            if crosses:
                strong_new.append(oid)
            changed.append({**_row(oid, a), "before": b.percent, "after": a.percent, "delta": a.percent - b.percent,
                            "moved": _moved(b, a), "crosses_strong": crosses})
    changed.sort(key=lambda r: (-abs(r["delta"]), r["title"]))
    unlocked.sort(key=lambda r: (-r["percent"], r["title"]))
    sb, sa = _summary(before), _summary(after)

    suggest_skills = []
    for s in skills:
        held_it = s in have
        suggest_skills.append({"skill": s, "label": skill_label(s, lang), "already_have": held_it,
                               "known": s in SKILLS or s in lexicon_terms(),
                               "ways": [] if held_it else _closers(opps, b_by, held_ids, profile, record, s, lang)})
    return {
        "youth_id": profile.youth_id, "lang": lang, "as_of": today.isoformat(),
        "request": {"add_skills": skills, "add_verified_hours": hours, "current_verified_hours": record.hours},
        "before": sb, "after": sa,
        "delta": {"open": sa["open"] - sb["open"], "unlocked": len(unlocked), "newly_strong": len(strong_new),
                  "opens": len(unlocked) + len(strong_new), "avg_top10": round(sa["avg_top10"] - sb["avg_top10"], 1)},
        "unlocked": unlocked, "changed": changed[:CHANGED_CAP], "changed_total": len(changed),
        "suggest": {"skills": suggest_skills, "hours": _closers(opps, b_by, held_ids, profile, record, None, lang) if hours > 0 else []},
        "rule": RULE_HI if lang == "hi" else RULE_EN, "note": NOTE_HI if lang == "hi" else NOTE_EN,
    }


def suggestions(profile: Profile, record: VerifiedRecord, lang: Literal["en", "hi"] = "en", today: Optional[date] = None,
                held: Union[Iterable[str], Mapping[str, tuple]] = (), opps: Optional[list[Opportunity]] = None) -> dict:
    """Top single skills by how many opportunities each would open (ties: bigger summed percent gain), plus the +8 hours option.
    Candidates are the skills listed (required or nice) by open, non-held listings that the person does not already have."""
    from .config import demo_today
    today = today or demo_today()
    opps = opps if opps is not None else seed.list_opportunities()
    held_ids = set(held)
    have = _all_have(profile, record)
    before = match_all(profile, opps, record, lang, today, held=held)
    b_by = {m.opportunity_id: m for m in before}
    listed: dict[str, set[str]] = {}
    for o in opps:
        if o.id in held_ids:
            continue
        for s in [*o.skills_required, *o.skills_nice]:
            c = canon(s)
            if c and c not in have:
                listed.setdefault(c, set()).add(o.id)
    drives = [o for o in opps if o.type == "volunteer_drive"]
    sb = _summary(before)
    scored = []
    for s, ids in listed.items():
        sub = [o for o in opps if o.id in ids] + [o for o in drives if o.id not in ids]     # a skill can only move rows that list it (drives: via the taxonomy)
        hp, hr = _hypothetical(profile, record, [s], 0)
        after = {m.opportunity_id: m for m in match_all(hp, sub, hr, lang, today, held=held)}
        opens = gain = 0
        for oid, a in after.items():
            b = b_by[oid]
            if oid in held_ids or a.locked or b.locked:
                continue
            gain += a.percent - b.percent
            opens += 1 if b.percent < STRONG_MATCH <= a.percent else 0
        if opens or gain > 0:
            scored.append((-opens, -gain, s, opens, gain))
    scored.sort()
    chips = [{"kind": "skill", "skill": s, "label": skill_label(s, lang), "opens": o, "total_gain": g}
             for _, _, s, o, g in scored[:SUGGEST_CHIPS]]
    h = whatif(profile, record, [], HOURS_CHIP, lang, today, held, opps)
    hours_chip = {"kind": "hours", "add_verified_hours": HOURS_CHIP, "opens": h["delta"]["opens"], "unlocked": h["delta"]["unlocked"],
                  "avg_top10": h["delta"]["avg_top10"], "reference_hours": VERIFIED_HOURS_REF}
    return {"youth_id": profile.youth_id, "lang": lang, "skills": chips, "hours": hours_chip, "current": sb,
            "rule": RULE_HI if lang == "hi" else RULE_EN, "note": NOTE_HI if lang == "hi" else NOTE_EN}
