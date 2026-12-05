"""Per-drive impact report for organisers and CSR partners: RULES ONLY, no model call, no estimate.

Every figure is a count or a sum over records already stored by this server:

* the evidence cards (``main.cards()``): only cards a host CONFIRMED or CORRECTED count; draft, flagged, revision-requested
  and rejected cards add nothing, and a volunteer's own claim never counts on its own (the hours of a confirmed card are
  the figure the host accepted or corrected);
* the verified records of the youth pathway (``portal.record``): entries a host confirmed for this drive;
* the drive itself (``main.tasks()``) for its roles, counts and required skills;
* the synthetic volunteer pool (``main.volunteers()``) for ``past_drives`` (first-time) and home district;
* the last computed plan snapshot (``main.share_snapshots()``) for the standby / dropout-safety verdict.

A field the stores do not hold is OMITTED and named in ``omitted`` with the reason (the drive has no calendar date, only a
weekly slot; no record carries "people reached"). Nothing is inferred to fill the gap.

No personal name appears anywhere: rows carry a pseudonymous label (a short hash of the id, the same scheme as the
"Youth 3F2A" labels used by applicants and the passport). Organiser only (``read_impact_report``); the role header is a
demo switch, not authentication.
"""
from __future__ import annotations

import csv
import hashlib
import io
from collections import Counter
from typing import Any, Callable, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response

from . import applications, i18n
from .portal import profiles as pprofiles, record as precord
from .schemas import ContributionCard, DriveShareSummary, TaskSpec, Volunteer

router = APIRouter(prefix="/api/impact", tags=["impact"])

CONFIRMED = ("confirmed", "corrected")
FOOTER = {"en": "Computed from host-confirmed records, no AI. All data synthetic.",
          "hi": "होस्ट द्वारा पुष्ट रिकॉर्ड से गणना, कोई AI नहीं। सारा डेटा काल्पनिक है।"}
OMIT_REASONS = {
    "date": "Drives are stored with a weekly slot, not a calendar date.",
    "people_reached": "No stored record has a people-reached field, so it is not shown and never estimated.",
    "standby": "No roster was computed for this drive in this server session, and standby picks are not stored with the cards.",
    "skills_built": "No host-confirmed record for this drive lists skills built.",
    "first_time": "No confirmed crew volunteer was found in the volunteer pool, so first-time status is unknown.",
}


def volunteer_label(volunteer_id: str) -> str:
    """Pseudonymous label, same scheme as applications.youth_label ('Youth 3F2A')."""
    return "Volunteer " + hashlib.sha256(volunteer_id.encode("utf-8")).hexdigest()[:4].upper()


def pathway_entries(task_id: str) -> list[tuple[str, Any]]:
    """(youth_id, VerifiedEntry) for every host-confirmed pathway record of this drive."""
    with precord._LOCK:
        return [(yid, e.model_copy(deep=True)) for yid, rec in precord._RECORDS.items()
                for e in rec.entries if e.opportunity_id == task_id]


def build_report(task: TaskSpec, cards: list[ContributionCard], volunteers: list[Volunteer],
                 pathway: list[tuple[str, Any]], snapshot: Optional[DriveShareSummary],
                 latest_version: Optional[str], lang: str = "en") -> dict[str, Any]:
    """Pure function of its inputs (so it can be tested against a fixture drive)."""
    lang = "hi" if lang == "hi" else "en"
    vols = {v.id: v for v in volunteers}
    mine = [c for c in cards if c.task_id == task.id]
    confirmed = [c for c in mine if c.status in CONFIRMED]
    pending = Counter(c.status for c in mine if c.status not in CONFIRMED)

    rows: list[dict[str, Any]] = []     # one row per host-confirmed contribution; the CSV is exactly these rows
    for c in confirmed:
        v = vols.get(c.volunteer_id)
        rows.append({"label": volunteer_label(c.volunteer_id), "source": "crew_card", "role": c.role,
                     "hours": round(c.claimed_hours, 1),
                     "first_time": None if v is None else v.past_drives == 0,
                     "home_district": v.district if v else "", "skills_built": []})
    for yid, e in pathway:
        p = pprofiles.get_profile(yid)
        rows.append({"label": applications.youth_label(yid), "source": "pathway", "role": e.role or "",
                     "hours": round(e.hours, 1), "first_time": None,
                     "home_district": p.district if p else "", "skills_built": list(e.skills)})

    crew = [r for r in rows if r["source"] == "crew_card"]
    path = [r for r in rows if r["source"] == "pathway"]
    hours = lambda rs: round(sum(r["hours"] for r in rs), 1)  # noqa: E731
    omitted: list[str] = ["date", "people_reached"]

    # roles filled vs required: a role is filled by confirmed contributions whose role name equals the drive's role name
    by_role = Counter(r["role"].strip().lower() for r in rows)
    role_rows = []
    for r in task.roles:
        n = by_role.get(r.role.strip().lower(), 0)
        role_rows.append({"role_id": r.id, "role": i18n.role_label(r.role, lang), "priority": r.priority, "required": r.count,
                          "confirmed": n, "filled": min(n, r.count),
                          "skills": [{"id": s, "label": i18n.skill_label(s, lang)} for s in r.required_skills]})
    must = [r for r in role_rows if r["priority"] == "must"]
    roles = {"required": sum(r["required"] for r in role_rows), "filled": sum(r["filled"] for r in role_rows),
             "must_required": sum(r["required"] for r in must), "must_filled": sum(r["filled"] for r in must), "rows": role_rows}

    used: Counter[str] = Counter()
    for tr_, rr in zip(task.roles, role_rows):
        if rr["confirmed"]:
            for s in tr_.required_skills:
                used[s] += rr["confirmed"]
    skills_used = [{"id": s, "label": i18n.skill_label(s, lang), "contributions": n} for s, n in sorted(used.items())]

    built: Counter[str] = Counter(s for r in path for s in r["skills_built"])
    metrics: dict[str, Any] = {
        "volunteers": {"total": len(rows), "crew_cards": len(crew), "pathway": len(path)},
        "hours_confirmed": {"total": hours(rows), "crew_cards": hours(crew), "pathway": hours(path)},
        "roles": roles, "skills_used": skills_used,
        "home_districts": [{"district": d, "count": n} for d, n in sorted(Counter(r["home_district"] for r in rows if r["home_district"]).items())],
        "confirmed_over_attendance": sum(1 for c in confirmed if c.recorded_hours is not None and c.claimed_hours > c.recorded_hours),
    }
    known = [r for r in crew if r["first_time"] is not None]
    if known:
        metrics["first_time"] = {"count": sum(1 for r in known if r["first_time"]), "of": len(known), "basis": "crew_card"}
    else:
        omitted.append("first_time")
    if snapshot is not None and snapshot.ready is not None:
        metrics["standby"] = {"ready": snapshot.ready, "computed_at": snapshot.computed_at.isoformat() if snapshot.computed_at else None,
                              "stale": bool(latest_version and snapshot.plan_version != latest_version)}
    else:
        omitted.append("standby")
    if built:
        metrics["skills_built"] = [{"id": s, "label": i18n.skill_label(s, lang), "contributions": n} for s, n in sorted(built.items())]
    else:
        omitted.append("skills_built")

    return {"task_id": task.id,
            "drive": {"title": i18n.title_label(task.title, lang), "slot": task.slot, "district": task.district, "block": task.block},
            "lang": lang, "metrics": metrics, "rows": rows,
            "excluded_not_confirmed": {"total": sum(pending.values()), "by_status": dict(pending)},
            "omitted": [{"field": f, "reason": OMIT_REASONS[f]} for f in omitted],
            "footer": FOOTER[lang], "computed_by": "rules", "synthetic": True}


CSV_COLUMNS = ("drive_id", "drive", "volunteer_label", "source", "role", "confirmed_hours", "first_time", "home_district", "skills_built")


def report_csv(report: dict[str, Any]) -> str:
    """One row per host-confirmed volunteer-role contribution (labels only, no names). Chosen over one row per metric because
    a partner can re-add the hours, filter by role or district and spot-check any figure of the page against its source rows."""
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow(CSV_COLUMNS)
    for r in report["rows"]:
        w.writerow([report["task_id"], report["drive"]["title"], r["label"], r["source"], r["role"], f"{r['hours']:.1f}",
                    "" if r["first_time"] is None else ("yes" if r["first_time"] else "no"), r["home_district"], ";".join(r["skills_built"])])
    w.writerow(["# " + report["footer"]])
    return out.getvalue()


def _require(action: str) -> Callable[[Request], str]:
    def dependency(request: Request) -> str:
        from . import main
        return main._require_demo(action)(request)
    return dependency


def _report(task_id: str, lang: str) -> dict[str, Any]:
    from . import main
    task = next((t for t in main.tasks() if t.id == task_id), None)
    if task is None:
        raise HTTPException(404, f"unknown drive {task_id!r}")
    return build_report(task, list(main.cards().values()), main.volunteers(), pathway_entries(task_id),
                        main.share_snapshots().get(task_id), main.latest_plan().get(task_id), lang)


@router.get("/{task_id}")
def impact_report(task_id: str, lang: str = "en", demo_role: str = Depends(_require("read_impact_report"))) -> dict[str, Any]:
    return _report(task_id, lang)


@router.get("/{task_id}/csv")
def impact_report_csv(task_id: str, lang: str = "en", demo_role: str = Depends(_require("read_impact_report"))) -> Response:
    rep = _report(task_id, lang)
    return Response(report_csv(rep), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="impact-{task_id}.csv"'})
