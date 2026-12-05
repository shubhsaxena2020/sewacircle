"""Criterion 4 (impact against the use case): a small stopwatch study, organiser by hand vs SevaSetu.

    python ops/outcome_study.py prepare            # writes docs/v8/outcome-study/{volunteers.csv, drive-*.md, roster-*.csv}
    python ops/outcome_study.py check FILE.csv     # scores a hand-made roster with the solver's own rules

The hand roster is scored with the same predicate the solver uses (solver/metrics.is_eligible) plus the Ready Crew
opt-in rule, double booking and the READY definition (every essential role filled, every safety-critical role with a
standby). All volunteers and drives are synthetic. Protocol and results sheet: docs/v8/outcome-study/PROTOCOL.md.
"""
from __future__ import annotations

import csv
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))

from app.data import synth  # noqa: E402
from app.taxonomy import SKILLS  # noqa: E402
from app.solver import metrics  # noqa: E402

DRIVES = ["task-08", "task-10", "task-05"]  # 08 and 10 can be staffed from opt-ins; 05 cannot (READY check below)
OUT = ROOT / "docs" / "v8" / "outcome-study"


def _label(skill_id: str) -> str:
    return SKILLS.get(skill_id, skill_id)


def _solver_roster(task, vols):
    """The app's own plan for the same pool, exactly as POST /api/roster builds it (Ready Crew: opted-in only)."""
    from app.schemas import RosterOptions
    from app.solver import api
    return api.build_roster(task, vols, RosterOptions(opted_in_only=True))


def prepare() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    vols, tasks = synth.make_volunteers(), {t.id: t for t in synth.make_tasks()}
    with open(OUT / "volunteers.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["id", "name", "age", "guardian_consent", "district", "block", "skills_confirmed (level 1-3)",
                    "skills_self_declared", "available_slots", "opted_in_drives"] + [f"km_to_{d}" for d in DRIVES])
        for v in vols:
            w.writerow([v.id, v.display_name, v.age, "" if v.guardian_consent is None else ("yes" if v.guardian_consent else "no"),
                        v.district, v.block, "; ".join(f"{_label(s)} {lvl}" for s, lvl in sorted(v.skills.items())),
                        "; ".join(_label(s) for s in v.self_declared_skills), "; ".join(v.available_slots),
                        "; ".join(v.opted_in_task_ids)] + [round(metrics.distance_km(tasks[d], v), 1) for d in DRIVES])
    for d in DRIVES:
        t = tasks[d]
        lines = [f"# {t.id}: {t.title} (synthetic)", "", f"**Brief ({t.language}):** {t.brief_text}", "",
                 f"Slot: {t.slot}. District: {t.district}, {t.block}. "
                 f"Max travel: {t.max_travel_km:g} km. Minors allowed: {'yes, with guardian consent' if t.allow_minors else 'no'}.", "",
                 "| role_id | role | people | any of these skills | min level | essential? | safety-critical (only host-confirmed skill counts; needs a standby) |",
                 "|---|---|---|---|---|---|---|"]
        for r in t.roles:
            lines.append(f"| {r.id} | {r.role} | {r.count} | {', '.join(_label(s) for s in r.required_skills) or 'none'} | {r.min_level} | "
                         f"{'yes' if r.priority == 'must' else 'helpful'} | {'yes' if r.safety_critical else 'no'} |")
        lines += ["", "Only people who opted in to this drive may be picked (column `opted_in_drives`). One person, one role.",
                  "Fill `roster-" + t.id + ".csv`: one row per person, `standby` = yes for a backup. If the drive cannot be staffed, "
                  "write that in `can_run` = no and say what is missing in `note`."]
        (OUT / f"drive-{t.id}.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
        with open(OUT / f"roster-{t.id}.csv", "w", newline="", encoding="utf-8") as f:
            csv.writer(f).writerow(["drive_id", "role_id", "volunteer_id", "standby", "can_run", "note"])
    print(f"wrote {OUT}")


def check(path: str) -> int:
    vols = {v.id: v for v in synth.make_volunteers()}
    tasks = {t.id: t for t in synth.make_tasks()}
    rows = list(csv.DictReader(open(path, encoding="utf-8-sig")))
    if not rows:
        print("empty roster"); return 1
    tid = rows[0]["drive_id"].strip()
    task = tasks[tid]
    roles = {r.id: r for r in task.roles}
    errors, seen, filled, standby = [], set(), {r: 0 for r in roles}, {r: 0 for r in roles}
    said_cannot = any(x.get("can_run", "").strip().lower() == "no" for x in rows)
    for i, x in enumerate(rows, 2):
        vid, rid = x["volunteer_id"].strip(), x["role_id"].strip()
        if not vid:
            continue
        v, r = vols.get(vid), roles.get(rid)
        if v is None or r is None:
            errors.append(f"line {i}: unknown volunteer {vid!r} or role {rid!r}"); continue
        if vid in seen:
            errors.append(f"line {i}: {vid} booked twice")
        seen.add(vid)
        if tid not in v.opted_in_task_ids:
            errors.append(f"line {i}: {vid} did not opt in to {tid}")
        if not metrics.is_eligible(v, r, task):
            errors.append(f"line {i}: {vid} not eligible for {rid} (slot, distance, skill, safety check or consent)")
            continue
        (standby if x.get("standby", "").strip().lower() == "yes" else filled)[rid] += 1
    missing = [f"{rid} needs {r.count}, has {filled[rid]}" for rid, r in roles.items() if r.priority == "must" and filled[rid] < r.count]
    no_backup = [rid for rid, r in roles.items() if r.safety_critical and r.priority == "must" and standby[rid] < 1]
    ready = not missing and not no_backup
    # what the solver says is possible, so "cannot run" can be judged right or wrong
    solver_ready = _solver_roster(task, list(vols.values())).ready
    print(f"{tid}: {len(seen)} people placed, {len(errors)} rule errors, READY (every essential role filled, a standby for each safety-critical role): {ready}")
    for e in errors:
        print("  error:", e)
    for m in missing:
        print("  essential role short:", m)
    for b in no_backup:
        print("  safety-critical role without a standby:", b)
    print(f"  organiser said the drive cannot run: {said_cannot}; solver READY on the same pool: {solver_ready}")
    return 0


if __name__ == "__main__":
    if len(sys.argv) >= 2 and sys.argv[1] == "prepare":
        prepare()
    elif len(sys.argv) >= 3 and sys.argv[1] == "check":
        sys.exit(check(sys.argv[2]))
    else:
        print(__doc__)
