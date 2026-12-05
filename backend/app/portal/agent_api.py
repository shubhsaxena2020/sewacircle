"""HTTP surface of the agent engine (prefix /api/agent). Not wired into main.py: the integrator calls
`set_deps(real_deps)` once and includes `router` in the app."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from fastapi import APIRouter, Body, HTTPException
from pydantic import BaseModel

from . import agent as agent_mod
from . import passport as passport_mod
from .agent import PortalDeps
from .config import demo_now
from .models import Mandate
from .research import research_targets

router = APIRouter(prefix="/api/agent", tags=["agent"])
_deps: Optional[PortalDeps] = None


def set_deps(deps: Optional[PortalDeps]) -> None:
    global _deps
    _deps = deps


def _need() -> PortalDeps:
    if _deps is None:
        raise HTTPException(503, "agent dependencies not wired")
    return _deps


class ResearchIn(BaseModel):
    youth_id: Optional[str] = None
    target_roles: list[str] = []
    skills: list[str] = []
    district: str = ""
    mode: Optional[str] = None


class RunIn(BaseModel):
    youth_id: str
    now: Optional[datetime] = None
    lang: str = "en"


class UndoIn(BaseModel):
    youth_id: str


class ApproveIn(BaseModel):
    youth_id: str
    now: Optional[datetime] = None


class PassportIn(BaseModel):
    youth_id: str


@router.put("/mandate")
def put_mandate(m: Mandate) -> dict[str, Any]:
    try:
        agent_mod.set_mandate(m)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    return m.model_dump(mode="json")


@router.get("/mandate")
def get_mandate(youth_id: str, now: Optional[datetime] = None) -> dict[str, Any]:
    m = agent_mod.STORE.mandates.get(youth_id)
    if m is None:
        raise HTTPException(404, "no mandate")
    return {**m.model_dump(mode="json"), "inactive_reason": agent_mod.mandate_inactive_reason(m, agent_mod.agent_now(youth_id, now))}


@router.post("/research")
def post_research(body: ResearchIn) -> dict[str, Any]:
    roles, skills, district = body.target_roles, body.skills, body.district
    if body.youth_id:   # only roles, skills and district are ever taken from the profile
        p = _need().get_profile(body.youth_id)
        roles, skills, district = roles or p.target_roles, skills or p.skills, district or p.district
    return research_targets(roles, skills, district, body.mode)


@router.post("/run")
def post_run(body: RunIn) -> dict[str, Any]:
    now = body.now or demo_now()   # a run without a time starts from the demo clock; later reads follow agent_now()
    acts = agent_mod.run_cycle(_need(), body.youth_id, now, body.lang)
    return {"actions": [a.model_dump(mode="json") for a in acts],
            "digest": agent_mod.digest(_need(), body.youth_id, now=now)}


@router.get("/digest")
def get_digest(youth_id: str, since: Optional[datetime] = None, now: Optional[datetime] = None) -> dict[str, Any]:
    return agent_mod.digest(_need(), youth_id, since, now)


@router.post("/actions/{action_id}/withdraw")
def post_withdraw(action_id: str) -> dict[str, Any]:
    try:
        return agent_mod.withdraw(_need(), action_id).model_dump(mode="json")
    except KeyError as e:
        raise HTTPException(404, "unknown action") from e


@router.post("/actions/{action_id}/approve")
def post_approve(action_id: str, body: ApproveIn) -> dict[str, Any]:
    """One tap on a queued action: submits it and records a new applied/enrolled entry. Idempotent."""
    d = _need()
    try:
        new = agent_mod.approve(d, action_id, body.youth_id, body.now)
    except agent_mod.ApprovalRefused as e:
        raise HTTPException(e.code, str(e)) from e
    return {"action": new.model_dump(mode="json"), "approved_action_id": new.approves}


@router.post("/undo")
def post_undo(body: UndoIn) -> dict[str, Any]:
    return {"withdrawn": [a.model_dump(mode="json") for a in agent_mod.undo_last_cycle(_need(), body.youth_id)]}


@router.get("/tailored/{tailored_id}")
def get_tailored(tailored_id: str) -> dict[str, Any]:
    tr = agent_mod.STORE.tailored.get(tailored_id)
    if tr is None:
        raise HTTPException(404, "unknown tailored resume")
    return tr.model_dump(mode="json")


@router.post("/passport/issue")
def post_passport_issue(body: PassportIn) -> dict[str, Any]:
    d = _need()
    p = d.get_profile(body.youth_id)
    return passport_mod.remember(passport_mod.issue(d.get_record(body.youth_id), p.label or "Youth"), body.youth_id)


@router.post("/passport/verify")
def post_passport_verify(passport: dict[str, Any] = Body(...)) -> dict[str, Any]:
    return passport_mod.verify(passport)
