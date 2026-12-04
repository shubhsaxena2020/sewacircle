"""Pathway-match evaluation harness. Run from backend/:

    python -m eval.portal.run_eval --round 0             # DEV + BLIND (aggregate only) -> results/round-0.json + .md
    python -m eval.portal.run_eval --dev-only            # tuning view: DEV only, nothing written

Labels come from label.py (rubric.md), which is independent of app.portal.match. BLIND is reported only as aggregates.
"""
from __future__ import annotations

import argparse
import json
import math
import statistics
import time
from datetime import datetime
from pathlib import Path
from typing import Optional

HERE = Path(__file__).resolve().parent
OPP_TYPES = ("volunteer_drive", "workshop", "program", "internship", "fellowship", "job")
K = 10


def _load():
    from app import main as _m  # noqa: F401
    from app.portal import config, seed
    from app.portal.models import Profile, VerifiedEntry, VerifiedRecord
    from .label import load_profiles
    seed.reset()
    opps = [o for o in seed.list_opportunities() if not o.id.startswith("opp-scam-sample")]   # synthetic scam samples have no gold labels (see test_scamshield.py)
    labels: dict[tuple[str, str], dict] = {}
    for line in (HERE / "labels.jsonl").read_text(encoding="utf-8").splitlines():
        r = json.loads(line)
        labels[(r["youth_id"], r["opp_id"])] = r
    people = {}
    for p in load_profiles():
        prof = Profile(youth_id=p["youth_id"], label=p["youth_id"], age=p["age"], district=p["district"], lat=p["lat"], lon=p["lon"],
                       education=p["education"], domicile_up=p["domicile_up"], skills=p["skills"], interests=p["interests"],
                       slots=p["slots"], target_roles=p["target_roles"])
        rec = VerifiedRecord(youth_id=p["youth_id"], entries=[
            VerifiedEntry(opportunity_id=f"v{i}", title=e["title"], hours=e["hours"], skills=e["skills"], confirmed_by="host (demo role)",
                          confirmed_at=datetime(2026, 12, 1)) for i, e in enumerate(p["verified"], 1)])
        people[p["youth_id"]] = (prof, rec)
    return config.demo_today(), opps, labels, people, dict(seed.DRIVE_TASKS)


def _ndcg(grades: list[int], ideal: list[int]) -> Optional[float]:
    def dcg(g):
        return sum((2 ** x - 1) / math.log2(i + 2) for i, x in enumerate(g[:K]))
    best = dcg(sorted(ideal, reverse=True))
    return None if best == 0 else dcg(grades) / best


def _parity(prof, today, opps, tasks) -> tuple[int, int]:
    """Drive percents from match_all (no record) vs youth.recommend built independently. Returns (checked, mismatches)."""
    from app import youth
    from app.portal.match import match_all
    from app.portal.models import VerifiedRecord
    from app.portal.skilllex import canon
    from app.taxonomy import SKILLS
    drives = [o for o in opps if o.type == "volunteer_drive"]
    got = {m.opportunity_id: m for m in match_all(prof, drives, VerifiedRecord(youth_id=prof.youth_id), "en", today)}
    yp = youth.YouthProfile(age=min(prof.age, 40), lat=prof.lat, lon=prof.lon, district=prof.district,
                            skills=sorted({canon(s) for s in prof.skills if canon(s) in SKILLS}),
                            interests=[i for i in prof.interests if i in youth.INTERESTS], available_slots=list(prof.slots))
    bad = 0
    for o in drives:
        res = youth.recommend(yp, [tasks[o.id]], "en", top=1)
        m = got[o.id]
        if res.excluded:
            bad += 0 if m.locked else 1
        else:
            bad += 0 if (not m.locked and m.percent == res.matches[0].percent) else 1
    return len(drives), bad


def evaluate(ids: list[str], reps: int = 5) -> dict:
    """Aggregate metrics for the given profile ids (all opportunities, all types)."""
    from app.portal.match import match_all
    today, opps, labels, people, tasks = _load()
    otype = {o.id: o.type for o in opps}
    p10, s10, p10_max, nd, cov_hit, cov_n = [], [], [], [], 0, 0
    ptype: dict[str, list[float]] = {t: [] for t in OPP_TYPES}
    agree = tot = false_open = false_lock = 0
    false_open_list: list[str] = []
    checked = bad = 0
    lat: list[float] = []
    for pid in ids:
        prof, rec = people[pid]
        ms = match_all(prof, opps, rec, "en", today)
        ts = []
        for _ in range(reps):
            t0 = time.perf_counter()
            match_all(prof, opps, rec, "en", today)
            ts.append((time.perf_counter() - t0) * 1000)
        lat.extend(ts)
        g = {m.opportunity_id: labels[(pid, m.opportunity_id)]["grade"] for m in ms}
        for m in ms:
            lab = labels[(pid, m.opportunity_id)]
            tot += 1
            agree += (bool(m.locked) == (not lab["eligible"]))
            if not lab["eligible"] and not m.locked:
                false_open += 1
                false_open_list.append(f"{pid}:{m.opportunity_id}")
            if lab["eligible"] and m.locked:
                false_lock += 1
        ranked = [g[m.opportunity_id] for m in ms]
        allg = list(g.values())
        rel = sum(1 for x in allg if x >= 1)
        if rel:
            top = ranked[:K]
            p10.append(sum(1 for x in top if x >= 1) / K)
            s10.append(sum(1 for x in top if x == 2) / K)
            p10_max.append(min(K, rel) / K)
            nd.append(_ndcg(ranked, allg))
        if any(x == 2 for x in allg):
            cov_n += 1
            cov_hit += any(x == 2 for x in ranked[:K])
        for t in OPP_TYPES:
            tm = [m for m in ms if m.type == t and not m.locked] + [m for m in ms if m.type == t and m.locked]
            tg = [g[m.opportunity_id] for m in tm]
            if any(x >= 1 for x in tg):
                n5 = min(5, len(tg))
                ptype[t].append(sum(1 for x in tg[:n5] if x >= 1) / n5)
        c, b = _parity(prof, today, opps, tasks)
        checked += c
        bad += b
    mean = lambda v: round(statistics.fmean(v), 4) if v else None
    lat.sort()
    return {
        "n_profiles": len(ids), "n_opportunities": len(opps),
        "precision_at_10": mean(p10), "precision_at_10_oracle_max": mean(p10_max), "strong_precision_at_10": mean(s10),
        "ndcg_at_10": mean(nd), "n_profiles_with_relevant": len(p10),
        "eligibility": {"pairs": tot, "locked_vs_label_agreement": round(agree / tot, 4), "ineligible_ranked_as_open": false_open,
                        "eligible_but_locked": false_lock},
        "precision_at_5_by_type": {t: mean(v) for t, v in ptype.items()},
        "coverage_grade2_in_top10": round(cov_hit / cov_n, 4) if cov_n else None, "n_profiles_with_grade2": cov_n,
        "drive_parity": {"drive_scores_checked": checked, "mismatches": bad},
        "latency_ms": {"median": round(statistics.median(lat), 2), "p95": round(lat[min(len(lat) - 1, int(0.95 * len(lat)))], 2),
                       "samples": len(lat)},
        "_false_open": false_open_list,
    }


def _md(res: dict) -> str:
    rows = [("precision@10", "precision_at_10"), ("strong precision@10 (grade 2)", "strong_precision_at_10"), ("nDCG@10", "ndcg_at_10"),
            ("coverage (grade-2 in top 10)", "coverage_grade2_in_top10")]
    out = ["| metric | DEV | BLIND (aggregate) |", "|---|---|---|"]
    d, b = res["dev"], res.get("blind")
    f = lambda x: "-" if x is None else x
    for name, k in rows:
        out.append(f"| {name} | {f(d[k])} | {f(b[k]) if b else '-'} |")
    out.append(f"| precision@10 ceiling (oracle) | {d['precision_at_10_oracle_max']} | {b['precision_at_10_oracle_max'] if b else '-'} |")
    for t in OPP_TYPES:
        out.append(f"| P@5 {t} | {f(d['precision_at_5_by_type'][t])} | {f(b['precision_at_5_by_type'][t]) if b else '-'} |")
    out.append(f"| locked vs label agreement | {d['eligibility']['locked_vs_label_agreement']} | {b['eligibility']['locked_vs_label_agreement'] if b else '-'} |")
    out.append(f"| ineligible ranked as open | {d['eligibility']['ineligible_ranked_as_open']} | {b['eligibility']['ineligible_ranked_as_open'] if b else '-'} |")
    out.append(f"| eligible but locked | {d['eligibility']['eligible_but_locked']} | {b['eligibility']['eligible_but_locked'] if b else '-'} |")
    out.append(f"| drive parity mismatches | {d['drive_parity']['mismatches']}/{d['drive_parity']['drive_scores_checked']} | "
               f"{b['drive_parity']['mismatches'] if b else '-'}/{b['drive_parity']['drive_scores_checked'] if b else '-'} |")
    out.append(f"| latency median / p95 (ms) | {d['latency_ms']['median']} / {d['latency_ms']['p95']} | {b['latency_ms']['median'] if b else '-'} / {b['latency_ms']['p95'] if b else '-'} |")
    return "\n".join(out)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--round", type=int, default=None)
    ap.add_argument("--dev-only", action="store_true")
    a = ap.parse_args()
    sp = json.loads((HERE / "splits.json").read_text())
    res = {"round": a.round, "dev": evaluate(sp["dev"])}
    if not a.dev_only:
        b = evaluate(sp["blind"])
        b.pop("_false_open", None)
        res["blind"] = b
    if a.dev_only or a.round is None:
        print(json.dumps(res["dev"], indent=1))
        return
    (HERE / "results").mkdir(exist_ok=True)
    (HERE / "results" / f"round-{a.round}.json").write_text(json.dumps(res, indent=1), encoding="utf-8")
    md = _md(res)
    (HERE / "results" / f"round-{a.round}.md").write_text(md + "\n", encoding="utf-8")
    print(md)


if __name__ == "__main__":
    main()
