"""HTTP surface of the scheme eligibility checker (prefix /api/portal/schemes). Youth action ``check_schemes`` (X-Demo-Role).

POST, not GET, only because the optional self-declared answers travel in the body instead of a URL. Nothing is stored:
the answers are used for this one response and dropped, they never reach the profile store, matching or any organiser endpoint.
"""
from __future__ import annotations

from typing import Any, Callable, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, ConfigDict

from . import profiles, schemes

router = APIRouter(prefix="/api/portal/schemes", tags=["schemes"])


def _require(action: str) -> Callable[[Request], str]:
    """Same dependency as main._require_demo (operator token, then demo role, then capability matrix); imported lazily."""
    def dependency(request: Request) -> str:
        from .. import main
        return main._require_demo(action)(request)
    return dependency


class Declared(BaseModel):
    """Self-declared extras. Every field is optional; unknown values are rejected, not guessed."""
    model_config = ConfigDict(extra="forbid")
    income_band: Optional[Literal["up_to_2_5l", "2_5l_to_8l", "8l_to_12l", "above_12l"]] = None
    category: Optional[Literal["general", "obc", "sc", "st"]] = None
    gender: Optional[Literal["female", "male", "other"]] = None
    student: Optional[Literal["yes", "no"]] = None
    bank_account: Optional[Literal["yes", "no"]] = None


class CheckReq(BaseModel):
    youth_id: str
    lang: Literal["en", "hi"] = "en"
    declared: Declared = Declared()


@router.post("/check")
def check(req: CheckReq, demo_role: str = Depends(_require("check_schemes"))) -> Any:
    """Which schemes this profile looks eligible for, rule by rule. Read-only: the profile and every store stay unchanged."""
    prof = profiles.get_profile(req.youth_id)
    if prof is None:
        raise HTTPException(404, "no profile for this youth_id: upload a resume first")
    return schemes.check(prof, req.declared.model_dump(exclude_none=True), req.lang)
