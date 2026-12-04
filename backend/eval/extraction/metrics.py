"""Offline metrics for the extraction eval. Pure functions: no network, no LLM, no I/O beyond reading the fixture.

Scoring contract
----------------
A *role* is a staffable function with a headcount; the free-text `role` name is NOT scored. Roles are
matched on their canonical TAXONOMY SKILL SETS (app.taxonomy.SKILLS), exactly as R2-nlp-hindi.md and
the B-lane card require ("role recall and precision on taxonomy skills").

Matching rule (one-to-one, deterministic)
    For each (gold_role, predicted_role) pair compute

        score = |G & P| / |G | P|          (Jaccard over taxonomy skill ids)
              1.0                          if G is empty and P is empty   (open role, open prediction)
              0.5                          if G is empty and P non-empty  (gold is open to any volunteer,
                                                                          so any staffable prediction fits)
              0.0                          if G is non-empty and P is empty (a prediction that names no
                                                                          skill cannot be credited with one)

    Candidate pairs with score > 0 are taken greedily, highest score first (ties broken by gold index,
    then prediction index), each gold role and each prediction used at most once. A role takes at most
    one match: duplicate predictions for the same function are therefore counted as spurious, which is
    the intended behaviour (they would over-staff the roster).

An empty `skills` list on a gold role means "open to any volunteer"; it is still a role with a count.
Every count of gold roles enters the recall denominator, so omitting an open role costs recall.

Degenerate denominators
    recall is None when there are no gold roles; precision is None when nothing was predicted.
    Rates are None rather than 0.0 so an empty run cannot look like a bad run.

Guard on small n
    `aggregate` reports raw counts next to every rate. There are 30 briefs; no p-values, no confidence
    intervals, no "significant" claims are produced here (R6: descriptive only).
"""
from __future__ import annotations

import hashlib
import json
import unicodedata
from pathlib import Path
from typing import Any, Iterable

HERE = Path(__file__).resolve().parent
BRIEFS_PATH = HERE / "briefs.json"
LAST_RUN_PATH = HERE / "last_run.json"

LANGS: tuple[str, ...] = ("hi", "en", "hinglish")


# ---------------------------------------------------------------- fixture freezing
def canonical_json(obj: Any) -> str:
    """Canonical form used for the fixture hash: UTF-8, sorted keys, no extra whitespace."""
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def payload_sha256(briefs: list[dict]) -> str:
    """SHA-256 (64 hex chars) over the canonical JSON of the frozen brief list.

    Hashing the *payload* rather than the file bytes means reformatting the JSON (indent, key order,
    a trailing newline) does not change the identity of the test set; editing any label does.
    """
    return hashlib.sha256(canonical_json(briefs).encode("utf-8")).hexdigest()


def file_sha256(path: str | Path = BRIEFS_PATH) -> str:
    """SHA-256 over the raw bytes of the file on disk (differs from the payload hash if reformatted)."""
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def load_briefs(path: str | Path = BRIEFS_PATH) -> dict:
    """Load and freeze the fixture. Returns the parsed document plus computed hashes.

    `metadata["sha256_of_briefs_payload"]` is filled here, at load, never hand-written into the file.
    """
    p = Path(path)
    data = json.loads(p.read_text(encoding="utf-8"))
    briefs = data["briefs"]
    sha = payload_sha256(briefs)
    meta = dict(data.get("metadata", {}))
    meta["sha256_of_briefs_payload"] = sha
    return {
        "metadata": meta,
        "briefs": briefs,
        "sha256": sha,
        "file_sha256": file_sha256(p),
        "path": str(p),
        "valid": validate(briefs, meta),
    }


# ---------------------------------------------------------------- text helpers
def norm_text(s: str | None) -> str:
    """NFC + collapse runs of whitespace. Used only for span comparison, never to rewrite briefs."""
    if not s:
        return ""
    return " ".join(unicodedata.normalize("NFC", s).split())


def role_skills(role: dict) -> list[str]:
    """Accept both the fixture/ExtractionResult key (`skills`) and `required_skills`."""
    return list(role.get("skills") or role.get("required_skills") or [])


def _skill_set(role: dict) -> frozenset[str]:
    return frozenset(role_skills(role))


def pair_score(gold: dict, pred: dict) -> float:
    g, p = _skill_set(gold), _skill_set(pred)
    if not g and not p:
        return 1.0
    if not g:
        return 0.5
    if not p:
        return 0.0
    return len(g & p) / len(g | p)


def match_roles(gold_roles: list[dict], pred_roles: list[dict]) -> list[tuple[int, int, float]]:
    """Greedy one-to-one match on taxonomy skill overlap. Returns (gold_idx, pred_idx, score)."""
    cands: list[tuple[float, int, int]] = []
    for gi, g in enumerate(gold_roles):
        for pi, p in enumerate(pred_roles):
            s = pair_score(g, p)
            if s > 0:
                cands.append((s, gi, pi))
    cands.sort(key=lambda t: (-t[0], t[1], t[2]))
    used_g: set[int] = set()
    used_p: set[int] = set()
    out: list[tuple[int, int, float]] = []
    for s, gi, pi in cands:
        if gi in used_g or pi in used_p:
            continue
        used_g.add(gi)
        used_p.add(pi)
        out.append((gi, pi, s))
    out.sort(key=lambda t: t[0])
    return out


def is_abstain(pred: dict) -> bool:
    """An item is an abstention when the system explicitly flags it or returns no roles at all."""
    if pred.get("abstain") is True:
        return True
    return not pred.get("roles")


# ---------------------------------------------------------------- per-item scoring
def score_item(brief: dict, pred: dict) -> dict:
    """Score one brief against one prediction (ExtractionResult-like dict)."""
    gt = brief["ground_truth"]
    gold_roles = gt["roles"]
    pred_roles = pred.get("roles") or []
    text = brief["brief_text"]

    pairs = match_roles(gold_roles, pred_roles)
    matched_g = {g for g, _, _ in pairs}
    matched_p = {p for _, p, _ in pairs}

    count_within1 = count_exact = ev_exact = ev_verbatim = 0
    misses: list[dict] = []
    for gi, pi, s in pairs:
        g, p = gold_roles[gi], pred_roles[pi]
        try:
            delta = abs(int(g["count"]) - int(p["count"]))
        except (KeyError, TypeError, ValueError):
            delta = 10**6
        if delta <= 1:
            count_within1 += 1
        if delta == 0:
            count_exact += 1
        pe = norm_text(p.get("evidence_span"))
        ge = norm_text(g.get("evidence_span"))
        if pe and pe == ge:
            ev_exact += 1
        elif pe and pe in norm_text(text) and pe in ge:
            # a shorter, still exact, substring of the gold span is accepted as an exact match
            ev_exact += 1
        if pe and pe in norm_text(text):
            ev_verbatim += 1
        if delta > 1 or not pe:
            misses.append({"gold_role": g.get("role"), "gold_count": g.get("count"),
                           "pred_role": p.get("role"), "pred_count": p.get("count"),
                           "count_delta": delta if delta < 10**6 else None,
                           "evidence_span": pe})

    return {
        "id": brief["id"],
        "language": brief["language"],
        "gold_roles": len(gold_roles),
        "pred_roles": len(pred_roles),
        "matched": len(pairs),
        "missed_gold": [gold_roles[gi].get("role") for gi in range(len(gold_roles)) if gi not in matched_g],
        "spurious": [pred_roles[pi].get("role") for pi in range(len(pred_roles)) if pi not in matched_p],
        "count_within1": count_within1,
        "count_exact": count_exact,
        "evidence_exact": ev_exact,
        "evidence_verbatim": ev_verbatim,
        "abstained": is_abstain(pred),
        "gold_abstain": bool(gt.get("abstain")),
        "needs_decision": list(pred.get("needs_decision") or []),
        "pair_misses": misses,
        "error": pred.get("error", ""),
    }


# ---------------------------------------------------------------- aggregation
def _rate(num: int, den: int) -> float | None:
    return round(num / den, 4) if den else None


def aggregate(rows: list[dict]) -> dict:
    """Aggregate per-item rows. All rates are None when their denominator is 0."""
    gold = sum(r["gold_roles"] for r in rows)
    pred = sum(r["pred_roles"] for r in rows)
    matched = sum(r["matched"] for r in rows)
    paired = matched
    # abstention accounting is defined on items; precision on non-abstained items uses role counts
    non_abs = [r for r in rows if not r["abstained"]]
    na_gold = sum(r["gold_roles"] for r in non_abs)
    na_pred = sum(r["pred_roles"] for r in non_abs)
    na_matched = sum(r["matched"] for r in non_abs)
    return {
        "items": len(rows),
        "gold_roles": gold,
        "pred_roles": pred,
        "matched": matched,
        "role_recall": _rate(matched, gold),
        "role_precision": _rate(matched, pred),
        "role_f1": _rate(2 * matched, gold + pred),
        "count_within1_rate": _rate(sum(r["count_within1"] for r in rows), paired),
        "count_exact_rate": _rate(sum(r["count_exact"] for r in rows), paired),
        "evidence_exact_rate": _rate(sum(r["evidence_exact"] for r in rows), paired),
        "evidence_verbatim_rate": _rate(sum(r["evidence_verbatim"] for r in rows), paired),
        "abstained_items": len(rows) - len(non_abs),
        "abstention_rate": _rate(len(rows) - len(non_abs), len(rows)),
        "gold_abstain_items": sum(1 for r in rows if r["gold_abstain"]),
        "non_abstained_items": len(non_abs),
        "non_abstained_matched": na_matched,
        "non_abstained_gold": na_gold,
        "non_abstained_pred": na_pred,
        # "precision on non-abstained items": of the roles the system committed to, how many were right,
        # counting only items where it did not abstain.
        "abstention_precision_non_abstained": _rate(na_matched, na_pred),
        "abstention_recall_non_abstained": _rate(na_matched, na_gold),
        "errors": sum(1 for r in rows if r["error"]),
    }


def evaluate(briefs: list[dict], predictions: list[dict]) -> dict:
    """Full report: per item, overall, per language. `predictions` are ExtractionResult-like dicts."""
    by_id = {p.get("id"): p for p in predictions}
    rows = [score_item(b, by_id.get(b["id"], {"roles": [], "error": "missing prediction"})) for b in briefs]
    langs = sorted({b["language"] for b in briefs})
    return {
        "rows": rows,
        "overall": aggregate(rows),
        "by_language": {lang: aggregate([r for r in rows if r["language"] == lang]) for lang in langs},
        "misses": [r for r in rows if r["missed_gold"] or r["spurious"] or r["error"]],
    }


def predictions_from_ground_truth(briefs: list[dict]) -> list[dict]:
    """Dry-run oracle: ground truth used as predictions. Any metric below 1.0 is a scorer or fixture bug."""
    out: list[dict] = []
    for b in briefs:
        gt = b["ground_truth"]
        out.append({
            "id": b["id"],
            "roles": [
                {"role": r["role"], "count": r["count"],
                 "required_skills": list(r["skills"]),
                 "evidence_span": r["evidence_span"], "confidence": "high"}
                for r in gt["roles"]
            ],
            "needs_decision": list(gt["needs_decision"]),
            "abstain": bool(gt["abstain"]),
        })
    return out


# ---------------------------------------------------------------- fixture validation
def validate(briefs: list[dict], meta: dict | None = None) -> list[str]:
    """Structural checks on the frozen fixture. Returns a list of problems (empty == valid)."""
    from app.taxonomy import SKILLS  # local import: metrics stays importable without the app on path

    problems: list[str] = []
    if len(briefs) != 30:
        problems.append(f"expected 30 briefs, found {len(briefs)}")
    ids = [b.get("id") for b in briefs]
    if len(set(ids)) != len(ids):
        problems.append("duplicate brief ids")
    counts: dict[str, int] = {}
    for b in briefs:
        bid = b.get("id", "?")
        counts[b.get("language", "?")] = counts.get(b.get("language", "?"), 0) + 1
        for key in ("id", "language", "brief_text", "ground_truth", "annotation_note"):
            if key not in b:
                problems.append(f"{bid}: missing {key}")
        gt = b.get("ground_truth", {})
        if not isinstance(gt.get("roles"), list):
            problems.append(f"{bid}: ground_truth.roles is not a list")
            continue
        if not isinstance(gt.get("needs_decision"), list):
            problems.append(f"{bid}: ground_truth.needs_decision is not a list")
        if not isinstance(gt.get("abstain"), bool):
            problems.append(f"{bid}: ground_truth.abstain is not a bool")
        if gt.get("abstain") and gt.get("roles"):
            problems.append(f"{bid}: abstain=true but roles are labelled")
        if not gt.get("abstain") and not gt.get("roles"):
            problems.append(f"{bid}: no roles and not marked abstain")
        if gt.get("abstain") and not gt.get("needs_decision"):
            problems.append(f"{bid}: abstain without a needs_decision question")
        text = b.get("brief_text", "")
        for i, r in enumerate(gt.get("roles", [])):
            tag = f"{bid}.roles[{i}]"
            if not isinstance(r.get("count"), int) or not 1 <= r["count"] <= 10:
                problems.append(f"{tag}: count must be an int 1..10")
            bad = [s for s in (r.get("skills") or []) if s not in SKILLS]
            if bad:
                problems.append(f"{tag}: unknown skills {bad}")
            if not isinstance(r.get("role"), str) or not r["role"].strip():
                problems.append(f"{tag}: empty role name")
            span = r.get("evidence_span") or ""
            if not span:
                problems.append(f"{tag}: empty evidence_span")
            elif span not in text:
                problems.append(f"{tag}: evidence_span is not an exact substring of brief_text")
            if len(span) > 160:
                problems.append(f"{tag}: evidence_span longer than 160 chars")
    expect = {"hi": 12, "en": 10, "hinglish": 8}
    if counts != expect:
        problems.append(f"language mix is {counts}, expected {expect}")
    if meta is not None:
        if not meta.get("synthetic"):
            problems.append("metadata.synthetic is not true")
        if "SYNTHETIC" not in str(meta.get("disclaimer", "")):
            problems.append("metadata.disclaimer does not mark the data synthetic")
    # distribution requirements from R2 / the B2b card
    if not any("नहीं" in b["brief_text"] or "not " in b["brief_text"].lower() or "no one" in b["brief_text"].lower()
               for b in briefs):
        problems.append("no negation case found")
    if not any(b["ground_truth"]["abstain"] for b in briefs):
        problems.append("no abstain case found")
    if not any(len(b["brief_text"]) > 1000 for b in briefs):
        problems.append("no verbose (>1000 char) case found")
    if not any(any(ch in b["brief_text"] for ch in "०१२३४५६७८९") for b in briefs):
        problems.append("no Devanagari-numeral case found")
    return problems


def mix_table(briefs: list[dict], meta: dict | None = None) -> dict:
    """Counts by language (from the briefs) and by annotation feature (from metadata.mix)."""
    meta = meta or {}
    m = dict(meta.get("mix") or {})
    table = {
        "hi": sum(1 for b in briefs if b["language"] == "hi"),
        "en": sum(1 for b in briefs if b["language"] == "en"),
        "hinglish": sum(1 for b in briefs if b["language"] == "hinglish"),
        "gold_roles": sum(len(b["ground_truth"]["roles"]) for b in briefs),
        "open_roles": sum(1 for b in briefs for r in b["ground_truth"]["roles"] if not r["skills"]),
        "abstain": sum(1 for b in briefs if b["ground_truth"]["abstain"]),
        "verbose_over_1000": sum(1 for b in briefs if len(b["brief_text"]) > 1000),
    }
    for k in ("negation", "devanagari_numerals", "transliteration"):
        if k in m:
            table[k] = m[k]
    return table


def fmt_rate(v: float | None) -> str:
    return "n/a" if v is None else f"{v:.3f}"


def summary_lines(agg: dict, label: str) -> list[str]:
    return [
        f"{label}: items {agg['items']}, gold roles {agg['gold_roles']}, predicted {agg['pred_roles']}, "
        f"matched {agg['matched']}",
        f"  role recall {fmt_rate(agg['role_recall'])}  precision {fmt_rate(agg['role_precision'])}  "
        f"F1 {fmt_rate(agg['role_f1'])}",
        f"  count within +-1 {fmt_rate(agg['count_within1_rate'])}  exact {fmt_rate(agg['count_exact_rate'])}",
        f"  evidence exact {fmt_rate(agg['evidence_exact_rate'])}  verbatim-in-brief "
        f"{fmt_rate(agg['evidence_verbatim_rate'])}",
        f"  abstentions {agg['abstained_items']}/{agg['items']} ({fmt_rate(agg['abstention_rate'])}); "
        f"gold-abstain items {agg['gold_abstain_items']}; precision on non-abstained "
        f"{fmt_rate(agg['abstention_precision_non_abstained'])} "
        f"({agg['non_abstained_matched']}/{agg['non_abstained_pred']} roles); errors {agg['errors']}",
    ]


def iter_skill_ids() -> Iterable[str]:
    """All taxonomy ids, for callers that want to render the vocabulary."""
    from app.taxonomy import SKILLS
    return tuple(SKILLS)
