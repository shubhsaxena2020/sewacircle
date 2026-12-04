"""Trust layer (borrow B3): a synthetic verification status per drive, plus report-and-hold.

Everything here is DEMO state held in memory in one process (cleared by ``/api/demo/reset``):

* **Verification** is synthetic. Every drive reads "District Youth Office, <district> (demo verification)" except the
  ids in :data:`UNVERIFIED_DRIVES`, a fixed pair chosen so the UI can show both states. They are task-06 and task-10 and
  are not used by the 2:27 demo path (record-demo.mjs and verify-v4.mjs use task-05 and the story drive). No real
  office verified anything.
* **Report and hold.** Anyone on the youth page may report a drive. The drive is held at once: it leaves
  ``/api/youth/recommend`` matches and shows under "Not open to you" until an organiser releases it with a written
  resolution. A hold is a pause for a human to look, not a verdict. At most :data:`MAX_REPORTS_PER_DRIVE` reports are
  kept per drive (the oldest is dropped). Notes pass through ``llm.redact`` before they are stored.
* **Own log.** Reports are not ledger events (``Ledger.append`` takes a ContributionCard), so they live here.
* Reporting is open to every demo role and carries no operator-token check, like ``/api/youth/recommend``, so a young
  person can use it; reading reports and releasing are organiser-only (capabilities ``read_reports``, ``release_drive``).
  The role header is a demo switch, not authentication.
* **Scam shield.** Opportunity postings that match the classic scam patterns (portal/scamshield.py) are held too. That hold
  is derived from the stored postings (flagged and not released), so "is this id held" has one answer: :func:`held_ids`
  returns drive holds plus scam holds, and :func:`held_map` adds the reason shown to youth. Release goes through the same
  ``/drive/{id}/release`` route (organiser-only, redacted resolution, audit entry with ``kind: "scam_posting"``).
"""
from __future__ import annotations

import threading
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from .llm.redact import redact
from .portal import scamshield

#: Synthetic, documented, deterministic: the drives shown as "Not verified yet".
UNVERIFIED_DRIVES: frozenset[str] = frozenset({"task-06", "task-10"})
MAX_REPORTS_PER_DRIVE = 20
HOLD_REASON = "On hold: under review after a report"

router = APIRouter(prefix="/api", tags=["trust"])
_LOCK = threading.RLock()
_reports: dict[str, list[dict[str, Any]]] = {}
_held: dict[str, dict[str, Any]] = {}      # task_id -> {"since": iso, "reason": str}
_releases: list[dict[str, Any]] = []


def reset() -> None:
    """Clear every report, hold and release (called by the demo reset)."""
    with _LOCK:
        _reports.clear()
        _held.clear()
        _releases.clear()
    scamshield.reset()


def held_ids() -> set[str]:
    """Every id on hold: drives held after a report, and opportunity postings held by the scam shield."""
    with _LOCK:
        return set(_held) | scamshield.held_ids()


def held_map() -> dict[str, tuple[str, str, bool]]:
    """id -> (reason in English, reason in Hindi, mask_title). Scam-held postings mask their title: youth never see the text."""
    from .youth import HELD_REASON_EN, held_reason
    with _LOCK:
        out = {i: (HELD_REASON_EN, held_reason("hi"), False) for i in _held}
    for i in scamshield.held_ids():
        out[i] = (scamshield.HOLD_REASON_EN, scamshield.HOLD_REASON_HI, True)
    return out


def verified_by(task: Any) -> str | None:
    return None if task.id in UNVERIFIED_DRIVES else f"District Youth Office, {task.district} (demo verification)"


def _tasks() -> list[Any]:
    from .main import tasks            # late import: main imports this module
    return tasks()


def _gate(action: str):
    def dependency(request: Request) -> str:
        from .main import _require_demo
        return _require_demo(action)(request)
    return dependency


def _any_role(request: Request) -> str:
    from .main import _demo_role
    return _demo_role(request)


def _known_task(task_id: str) -> Any:
    for t in _tasks():
        if t.id == task_id:
            return t
    raise HTTPException(404, f"unknown drive {task_id!r}")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


class ReportReq(BaseModel):
    category: Literal["asks_money", "fake_organiser", "unsafe", "other"]
    note: str = Field(default="", max_length=500)
    lang: Literal["en", "hi"] = "en"


class ReleaseReq(BaseModel):
    resolution: str = Field(min_length=1, max_length=500)


@router.get("/trust/drives")
def trust_drives() -> dict[str, dict[str, Any]]:
    """Public: per drive, who verified it (null = not verified yet) and whether it is on hold."""
    with _LOCK:
        return {t.id: {"verified_by": verified_by(t), "held": t.id in _held,
                       "hold_reason": HOLD_REASON if t.id in _held else None} for t in _tasks()}


def _scam_rows() -> list[dict[str, Any]]:
    from .portal import seed
    sig = scamshield.held_signals()
    by_id = {o.id: o for o in seed.stored_opportunities()}
    return [{"opportunity_id": i, "title": by_id[i].title, "summary": by_id[i].summary, "type": by_id[i].type,
             "posted_at": by_id[i].posted_at.isoformat(timespec="seconds"), "score": r["score"], "signals": r["signals"], "check": r.get("check", scamshield.RULES_ONLY), "ai_source": r.get("ai_source", "rules"), "ai": r.get("ai"),
             "reason": scamshield.HOLD_REASON_EN, "synthetic_sample": by_id[i].id.startswith("opp-scam-sample")}
            for i, r in sig.items() if i in by_id]


@router.post("/drive/{task_id}/report")
def report_drive(task_id: str, req: ReportReq, role: str = Depends(_any_role)) -> dict[str, Any]:
    _known_task(task_id)
    note, _ = redact(req.note.strip())
    with _LOCK:
        entries = _reports.setdefault(task_id, [])
        entries.append({"task_id": task_id, "category": req.category, "note": note, "lang": req.lang, "ts": _now()})
        del entries[:-MAX_REPORTS_PER_DRIVE]
        _held.setdefault(task_id, {"since": _now(), "reason": HOLD_REASON})
    return {"ok": True, "held": True, "hold_reason": HOLD_REASON,
            "message": "Reported. This drive is on hold while it is reviewed."}


@router.get("/trust/reports")
def trust_reports(role: str = Depends(_gate("read_reports"))) -> dict[str, Any]:
    with _LOCK:
        by_id = {t.id: t for t in _tasks()}
        return {"reports": [r for rows in _reports.values() for r in rows],
                "held": [{"task_id": i, "title": by_id[i].title if i in by_id else i, "since": h["since"], "reason": h["reason"],
                          "report_count": len(_reports.get(i, []))} for i, h in _held.items()],
                "scam_held": _scam_rows(), "releases": list(_releases), "synthetic": True}


@router.post("/drive/{task_id}/release")
def release_drive(task_id: str, req: ReleaseReq, role: str = Depends(_gate("release_drive"))) -> dict[str, Any]:
    """Release a drive held after a report, or (same route, same rules) an opportunity posting held by the scam shield."""
    resolution, _ = redact(req.resolution.strip())
    if not resolution:
        raise HTTPException(422, "a resolution note is required")
    if task_id in scamshield.held_ids():
        with _LOCK:
            scamshield.release(task_id)
            _releases.append({"task_id": task_id, "resolution": resolution, "ts": _now(), "by": role, "kind": "scam_posting"})
        return {"ok": True, "held": False}
    _known_task(task_id)
    with _LOCK:
        if task_id not in _held:
            raise HTTPException(409, "this drive is not on hold")
        del _held[task_id]
        _releases.append({"task_id": task_id, "resolution": resolution, "ts": _now(), "by": role})
    return {"ok": True, "held": False}
