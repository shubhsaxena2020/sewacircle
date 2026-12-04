"""HTTP surface of team-up (prefix /api/teams). Organiser actions use the capability ``form_teams`` (X-Demo-Role, a demo switch,
NOT authentication). The youth card is open like the other youth reads: it is keyed by the demo ``youth_id`` and returns
teammates' pseudonym label, skills and experience band only."""
from __future__ import annotations

from typing import Any, Callable, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from .. import applications as apps_mod, trust
from . import seed, teams

router = APIRouter(prefix="/api/teams", tags=["teams"])


def _require(action: str) -> Callable[[Request], str]:
    def dependency(request: Request) -> str:
        from .. import main
        return main._require_demo(action)(request)
    return dependency


class FormIn(BaseModel):
    team_size: Optional[int] = Field(default=None, ge=teams.TARGET_SIZE_MIN, le=teams.TARGET_SIZE_MAX)
    seed: Optional[int] = Field(default=None, ge=0, le=10_000)
    locks: Optional[dict[str, int]] = Field(default=None, description="application id -> team number (1-based)")


class LockIn(BaseModel):
    app_id: str
    team: Optional[int] = Field(default=None, ge=1, description="team number to pin to; null removes the lock")


class SwapIn(BaseModel):
    a: str
    b: str


def _opp(opp_id: str) -> Any:
    opp = seed.get_opportunity(opp_id)
    if opp is None:
        raise HTTPException(404, f"unknown opportunity {opp_id!r}")
    if opp.id in trust.held_ids():
        raise HTTPException(409, {"code": "on_hold", "message": "This posting is on hold, so no teams are formed for it."})
    if opp.type not in teams.TEAM_TYPES:
        raise HTTPException(422, f"teams are formed for {', '.join(teams.TEAM_TYPES)}, not {opp.type!r}")
    return opp


def _run(fn: Callable[[], dict[str, Any]]) -> dict[str, Any]:
    try:
        return fn()
    except KeyError as e:
        raise HTTPException(409, {"code": "not_formed", "message": str(e.args[0])}) from e
    except ValueError as e:
        raise HTTPException(409, {"code": "cannot_solve", "message": str(e)}) from e


@router.get("/opportunities")
def team_opportunities(demo_role: str = Depends(_require("form_teams"))) -> dict[str, Any]:
    held = trust.held_ids()
    counts: dict[str, int] = {}
    with apps_mod._LOCK:
        for a in apps_mod._APPS.values():
            if a.status not in apps_mod.INACTIVE:
                counts[a.opportunity_id] = counts.get(a.opportunity_id, 0) + 1
    items = []
    for o in seed.list_opportunities():
        if o.type not in teams.TEAM_TYPES or o.id in held:
            continue
        cur = teams.current(o)
        items.append({"id": o.id, "title": o.title, "type": o.type, "mode": o.mode, "district": o.district,
                      "applicants": counts.get(o.id, 0), "formed": cur is not None, "confirmed": bool(cur and cur["confirmed"])})
    return {"types": list(teams.TEAM_TYPES), "opportunities": items, "synthetic": True}


@router.get("/my")
def my_team(youth_id: str = Query(min_length=4, max_length=64)) -> dict[str, Any]:
    """"Your team": confirmed teams that include this demo identity. Demo identity, not authentication."""
    return {"teams": teams.team_for_youth(youth_id), "synthetic": True}


@router.get("/{opp_id}")
def get_teams(opp_id: str, demo_role: str = Depends(_require("form_teams"))) -> dict[str, Any]:
    opp = _opp(opp_id)
    cur = teams.current(opp)
    if cur is None:
        raise HTTPException(404, "no teams formed yet")
    return cur


@router.post("/{opp_id}/form")
def form_teams(opp_id: str, body: FormIn = FormIn(), demo_role: str = Depends(_require("form_teams"))) -> dict[str, Any]:
    opp = _opp(opp_id)
    locks = {k: v - 1 for k, v in body.locks.items()} if body.locks is not None else None
    return _run(lambda: teams.form(opp, body.team_size, locks, body.seed))


@router.post("/{opp_id}/lock")
def lock(opp_id: str, body: LockIn, demo_role: str = Depends(_require("form_teams"))) -> dict[str, Any]:
    opp = _opp(opp_id)
    return _run(lambda: teams.lock_member(opp, body.app_id, body.team))


@router.post("/{opp_id}/swap")
def swap(opp_id: str, body: SwapIn, demo_role: str = Depends(_require("form_teams"))) -> dict[str, Any]:
    opp = _opp(opp_id)
    return _run(lambda: teams.swap_members(opp, body.a, body.b))


@router.post("/{opp_id}/confirm")
def confirm(opp_id: str, demo_role: str = Depends(_require("form_teams"))) -> dict[str, Any]:
    opp = _opp(opp_id)
    return _run(lambda: teams.confirm(opp))
