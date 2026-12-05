"""Portal HTTP API, prefix /api/portal.

Identity: ``youth_id`` is a DEMO identity chosen by the caller. Profiles and verified records live in memory keyed by it;
there is no login, so anyone sending the same id sees the same data. Roles use the same X-Demo-Role switch as the rest of
the app (capabilities.py), which is a demo switch, NOT authentication. Data is lost on restart and on reset.
"""
from __future__ import annotations

import base64
import binascii
import hashlib
from datetime import datetime
from typing import Any, Callable, Literal, Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from ..taxonomy import SLOTS
from . import erase as erase_mod, guardian, profiles, record as record_mod, responsiveness, resume, scamai, scamshield, seed, state, voice, whatif as whatif_mod
from .config import demo_now, demo_today
from .match import OppFilters, match_all
from .models import Education, Fact, OppMatch, Opportunity, Org, Profile, VerifiedEntry
from .. import trust, youth as youth_mod

router = APIRouter(prefix="/api/portal", tags=["portal"])


def _require(action: str) -> Callable[[Request], str]:
    """Same dependency as main._require_demo (operator token, then demo role, then capability matrix); imported lazily."""
    def dependency(request: Request) -> str:
        from .. import main
        return main._require_demo(action)(request)
    return dependency


# ---------------------------------------------------------------- opportunities

@router.get("/opportunities", response_model=list[Opportunity])
def list_opportunities(type: list[str] = Query(default_factory=list), district: Optional[str] = None, remote_only: bool = False,
                       min_pay: int = 0, q: Optional[str] = None) -> Any:
    from .match import apply_filters
    held = scamshield.held_ids()           # held postings are not listed as open (youth see them only as locked matches)
    return apply_filters([o for o in seed.list_opportunities() if o.id not in held], OppFilters(types=type, district=district, remote_only=remote_only,
                                                               min_pay=min_pay, query=q))


@router.get("/opportunities/{opp_id}", response_model=Opportunity)
def get_opportunity(opp_id: str) -> Any:
    opp = seed.get_opportunity(opp_id)
    if not opp:
        raise HTTPException(404, "unknown opportunity")
    if opp_id in scamshield.held_ids():
        raise HTTPException(404, "this posting is on hold for review")
    return opp


class NewOpportunity(Opportunity):
    """Organiser posting: id and posted_at are optional (server fills them); org_id may be replaced by org_name."""
    id: Optional[str] = None            # type: ignore[assignment]
    org_id: Optional[str] = None        # type: ignore[assignment]
    posted_at: Optional[datetime] = None  # type: ignore[assignment]
    org_name: Optional[str] = Field(default=None, max_length=120)
    org_kind: Literal["govt", "ngo", "company", "institute", "college"] = "ngo"
    title: str = Field(min_length=3, max_length=160)


class PostedOpportunity(Opportunity):
    """The posting plus the scam-shield verdict, so the organiser sees why a post was held."""
    held: bool = False
    hold_reason: Optional[str] = None
    scam_score: int = 0
    scam_signals: list[dict[str, str]] = Field(default_factory=list)
    scam_check: str = scamshield.RULES_ONLY          # "rules + AI check" when the model answered, else "rules-only check"
    ai_review: Optional[dict[str, Any]] = None       # the model's likelihood, reason and quote (organiser view)
    scam_ai_source: Literal["live", "saved", "rules"] = "rules"   # whether the AI check was a live call, a saved (cached) answer, or absent


@router.post("/opportunities", response_model=PostedOpportunity)
def post_opportunity(body: NewOpportunity, demo_role: str = Depends(_require("post_opportunity"))) -> Any:
    data = body.model_dump(exclude={"org_name", "org_kind"})
    if body.seats is not None and body.seats_taken > body.seats:
        raise HTTPException(422, "seats_taken cannot exceed seats")
    if body.max_age is not None and body.max_age < body.min_age:
        raise HTTPException(422, "max_age is below min_age")
    org: Optional[Org] = None
    if not body.org_id:
        if not body.org_name:
            raise HTTPException(422, "give org_id or org_name")
        org = Org(id="org-posted-" + hashlib.sha256(body.org_name.encode()).hexdigest()[:8], name=body.org_name, kind=body.org_kind,
                  district=body.district, sample=True)
        data["org_id"] = org.id
    if body.type == "volunteer_drive" and body.slot is not None and body.slot not in SLOTS:
        raise HTTPException(422, f"unknown slot {body.slot}")
    data["id"] = body.id or seed.next_posted_id()
    data["posted_at"] = body.posted_at or demo_now()
    try:
        stored = seed.add_opportunity(Opportunity(**data), org)
    except ValueError as exc:
        raise HTTPException(409 if "exists" in str(exc) else 422, str(exc)) from exc
    scamshield.record_ai(stored.id, scamai.review(stored))   # AI second opinion; only ever adds a hold
    verdict = scamshield.verdict(stored)    # a flagged posting is stored but held: derived from the same verdict, see scamshield.held_ids
    return PostedOpportunity(**stored.model_dump(), held=verdict["flagged"], hold_reason=scamshield.HOLD_REASON_EN if verdict["flagged"] else None,
                             scam_score=verdict["score"], scam_signals=verdict["signals"], scam_check=verdict["check"], ai_review=verdict["ai"], scam_ai_source=verdict["ai_source"])


# ---------------------------------------------------------------- profile

class ResumeReq(BaseModel):
    youth_id: str = Field(min_length=1, max_length=64)
    filename: str = Field(max_length=200)
    content_base64: str
    age: int = Field(ge=10, le=60)
    district: str = ""
    education: Education = "none"
    interests: list[str] = Field(default_factory=list)
    slots: list[str] = Field(default_factory=list)
    guardian_consent: Optional[bool] = None


def _label(youth_id: str) -> str:
    return "Youth " + hashlib.sha256(youth_id.encode()).hexdigest()[:4].upper()


@router.post("/profile/resume", response_model=Profile)
def upload_resume(req: ResumeReq, background: BackgroundTasks) -> Any:
    try:
        data = base64.b64decode(req.content_base64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(400, "content_base64 is not valid base64") from exc
    try:
        text = resume.extract_text(req.filename, data)
    except resume.ResumeError as exc:
        raise HTTPException(422, str(exc)) from exc
    old = profiles.get_profile(req.youth_id)
    consent = req.guardian_consent if req.guardian_consent is not None else (old.guardian_consent if old else None)
    parsed = resume.parse_resume(text, req.youth_id, allow_ai=not (req.age < 18 and consent is not True))   # under 18 without guardian consent: rules parser only
    coords = seed.district_coords(req.district)
    # an omitted guardian_consent keeps the stored grant (a raw API re-upload must not wipe it); an explicit true/false still sets it
    prof = Profile(youth_id=req.youth_id, label=_label(req.youth_id), age=req.age, district=req.district,
                   lat=coords[0] if coords else None, lon=coords[1] if coords else None, education=req.education,
                   domicile_up=old.domicile_up if old else True, skills=parsed.skills,
                   interests=[i for i in req.interests if i in youth_mod.INTERESTS], slots=[s for s in req.slots if s in SLOTS],
                   target_roles=old.target_roles if old else [], resume_lines=parsed.resume_lines, facts=parsed.facts,
                   guardian_consent=consent)
    if old is not None:
        guardian.note_change(req.youth_id, old.guardian_consent, consent)
    stored = profiles.put_profile(prof)
    background.add_task(_warm_interviews, req.youth_id)     # beat 2a: the pathway and interview come next, so start the polish now (no-op when AI is off)
    return stored


class ProfileUpdate(BaseModel):
    youth_id: str = Field(min_length=1, max_length=64)
    age: Optional[int] = Field(default=None, ge=10, le=60)
    district: Optional[str] = None
    education: Optional[Education] = None
    domicile_up: Optional[bool] = None
    skills: Optional[list[str]] = None
    interests: Optional[list[str]] = None
    slots: Optional[list[str]] = None
    target_roles: Optional[list[str]] = None
    guardian_consent: Optional[bool] = None


@router.put("/profile", response_model=Profile)
def put_profile(body: ProfileUpdate) -> Any:
    prof = profiles.get_profile(body.youth_id)
    if prof is None:
        if body.age is None:
            raise HTTPException(404, "no profile yet: upload a resume or send an age to create one")
        prof = Profile(youth_id=body.youth_id, label=_label(body.youth_id), age=body.age)
    upd = body.model_dump(exclude_unset=True, exclude={"youth_id"})
    if "interests" in upd and upd["interests"] is not None:
        upd["interests"] = [i for i in upd["interests"] if i in youth_mod.INTERESTS]
    if "slots" in upd and upd["slots"] is not None:
        upd["slots"] = [s for s in upd["slots"] if s in SLOTS]
    upd = {k: v for k, v in upd.items() if v is not None or k == "guardian_consent"}
    prof = prof.model_copy(update=upd)
    if "district" in upd:
        c = seed.district_coords(prof.district)
        prof = prof.model_copy(update={"lat": c[0] if c else None, "lon": c[1] if c else None})
    return profiles.put_profile(Profile.model_validate(prof.model_dump()))


class VoiceReq(BaseModel):
    youth_id: str = Field(min_length=1, max_length=64)
    text: str = Field(min_length=1, max_length=voice.MAX_TEXT)      # what the youth said or typed; sent only when they press "Read my words"
    lang: Literal["en", "hi"] = "en"                                # language of the note in the answer


class VoiceExtract(BaseModel):
    chips: list[voice.Chip]
    source: Literal["llm", "rules"]
    ai_source: Literal["live", "saved", "rules"] = "rules"   # live model call, saved (cached) model answer, or rules only
    model: Optional[str] = None
    note: str
    redactions: int = 0            # private details hidden from the model
    dropped: int = 0               # model chips the span gate refused


@router.post("/profile/voice/extract", response_model=VoiceExtract)
def voice_extract(req: VoiceReq) -> Any:
    """Read the words into chips (skill, experience, location, education, language), each with the exact span it came from.
    WRITES NOTHING: the youth reviews the chips and sends the kept ones to /voice/confirm."""
    return voice.extract(req.text, profiles.get_profile(req.youth_id), req.lang)


class VoiceConfirm(VoiceReq):
    chips: list[voice.Chip] = Field(max_length=voice.MAX_CHIPS)
    input: Literal["voice", "typed"] = "typed"                      # how the words were given: marks the facts as self-reported either way


@router.post("/profile/voice/confirm", response_model=Profile)
def voice_confirm(req: VoiceConfirm) -> Any:
    """Merge the chips the youth kept. Every span is re-checked against ``text`` (422 if one is not in it); consent fields are untouched."""
    prof = profiles.get_profile(req.youth_id)
    if prof is None:
        raise HTTPException(404, "no profile yet: upload a resume or save your details first")
    try:
        new = voice.confirm(prof, req.text, req.chips, req.input)
    except voice.VoiceError as exc:
        raise HTTPException(422, {"code": "span_not_in_text", "message": str(exc)}) from exc
    if new.district != prof.district:
        c = seed.district_coords(new.district)
        new = new.model_copy(update={"lat": c[0] if c else None, "lon": c[1] if c else None})
    return profiles.put_profile(Profile.model_validate(new.model_dump()))


@router.get("/profile", response_model=Profile)
def get_profile(youth_id: str) -> Any:
    prof = profiles.get_profile(youth_id)
    if not prof:
        raise HTTPException(404, "no profile for this youth_id")
    return prof


# ---------------------------------------------------------------- match

class MatchReq(BaseModel):
    youth_id: str
    lang: Literal["en", "hi"] = "en"
    filters: Optional[OppFilters] = None


def _precompute_interviews(youth_id: str, opp_ids: list[str]) -> None:
    """Background task: run the interview-question polish ahead of time for the few postings just shown as the next cards, one after the
    other. Never raises (a failed precompute only means the first open waits for the model, as before)."""
    from . import interview
    prof = profiles.get_profile(youth_id)
    if not prof or not interview.ai_enabled() or interview.ai_blocked(prof):    # under 18 without guardian consent: no model call
        return
    rec = record_mod.get_record(youth_id)
    for oid in opp_ids:
        try:
            opp = seed.get_opportunity(oid)
            if opp and oid not in trust.held_ids() and not (opp.hazardous and prof.age < 18):   # same refusals as the interview endpoint
                interview.precompute_questions(opp, rec)
        except Exception:  # noqa: BLE001
            continue


def _warm_interviews(youth_id: str) -> None:
    """Background task after a resume upload: the same top open cards /match would show next, polished now so the interview opens fast even
    straight after the pathway. Uses the record as it is at this moment (0 hours before beat 2d); once hours are confirmed the question text
    changes, so the key changes and this answer is never served for the new record. Never raises."""
    from . import interview
    try:
        prof = profiles.get_profile(youth_id)
        if not prof or not interview.ai_enabled() or interview.ai_blocked(prof):    # under 18 without guardian consent: no model call
            return
        out = match_all(prof, seed.list_opportunities(), record_mod.get_record(youth_id), "en", demo_today(), None, held=trust.held_map())
        top = [m.opportunity_id for m in out if not m.locked][:interview.PRECOMPUTE_TOP]
        _precompute_interviews(youth_id, top)
    except Exception:  # noqa: BLE001
        return


@router.post("/match", response_model=list[OppMatch])
def match(req: MatchReq, background: BackgroundTasks) -> Any:
    prof = profiles.get_profile(req.youth_id)
    if not prof:
        raise HTTPException(404, "no profile for this youth_id: upload a resume first")
    out = match_all(prof, seed.list_opportunities(), record_mod.get_record(req.youth_id), req.lang, demo_today(), req.filters,
                    held=trust.held_map())
    from . import interview
    if interview.ai_enabled() and not interview.ai_blocked(prof):      # off the request path: runs after the response is sent, for the top few open cards only
        top = [m.opportunity_id for m in out if not m.locked][:interview.PRECOMPUTE_TOP]
        if top:
            background.add_task(_precompute_interviews, req.youth_id, top)
    return out


# ---------------------------------------------------------------- skill-gap what-if

class WhatIfReq(BaseModel):
    youth_id: str
    add_skills: list[str] = Field(default_factory=list, max_length=whatif_mod.MAX_SKILLS)
    add_verified_hours: float = Field(default=0, ge=0, le=whatif_mod.MAX_HOURS)
    lang: Literal["en", "hi"] = "en"


def _whatif_profile(youth_id: str) -> Profile:
    prof = profiles.get_profile(youth_id)
    if not prof:
        raise HTTPException(404, "no profile for this youth_id: upload a resume first")
    return prof


@router.post("/whatif")
def whatif(req: WhatIfReq) -> Any:
    """Projection on a COPY of the profile and record: nothing stored changes. Same match_all as /match."""
    return whatif_mod.whatif(_whatif_profile(req.youth_id), record_mod.get_record(req.youth_id), req.add_skills, req.add_verified_hours, req.lang,
                             demo_today(), trust.held_map())


@router.get("/whatif/suggestions")
def whatif_suggestions(youth_id: str, lang: Literal["en", "hi"] = "en") -> Any:
    return whatif_mod.suggestions(_whatif_profile(youth_id), record_mod.get_record(youth_id), lang, demo_today(), trust.held_map())


@router.get("/whatif/skills")
def whatif_skills(q: str = Query(default="", max_length=60), lang: Literal["en", "hi"] = "en") -> Any:
    """Autocomplete for the free-text skill box: the canonical skill each typed text folds to."""
    return whatif_mod.lookup(q, lang)


# ---------------------------------------------------------------- organiser response score

@router.get("/response-stats")
def response_stats() -> Any:
    """Reply-time stats for every organisation: sample history plus live applications (see responsiveness.py). ``basis`` says which."""
    return {"stats": responsiveness.all_stats(), "sample_note": responsiveness.SAMPLE_NOTE,
            "rule": "Open non-drive matches: red organiser -3 points, amber -1, green and new 0. Never changes locked/open, never touches drives."}


@router.get("/orgs/{org_id}/response")
def org_response(org_id: str) -> Any:
    if seed.get_org(org_id) is None:
        raise HTTPException(404, "unknown organisation")
    return responsiveness.org_stats(org_id)


# ---------------------------------------------------------------- verified record

class RecordOut(BaseModel):
    youth_id: str
    hours: float
    entries: list[VerifiedEntry]
    facts: list[Fact]


def _record_out(youth_id: str) -> RecordOut:
    r = record_mod.get_record(youth_id)
    return RecordOut(youth_id=youth_id, hours=r.hours, entries=r.entries, facts=record_mod.record_facts(youth_id))


@router.get("/record", response_model=RecordOut)
def get_record(youth_id: str) -> Any:
    return _record_out(youth_id)


class ConfirmReq(BaseModel):
    youth_id: str = Field(min_length=1, max_length=64)
    opportunity_id: str
    hours: float = Field(gt=0, le=200)
    role: Optional[str] = Field(default=None, max_length=80)
    skills: list[str] = Field(default_factory=list)


@router.post("/record/confirm", response_model=RecordOut)
def confirm_record(req: ConfirmReq, demo_role: str = Depends(_require("confirm_record"))) -> Any:
    """Demo shortcut until the apply loop calls record.on_host_confirmed itself.

    Host role only: the capability is also listed for organiser (the matrix test requires organiser to hold every action),
    so the route itself refuses any role but host. Demo role switch, not authentication.
    """
    if demo_role != "host":
        raise HTTPException(403, f"the demo role {demo_role!r} may not confirm_record: only a host confirms. "
                                 "This is a demo role switch, not authentication.")
    if not seed.get_opportunity(req.opportunity_id):
        raise HTTPException(404, "unknown opportunity")
    record_mod.on_host_confirmed(req.youth_id, req.opportunity_id, req.hours, req.role, req.skills)
    return _record_out(req.youth_id)


@router.post("/reset")
def reset(demo_role: str = Depends(_require("reset_demo"))) -> dict:
    from .. import applications
    state.reset_all()
    applications.reset()           # applications and passports too, so this matches /api/demo/reset
    return {"ok": True}


# ---------------------------------------------------------------- guardian view (under-18 only)

def _guardian(youth_id: str, grant: Optional[bool] = None) -> Any:
    """404 when there is no profile and 404 'not applicable' for 18+ (a distinct message). Demo identity, not authentication."""
    try:
        return guardian.summary_for(youth_id) if grant is None else guardian.set_consent(youth_id, grant)
    except KeyError as exc:
        raise HTTPException(404, "no profile for this youth_id") from exc
    except guardian.NotApplicable as exc:
        raise HTTPException(404, "not applicable: the guardian view exists only for profiles under 18") from exc


@router.get("/guardian/{youth_id}")
def guardian_view(youth_id: str) -> Any:
    """Plain-language summary (EN and HI) of what the agent suggested, its mandate, and the consent state. Stored fields only."""
    return _guardian(youth_id)


@router.post("/guardian/{youth_id}/consent/grant")
def guardian_grant(youth_id: str) -> Any:
    return _guardian(youth_id, True)


@router.post("/guardian/{youth_id}/consent/revoke")
def guardian_revoke(youth_id: str) -> Any:
    """Takes effect on the next approve: agent.approve() reads the profile's consent at the moment of the tap."""
    return _guardian(youth_id, False)


# ---------------------------------------------------------------- download and delete my data (volunteer role only; see erase.py)

class EraseConfirm(BaseModel):
    confirm: str = ""                       # must be the word DELETE: the server refuses a delete without the typed confirmation


class EraseReq(EraseConfirm):
    youth_id: str = Field(min_length=1, max_length=64)


def _export(youth_id: str) -> JSONResponse:
    out = erase_mod.export_data(youth_id)
    if out is None:
        raise HTTPException(404, "no data is held for this youth_id")
    return JSONResponse(out, headers={"Content-Disposition": 'attachment; filename="sevasetu-my-data.json"'})


def _erase(youth_id: str, confirm: str) -> Any:
    if confirm != erase_mod.CONFIRM_WORD:
        raise HTTPException(422, f'type {erase_mod.CONFIRM_WORD} to confirm: deleting cannot be undone')
    return erase_mod.erase(youth_id)


@router.get("/export")
def export_my_data(youth_id: str, demo_role: str = Depends(_require("export_own_data"))) -> Any:
    """Everything held for this youth_id as JSON. Demo identity, not authentication."""
    return _export(youth_id)


@router.post("/erase")
def erase_my_data(req: EraseReq, demo_role: str = Depends(_require("erase_own_data"))) -> Any:
    """Delete the profile, record, applications, agent history, consent log and passports of this youth_id; issued passports then verify as revoked."""
    return _erase(req.youth_id, req.confirm)


def _need_minor_or_404(youth_id: str) -> None:
    try:
        guardian._need_minor(youth_id)
    except KeyError as exc:
        raise HTTPException(404, "no profile for this youth_id") from exc
    except guardian.NotApplicable as exc:
        raise HTTPException(404, "not applicable: the guardian view exists only for profiles under 18") from exc


@router.get("/guardian/{youth_id}/export")
def guardian_export(youth_id: str, demo_role: str = Depends(_require("export_own_data"))) -> Any:
    """The guardian downloads the data held about an under-18. 404 for an 18+ profile."""
    _need_minor_or_404(youth_id)
    return _export(youth_id)


@router.post("/guardian/{youth_id}/erase")
def guardian_erase(youth_id: str, req: EraseConfirm, demo_role: str = Depends(_require("erase_own_data"))) -> Any:
    """The guardian deletes the data held about an under-18. 404 for an 18+ profile."""
    _need_minor_or_404(youth_id)
    return _erase(youth_id, req.confirm)
