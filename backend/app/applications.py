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

One apply flow for every opportunity type
-----------------------------------------
Drives keep the original path (``task_id``, the ``youth.recommend`` snapshot, slot and MAX_ACTIVE guards). Every other type
(workshop, program, internship, fellowship, job) goes through ``apply_opportunity``: the snapshot is the portal ``match_all``
result, and the guards are duplicate 409, seats full 409, locked eligibility 422 (with the locked reason) and, for
workshops/programs/drives that have dates, an overlapping commitment 409 ``slot_conflict``. MAX_ACTIVE is a drive-only cap.
The same status machine is reused; ``status_label`` carries the wording per type: for non-drive types in_crew reads
"Selected / Enrolled", standby "Waitlisted" and not_needed "Not selected this time".

Single-process, in-memory (like the card store): one lock, cleared by the demo reset.
"""
from __future__ import annotations

import hashlib
import threading
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field, computed_field

from . import trust, youth as youth_mod
from .portal import match as pmatch, passport as passport_mod, profiles as pprofiles, record as precord, responsiveness as presp, seed as pseed
from .portal.config import effective_today
from .portal.models import OppMatch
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


#: Wording per status. Drives keep the crew wording; other types read as selection / enrolment.
LABELS_DRIVE = {"applied": "Applied", "seen": "Seen by organiser", "in_crew": "In the crew", "standby": "Standby",
                "not_needed": "Not needed this time", "confirmed": "Confirmed", "attended": "Attended",
                "host_confirmed": "Host confirmed", "withdrawn": "Withdrawn"}
LABELS_OTHER = {**LABELS_DRIVE, "in_crew": "Selected / Enrolled", "standby": "Waitlisted", "not_needed": "Not selected this time"}
#: Types whose applications carry a resume, so a Seva Passport is attached when the youth has verified hours.
PASSPORT_TYPES = ("internship", "fellowship", "job")
#: Default verified hours on host confirmation (drives 4, workshops 3, everything else 0 = no record entry).
DEFAULT_HOURS = {"volunteer_drive": 4.0, "workshop": 3.0}


class Application(BaseModel):
    id: str
    youth_id: str
    youth_label: str
    task_id: str                                  # the opportunity id for every type (equals the task id for drives)
    task_title: str
    slot: str
    district: str
    profile: Optional[YouthProfile] = None        # drives only
    match: Optional[ProjectMatch] = None          # drives only
    opportunity_id: str = ""
    type: str = "volunteer_drive"
    opp_match: Optional[OppMatch] = None          # non-drive types: the portal match snapshot
    age: int = 0
    skills: list[str] = Field(default_factory=list)
    percent: int = 0
    tailored_id: Optional[str] = None
    passport_id: Optional[str] = None
    submitted_by: str = "youth"
    status: str = "applied"
    reason: str = ""
    timeline: list[TimelineEvent] = Field(default_factory=list)
    synthetic: bool = True

    @computed_field  # type: ignore[prop-decorator]
    @property
    def status_label(self) -> str:
        return (LABELS_DRIVE if self.type == "volunteer_drive" else LABELS_OTHER).get(self.status, self.status)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def expected_reply(self) -> dict[str, Any]:
        """none | expected | overdue | answered, with the IST 'expected by' date (portal/responsiveness.py)."""
        return presp.expected_reply(self)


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
    lang: str = "en"
    host_checked: bool = False   # the host confirms they checked the safety-role skill in person (recorded in the timeline)
    travel_confirmed: bool = False   # the organiser confirms the person can travel beyond the drive's limit (recorded in the timeline)


class NoteReq(BaseModel):
    note: str = ""


class HostConfirmReq(NoteReq):
    hours: Optional[float] = Field(default=None, ge=0, le=200, description="verified hours; 0 = no record entry")
    role: Optional[str] = Field(default=None, max_length=80)
    skills: Optional[list[str]] = None


class PortalApplyReq(BaseModel):
    youth_id: str = Field(min_length=4, max_length=64, description="demo identity chosen by the browser, NOT authentication")
    opportunity_id: str
    lang: Literal["en", "hi"] = "en"
    tailored_id: Optional[str] = None


def age_band(age: int) -> str:
    return "16-17" if age < 18 else "18-24" if age < 25 else "25+"


def youth_label(youth_id: str) -> str:
    return "Youth " + hashlib.sha256(youth_id.encode("utf-8")).hexdigest()[:4].upper()


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


_LOCK = threading.RLock()
_APPS: dict[str, Application] = {}
_PASSPORTS: dict[str, dict[str, Any]] = {}      # passport_id -> issued passport (reused while the record is unchanged)
_COUNTER = 0
_GET_TASKS: Optional[Callable[[], list]] = None


def reset() -> None:
    """Clear the application store and issued passports (called by the demo reset)."""
    global _COUNTER
    with _LOCK:
        _APPS.clear()
        _PASSPORTS.clear()
        passport_mod.reset_issued()
        _COUNTER = 0


def erase_youth(youth_id: str) -> tuple[list[Application], list[str]]:
    """Delete every application of this youth and the passports issued for them. Returns the removed applications and passport ids.
    The timeline events go with the application; the seat they held is freed because seats are counted from this store."""
    with _LOCK:
        gone = [a for a in _APPS.values() if a.youth_id == youth_id]
        for a in gone:
            del _APPS[a.id]
        pids = sorted({a.passport_id for a in gone if a.passport_id})
        for pid in pids:
            _PASSPORTS.pop(pid, None)
    return gone, pids


def _transition(app: Application, to: str, by_role: str, note: str = "") -> None:
    if to not in TRANSITIONS.get(app.status, ()):
        raise HTTPException(409, f"cannot move an application from {app.status!r} to {to!r}")
    app.status = to
    app.timeline.append(TimelineEvent(status=to, at=_now(), by_role=by_role, note=note))


#: Blocks an organiser may lift on the Applicants card, each with an explicit confirmation that is written into the timeline.
#: Consent and "minors not allowed" are never lifted there.
OVERRIDABLE = {"needs_host_check": "host_checked", "beyond_travel_limit": "travel_confirmed"}


def crew_blocks(app: Application, task: Any) -> list[dict[str, str]]:
    """Every reason this drive applicant may NOT be put in the crew or on standby yet (empty list = none). The same rules the
    solver enforces (solver/metrics.is_eligible): an under-18 needs a drive that allows minors AND recorded guardian consent
    (the portal profile's guardian_consent must be exactly True); a safety-critical role never seats a self-declared skill, so a
    match with host_check_needed waits for a host check; and the solver never seats anyone beyond the drive's travel limit, so a
    person who applied from further away (allowed up to twice the limit) is seated only after the organiser confirms they can
    travel. Red-team 77 (B2, B7): the Applicants buttons used to skip all three."""
    if app.type != "volunteer_drive":
        return []
    out: list[dict[str, str]] = []
    age = app.profile.age if app.profile is not None else app.age
    if 0 < age < 18:
        prof = pprofiles.get_profile(app.youth_id)
        if task is not None and not getattr(task, "allow_minors", True):
            out.append({"code": "minors_not_allowed", "en": "Under 18: this drive does not take volunteers under 18.",
                        "hi": "18 से कम: इस अभियान में 18 से कम उम्र के स्वयंसेवक नहीं लिए जाते।"})
        elif prof is None or prof.guardian_consent is not True:
            out.append({"code": "needs_guardian_consent", "en": "Needs guardian consent: under 18, and no consent is recorded yet.",
                        "hi": "अभिभावक की सहमति चाहिए: उम्र 18 से कम है और सहमति अभी दर्ज नहीं है।"})
    if app.match is not None and app.match.host_check_needed:
        out.append({"code": "needs_host_check", "en": "Needs a host check: the safety-role skill is self-declared, and safety roles take only host-checked skills.",
                    "hi": "होस्ट जाँच चाहिए: सुरक्षा भूमिका का कौशल स्वयं बताया गया है, और सुरक्षा भूमिका में केवल होस्ट-जाँचे कौशल चलते हैं।"})
    limit = getattr(task, "max_travel_km", None) if task is not None else None
    if app.match is not None and limit and app.match.distance_km > limit:
        d, lim = app.match.distance_km, limit
        out.append({"code": "beyond_travel_limit", "km": f"{d:.0f}",
                    "en": f"Beyond the travel limit: {d:.0f} km away, the drive's limit is {lim:.0f} km. Seat only after they confirm they can travel.",
                    "hi": f"यात्रा सीमा से बाहर: {d:.0f} किमी दूर, अभियान की सीमा {lim:.0f} किमी है। तभी चुनें जब वे पुष्टि करें कि वे आ सकते हैं।"})
    return out


def crew_gate(app: Application, task: Any) -> Optional[dict[str, str]]:
    """The first of :func:`crew_blocks`, or None (kept for the single-reason ``crew_block`` field)."""
    blocks = crew_blocks(app, task)
    return blocks[0] if blocks else None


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


def _tasks() -> list:
    if _GET_TASKS is not None:
        return _GET_TASKS()
    from . import main
    return main.tasks()


def _new_app(**kw: Any) -> Application:
    """Allocate an id, stamp the first timeline event, store it. Caller holds _LOCK."""
    global _COUNTER
    _COUNTER += 1
    by_role = kw.pop("by_role", "youth")
    note = kw.pop("note", "")
    app = Application(id=f"app-{_COUNTER:04d}", **kw)
    app.timeline.append(TimelineEvent(status="applied", at=_now(), by_role=by_role, note=note))
    _APPS[app.id] = app
    return app


def _issue_passport(record: Any, label: str) -> str:
    """Issue (or reuse) the Seva Passport for the current verified record and keep it for server-side verification."""
    pid = passport_mod.passport_id_for(record, label)
    if pid not in _PASSPORTS:
        _PASSPORTS[pid] = passport_mod.issue(record, label)
    passport_mod.remember(_PASSPORTS[pid], record.youth_id)
    return pid


def _passport_view(a: Application) -> Optional[dict[str, Any]]:
    p = _PASSPORTS.get(a.passport_id or "")
    if p is None:
        return None
    v = passport_mod.verify(p)
    return {"passport_id": p["passport_id"], "valid": v["valid"], "reason": v["reason"], "hours": p["claims"]["hours"],
            "entries": [{"title": e["title"], "role": e["role"], "hours": e["hours"]} for e in p["claims"]["entries"]]}


def _span(opp: Any) -> Optional[tuple[date, date]]:
    """Dated span of an opportunity (None when not determinable)."""
    if opp is None or opp.start_date is None:
        return None
    end = opp.end_date or (opp.start_date + timedelta(weeks=opp.duration_weeks) if opp.duration_weeks else opp.start_date)
    return opp.start_date, max(end, opp.start_date)


def _date_clash(mine: list[Application], opp: Any, lang: str) -> Optional[dict[str, Any]]:
    """An active workshop/programme/drive application whose dates overlap ``opp`` (a programme and a drive never clash:
    programmes run on weekdays and a 12-week span would otherwise block every weekend drive; two drives are governed by slot). None when not determinable."""
    if opp.type not in ("workshop", "program", "volunteer_drive"):
        return None
    mine_span = _span(opp)
    if mine_span is None:
        return None
    for a in mine:
        if a.status in INACTIVE or a.type not in ("workshop", "program", "volunteer_drive") or a.opportunity_id == opp.id:
            continue
        if {a.type, opp.type} == {"program", "volunteer_drive"} or a.type == opp.type == "volunteer_drive":
            continue                                    # drive vs drive is governed by the slot rule, not by date
        other = pseed.get_opportunity(a.opportunity_id)
        sp = _span(other)
        if sp is None or sp[0] > mine_span[1] or mine_span[0] > sp[1]:
            continue
        msg = (f"आपने इसी समय के लिए पहले ही '{a.task_title}' में आवेदन किया है। पहले उसे वापस लें।" if lang == "hi"
               else f"Your dates overlap with '{a.task_title}', which you already applied to. Withdraw it first to apply here.")
        return {"code": "slot_conflict", "message": msg, "conflicting_task_id": a.task_id, "conflicting_opportunity_id": a.opportunity_id}
    return None


def apply_drive(youth_id: str, yprofile: YouthProfile, task_id: str, lang: str = "en", by_role: str = "youth",
                tailored_id: Optional[str] = None, note: str = "") -> Application:
    """The drive path (unchanged behaviour): youth.recommend snapshot, slot-conflict and MAX_ACTIVE guards.
    MAX_ACTIVE counts drives only and is a youth-side cap: an agent opt-in (``by_role='agent'``) is governed by the
    mandate's own daily and per-organisation caps instead."""
    tasks = _tasks()
    task = next((t for t in tasks if t.id == task_id), None)
    if task is None:
        raise HTTPException(404, f"unknown task {task_id!r}")
    if task_id in trust.held_ids():
        raise HTTPException(409, {"code": "on_hold", "message": youth_mod.held_reason(lang)})
    result = youth_mod.recommend(yprofile, tasks, lang, top=len(tasks))
    bad = next((e for e in result.excluded if e.task_id == task_id), None)
    if bad is not None:
        raise HTTPException(422, bad.reason)
    match = next((m for m in result.matches if m.task_id == task_id), None)
    if match is None:  # pragma: no cover - recommend() either matches or excludes every task
        raise HTTPException(422, "this drive is not open to this profile")
    with _LOCK:
        mine = [a for a in _APPS.values() if a.youth_id == youth_id]
        if any(a.task_id == task_id and a.status != "withdrawn" for a in mine):
            raise HTTPException(409, "you have already applied to this drive")
        active = [a for a in mine if a.status not in INACTIVE]
        clash = next((a for a in active if a.type == "volunteer_drive" and a.slot == task.slot), None)
        if clash is not None:
            raise HTTPException(409, {"code": "slot_conflict", "message": _conflict_messages(lang, clash.task_title, task.slot),
                                      "conflicting_task_id": clash.task_id})
        opp = pseed.get_opportunity(task_id)
        dclash = _date_clash(mine, opp, lang) if opp is not None else None
        if dclash is not None:
            raise HTTPException(409, dclash)
        drives = [a for a in active if a.type == "volunteer_drive"]
        if by_role == "youth" and len(drives) >= MAX_ACTIVE:
            msg = (f"आप एक समय में अधिकतम {MAX_ACTIVE} परियोजनाओं में सक्रिय आवेदन रख सकते हैं। पहले कोई आवेदन वापस लें।" if lang == "hi"
                   else f"You can have at most {MAX_ACTIVE} active applications at once. Withdraw one before applying again.")
            raise HTTPException(409, {"code": "too_many_active", "message": msg})
        return _new_app(youth_id=youth_id, youth_label=youth_label(youth_id), task_id=task.id, task_title=task.title, slot=task.slot,
                        district=task.district, profile=yprofile, match=match, opportunity_id=task.id, type="volunteer_drive",
                        age=yprofile.age, skills=list(yprofile.skills), percent=match.percent, tailored_id=tailored_id,
                        submitted_by=by_role, by_role=by_role, note=note)


def _seat_holders(opp: Any) -> int:
    """Applications that hold a seat: workshops/programmes are first-come (any active application), other types only once
    the organiser has selected the person (in_crew or later)."""
    first_come = opp.type in ("workshop", "program")
    held = ("applied", "seen", "in_crew", "standby", "confirmed", "attended", "host_confirmed") if first_come else \
        ("in_crew", "confirmed", "attended", "host_confirmed")
    return sum(1 for a in _APPS.values() if a.opportunity_id == opp.id and a.status in held)


def apply_opportunity(youth_id: str, opportunity_id: str, lang: str = "en", by_role: str = "youth",
                      tailored_id: Optional[str] = None, note: str = "") -> Application:
    """Apply to ANY opportunity type using the portal profile and verified record. Drives delegate to ``apply_drive``."""
    opp = pseed.get_opportunity(opportunity_id)
    if opp is None:
        raise HTTPException(404, f"unknown opportunity {opportunity_id!r}")
    profile = pprofiles.get_profile(youth_id)
    if profile is None:
        raise HTTPException(404, "no profile for this youth_id: upload a resume first")
    record = precord.get_record(youth_id)
    if opp.type != "volunteer_drive" and opp.id in trust.held_ids():       # scam-shield hold (drives check their own hold below)
        raise HTTPException(409, {"code": "on_hold", "message": trust.held_map()[opp.id][1 if lang == "hi" else 0]})
    if opp.type == "volunteer_drive":
        return apply_drive(youth_id, pmatch.profile_to_youth(profile, record), opp.id, lang, by_role, tailored_id, note)
    with _LOCK:
        mine = [a for a in _APPS.values() if a.youth_id == youth_id]
        if any(a.opportunity_id == opp.id and a.status != "withdrawn" for a in mine):
            raise HTTPException(409, "you have already applied to this opportunity")
        if opp.seats is not None and opp.seats_taken + _seat_holders(opp) >= opp.seats:
            raise HTTPException(409, {"code": "seats_full", "message": "All seats are taken" if lang == "en" else "सभी सीटें भर चुकी हैं"})
        m = pmatch.match_all(profile, [opp], record, lang, effective_today())[0]
        if m.locked:
            raise HTTPException(422, m.locked)
        clash = _date_clash(mine, opp, lang)
        if clash is not None:
            raise HTTPException(409, clash)
        pid = _issue_passport(record, profile.label or youth_label(youth_id)) if opp.type in PASSPORT_TYPES and record.entries else None
        # the organiser sees the applicant's own fit: the organiser-response nudge is the youth's ranking, not the applicant's merit
        m = m.model_copy(update={"percent": m.percent - m.response_nudge, "response_nudge": 0, "response_note": None})
        return _new_app(youth_id=youth_id, youth_label=youth_label(youth_id), task_id=opp.id, task_title=opp.title, slot=opp.slot or "",
                        district=opp.district or "", opportunity_id=opp.id, type=opp.type, opp_match=m, age=profile.age,
                        skills=list(profile.skills), percent=m.percent, tailored_id=tailored_id, passport_id=pid,
                        submitted_by=by_role, by_role=by_role, note=note)


def _confirmed_skills(a: Application, opp: Any) -> list[str]:
    from .portal.skilllex import canon
    have = {canon(s) for s in a.skills}
    p = pprofiles.get_profile(a.youth_id)
    if p is not None:
        have |= {canon(s) for s in p.skills} | {canon(s) for f in p.facts for s in f.skills}
    have |= {canon(s) for e in precord.get_record(a.youth_id).entries for s in e.skills}
    return [s for s in (opp.skills_required if opp else []) if canon(s) in have]


def _applicant_rows(apps: list[Application]) -> list[dict[str, Any]]:
    rows = []
    for a in apps:
        drive = a.match is not None
        rows.append({"id": a.id, "label": a.youth_label, "age_band": age_band(a.age), "district": a.profile.district if a.profile else "",
                     "skills": a.skills, "percent": a.percent,
                     "parts": a.match.parts if drive else {p.key: p.score for p in a.opp_match.parts},
                     "reasons": a.match.reasons if drive else a.opp_match.reasons,
                     "best_role": a.match.best_role if drive else None,
                     "host_check_needed": a.match.host_check_needed if drive else False,
                     "status": a.status, "status_label": a.status_label, "reason": a.reason, "submitted_by": a.submitted_by,
                     "tailored_id": a.tailored_id, "passport": _passport_view(a),
                     "timeline": [e.model_dump() for e in a.timeline]})
    return rows


def make_router(require_demo: Callable[[str], Callable[[Request], str]], get_tasks: Callable[[], list]) -> APIRouter:
    """Build the router. ``require_demo`` and ``get_tasks`` come from main.py (avoids a circular import)."""
    global _GET_TASKS
    _GET_TASKS = get_tasks
    router = APIRouter()

    @router.post("/api/youth/apply", response_model=Application)
    def apply(req: ApplyReq) -> Application:
        """Apply to a drive. Open to every demo role, like /api/youth/recommend. ``youth_id`` is a demo identity, not auth."""
        return apply_drive(req.youth_id, req.profile, req.task_id, req.lang)

    @router.post("/api/portal/apply", response_model=Application)
    def portal_apply(req: PortalApplyReq) -> Application:
        """Apply to any opportunity type from the portal profile (drives delegate to the drive path). Demo identity, not auth."""
        return apply_opportunity(req.youth_id, req.opportunity_id, req.lang, tailored_id=req.tailored_id)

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
                      "crew_block": crew_gate(a, task), "crew_blocks": crew_blocks(a, task),
                      "timeline": [e.model_dump() for e in a.timeline]} for a in apps]
        dopp = pseed.get_opportunity(task.id)
        return {"task_id": task.id, "task_title": task.title, "slot": task.slot, "weights": youth_mod.WEIGHTS,
                "applicants": items, "synthetic": True, "note": YOUTH_ID_NOTE,
                "org_id": dopp.org_id if dopp else None, "org_response": presp.org_stats(dopp.org_id) if dopp else None}

    @router.get("/api/opportunity/{opportunity_id}/applicants")
    def opportunity_applicants(opportunity_id: str, demo_role: str = Depends(require_demo("read_applicants"))) -> dict[str, Any]:
        """Ranked applicants for any opportunity type: same roles, B1 breakdown and seen-marking as the drive view, plus the
        tailored resume id and the attached Seva Passport with its server-side verify result."""
        opp = pseed.get_opportunity(opportunity_id)
        if opp is None:
            raise HTTPException(404, f"unknown opportunity {opportunity_id!r}")
        with _LOCK:
            apps = [a for a in _APPS.values() if a.opportunity_id == opportunity_id]
            if demo_role == "organiser":
                for a in apps:
                    if a.status == "applied":
                        _transition(a, "seen", "organiser")
            apps.sort(key=lambda a: (-a.percent, a.id))
            items = _applicant_rows(apps)
        drive = opp.type == "volunteer_drive"
        return {"opportunity_id": opp.id, "task_id": opp.id, "type": opp.type, "title": opp.title, "slot": opp.slot or "",
                "weights": youth_mod.WEIGHTS if drive else pmatch.WEIGHTS, "applicants": items, "synthetic": True, "note": YOUTH_ID_NOTE,
                "org_id": opp.org_id, "org_response": presp.org_stats(opp.org_id)}

    @router.post("/api/applications/{app_id}/decide", response_model=Application)
    def decide(app_id: str, req: DecideReq, demo_role: str = Depends(require_demo("decide_applicant"))) -> Application:
        reason = req.reason.strip()
        if req.decision == "not_needed" and not reason:
            raise HTTPException(422, "a reason is required when an applicant is not needed this time")
        with _LOCK:
            app = _get(app_id)
            if req.decision in ("in_crew", "standby"):
                task = next((t for t in get_tasks() if t.id == app.task_id), None) if app.task_id else None
                blocks = crew_blocks(app, task)
                lifted = {"host_checked": req.host_checked, "travel_confirmed": req.travel_confirmed}
                left = [b for b in blocks if not (b["code"] in OVERRIDABLE and lifted[OVERRIDABLE[b["code"]]])]
                if left:
                    raise HTTPException(409, {"code": left[0]["code"], "message": left[0]["hi" if req.lang == "hi" else "en"]})
                notes = {"needs_host_check": f"safety skill checked in person by {demo_role}",
                         "beyond_travel_limit": "confirmed they can travel {km} km (beyond the drive's limit)"}
                for b in blocks:   # each lifted block is written into the timeline, next to the decision
                    reason = (reason + " · " if reason else "") + notes[b["code"]].format(km=b.get("km", ""))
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
    def host_confirm(app_id: str, req: HostConfirmReq = HostConfirmReq(), demo_role: str = Depends(require_demo("host_confirm_application"))) -> Application:
        """Host confirms the work. Feeds the verified record: hours default to 4 (drive), 3 (workshop), 0 (anything else = no entry)."""
        with _LOCK:
            app = _get(app_id)
            _transition(app, "host_confirmed", demo_role, req.note.strip())
            opp = pseed.get_opportunity(app.opportunity_id)
            hours = req.hours if req.hours is not None else DEFAULT_HOURS.get(app.type, 0.0)
            if hours > 0:
                skills = req.skills if req.skills is not None else _confirmed_skills(app, opp)
                role = req.role or (app.match.best_role if app.match else None)
                precord.on_host_confirmed(app.youth_id, app.opportunity_id, hours, role, skills)
            return app

    return router
