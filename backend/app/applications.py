"""Apply loop: a young person applies to a drive, the organiser sees WHY they match, the youth sees where it stands.

DEMO IDENTITY, NOT AUTHENTICATION
---------------------------------
``youth_id`` is a random id the browser invents and keeps in localStorage. It is a demo identity: anyone who knows
(or guesses) an id can act as that youth, exactly as anyone can send any ``X-Demo-Role``. The organiser-side screens
only ever show a pseudonym label ("Youth 3F2A"), derived from the id, never a name. All data is synthetic.

Why this is NOT written into the evidence ledger
------------------------------------------------
``Ledger.append`` takes a ContributionCard (a host-confirmed record of work). An application is not that, so each
application carries its own timeline of ``{status, at, by_role, note}`` events instead.

Statuses
--------
applied -> seen -> in_crew | standby | not_needed ; in_crew | standby -> confirmed -> attended -> host_confirmed.
``withdrawn`` is allowed from any state before ``attended``. Anything else is HTTP 409. AI drafts nothing here: the
match numbers are the deterministic ones from ``youth.recommend``; people make every decision.

Single-process, in-memory (like the card store): one lock, cleared by the demo reset.
"""
from __future__ import annotations

import hashlib
import threading
from datetime import datetime, timezone
from typing import Any, Callable, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from . import youth as youth_mod
from .youth import ProjectMatch, YouthProfile

MAX_ACTIVE = 3
STATUSES = ("applied", "seen", "in_crew", "standby", "not_needed", "confirmed", "attended", "host_confirmed", "withdrawn")
#: Statuses that do not hold a slot (the youth is free to take another drive in that slot).
INACTIVE = ("withdrawn", "not_needed")
TRANSITIONS: dict[str, tuple[str, ...]] = {
    "applied": ("seen", "withdrawn"),
    "seen": ("in_crew", "standby", "not_needed", "withdrawn"),
    "in_crew": ("confirmed", "withdrawn"),
    "standby": ("confirmed", "withdrawn"),
    "not_needed": ("withdrawn",),
    "confirmed": ("attended", "withdrawn"),
    "attended": ("host_confirmed",),
    "host_confirmed": (),
    "withdrawn": (),
}
YOUTH_ID_NOTE = ("youth_id is a demo identity chosen by the browser, not authentication; applicants are shown "
                 "to organisers by pseudonym only. Synthetic data.")


class TimelineEvent(BaseModel):
    status: str
    at: str
    by_role: str
    note: str = ""


class Application(BaseModel):
    id: str
    youth_id: str
    youth_label: str
    task_id: str
    task_title: str
    slot: str
    district: str
    profile: YouthProfile
    match: ProjectMatch
    status: str = "applied"
    reason: str = ""
    timeline: list[TimelineEvent] = Field(default_factory=list)
    synthetic: bool = True


class ApplyReq(BaseModel):
    youth_id: str = Field(min_length=4, max_length=64, description="demo identity chosen by the browser, NOT authentication")
    profile: YouthProfile
    task_id: str
    lang: Literal["en", "hi"] = "en"


class YouthActionReq(BaseModel):
    youth_id: str = Field(min_length=4, max_length=64)


class DecideReq(BaseModel):
    decision: Literal["in_crew", "standby", "not_needed"]
    reason: str = ""


class NoteReq(BaseModel):
    note: str = ""


def age_band(age: int) -> str:
    return "16-17" if age < 18 else "18-24" if age < 25 else "25+"


def youth_label(youth_id: str) -> str:
    return "Youth " + hashlib.sha256(youth_id.encode("utf-8")).hexdigest()[:4].upper()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


_LOCK = threading.RLock()
_APPS: dict[str, Application] = {}
_COUNTER = 0


def reset() -> None:
    """Clear the application store (called by the demo reset)."""
    global _COUNTER
    with _LOCK:
        _APPS.clear()
        _COUNTER = 0


def _transition(app: Application, to: str, by_role: str, note: str = "") -> None:
    if to not in TRANSITIONS.get(app.status, ()):
        raise HTTPException(409, f"cannot move an application from {app.status!r} to {to!r}")
    app.status = to
    app.timeline.append(TimelineEvent(status=to, at=_now(), by_role=by_role, note=note))


def _get(app_id: str) -> Application:
    app = _APPS.get(app_id)
    if app is None:
        raise HTTPException(404, f"no application {app_id!r}")
    return app


def _own(app_id: str, youth_id: str) -> Application:
    app = _get(app_id)
    if app.youth_id != youth_id:
        raise HTTPException(403, "this application belongs to another demo identity (youth_id is not authentication)")
    return app


def _conflict_messages(lang: str, other_title: str, slot: str) -> str:
    slot_label = (youth_mod.SLOT_LABEL_HI if lang == "hi" else youth_mod.SLOT_LABEL).get(slot, slot)
    if lang == "hi":
        return f"आपने इसी समय ({slot_label}) के लिए पहले ही '{other_title}' में आवेदन किया है। पहले उसे वापस लें।"
    return f"You already applied to '{other_title}' for {slot_label}. Withdraw that application first to apply here."


def make_router(require_demo: Callable[[str], Callable[[Request], str]], get_tasks: Callable[[], list]) -> APIRouter:
    """Build the router. ``require_demo`` and ``get_tasks`` come from main.py (avoids a circular import)."""
    router = APIRouter()

    @router.post("/api/youth/apply", response_model=Application)
    def apply(req: ApplyReq) -> Application:
        """Apply to a drive. Open to every demo role, like /api/youth/recommend. ``youth_id`` is a demo identity, not auth."""
        tasks = get_tasks()
        task = next((t for t in tasks if t.id == req.task_id), None)
        if task is None:
            raise HTTPException(404, f"unknown task {req.task_id!r}")
        result = youth_mod.recommend(req.profile, tasks, req.lang, top=len(tasks))
        bad = next((e for e in result.excluded if e.task_id == req.task_id), None)
        if bad is not None:
            raise HTTPException(422, bad.reason)
        match = next((m for m in result.matches if m.task_id == req.task_id), None)
        if match is None:  # pragma: no cover - recommend() either matches or excludes every task
            raise HTTPException(422, "this drive is not open to this profile")
        with _LOCK:
            mine = [a for a in _APPS.values() if a.youth_id == req.youth_id]
            if any(a.task_id == req.task_id and a.status != "withdrawn" for a in mine):
                raise HTTPException(409, "you have already applied to this drive")
            active = [a for a in mine if a.status not in INACTIVE]
            clash = next((a for a in active if a.slot == task.slot), None)
            if clash is not None:
                raise HTTPException(409, {"code": "slot_conflict", "message": _conflict_messages(req.lang, clash.task_title, task.slot),
                                          "conflicting_task_id": clash.task_id})
            if len(active) >= MAX_ACTIVE:
                msg = (f"आप एक समय में अधिकतम {MAX_ACTIVE} परियोजनाओं में सक्रिय आवेदन रख सकते हैं। पहले कोई आवेदन वापस लें।" if req.lang == "hi"
                       else f"You can have at most {MAX_ACTIVE} active applications at once. Withdraw one before applying again.")
                raise HTTPException(409, {"code": "too_many_active", "message": msg})
            global _COUNTER
            _COUNTER += 1
            app = Application(id=f"app-{_COUNTER:04d}", youth_id=req.youth_id, youth_label=youth_label(req.youth_id),
                              task_id=task.id, task_title=task.title, slot=task.slot, district=task.district,
                              profile=req.profile, match=match)
            app.timeline.append(TimelineEvent(status="applied", at=_now(), by_role="youth"))
            _APPS[app.id] = app
            return app

    @router.get("/api/youth/applications", response_model=list[Application])
    def my_applications(youth_id: str) -> list[Application]:
        with _LOCK:
            return [a for a in _APPS.values() if a.youth_id == youth_id]

    @router.post("/api/youth/applications/{app_id}/withdraw", response_model=Application)
    def withdraw(app_id: str, req: YouthActionReq) -> Application:
        with _LOCK:
            app = _own(app_id, req.youth_id)
            _transition(app, "withdrawn", "youth")
            return app

    @router.post("/api/youth/applications/{app_id}/confirm", response_model=Application)
    def confirm(app_id: str, req: YouthActionReq) -> Application:
        with _LOCK:
            app = _own(app_id, req.youth_id)
            _transition(app, "confirmed", "youth")
            return app

    @router.get("/api/drive/{task_id}/applicants")
    def applicants(task_id: str, request: Request, demo_role: str = Depends(require_demo("read_applicants"))) -> dict[str, Any]:
        """Ranked applicants for one drive with the full match breakdown. An organiser's read moves 'applied' to 'seen'."""
        task = next((t for t in get_tasks() if t.id == task_id), None)
        if task is None:
            raise HTTPException(404, f"unknown task {task_id!r}")
        with _LOCK:
            apps = [a for a in _APPS.values() if a.task_id == task_id]
            if demo_role == "organiser":
                for a in apps:
                    if a.status == "applied":
                        _transition(a, "seen", "organiser")
            apps.sort(key=lambda a: (-a.match.percent, a.id))
            items = [{"id": a.id, "label": a.youth_label, "age_band": age_band(a.profile.age), "district": a.profile.district,
                      "skills": a.profile.skills, "percent": a.match.percent, "parts": a.match.parts,
                      "reasons": a.match.reasons, "best_role": a.match.best_role,
                      "host_check_needed": a.match.host_check_needed, "status": a.status, "reason": a.reason,
                      "timeline": [e.model_dump() for e in a.timeline]} for a in apps]
        return {"task_id": task.id, "task_title": task.title, "slot": task.slot, "weights": youth_mod.WEIGHTS,
                "applicants": items, "synthetic": True, "note": YOUTH_ID_NOTE}

    @router.post("/api/applications/{app_id}/decide", response_model=Application)
    def decide(app_id: str, req: DecideReq, demo_role: str = Depends(require_demo("decide_applicant"))) -> Application:
        reason = req.reason.strip()
        if req.decision == "not_needed" and not reason:
            raise HTTPException(422, "a reason is required when an applicant is not needed this time")
        with _LOCK:
            app = _get(app_id)
            _transition(app, req.decision, demo_role, reason)
            app.reason = reason
            return app

    @router.post("/api/applications/{app_id}/attended", response_model=Application)
    def attended(app_id: str, req: NoteReq = NoteReq(), demo_role: str = Depends(require_demo("mark_attended"))) -> Application:
        with _LOCK:
            app = _get(app_id)
            _transition(app, "attended", demo_role, req.note.strip())
            return app

    @router.post("/api/applications/{app_id}/host_confirm", response_model=Application)
    def host_confirm(app_id: str, req: NoteReq = NoteReq(), demo_role: str = Depends(require_demo("host_confirm_application"))) -> Application:
        with _LOCK:
            app = _get(app_id)
            _transition(app, "host_confirmed", demo_role, req.note.strip())
            return app

    return router
