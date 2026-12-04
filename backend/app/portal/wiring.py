"""The real PortalDeps: connects the agent engine to the seed, match, record and apply-loop stores.

Everything the agent submits goes through the SAME apply flow as a person's own application (applications.apply_opportunity),
with by_role "agent", so drives, workshops, programmes, internships, fellowships and jobs share one status machine.
"""
from __future__ import annotations

from datetime import date
from typing import Optional

from fastapi import HTTPException

from . import profiles, record as record_mod, seed
from .agent import PortalDeps, SubmitRefused
from .match import match_all
from .models import Opportunity, OppMatch, Profile, VerifiedRecord


def _get_profile(youth_id: str) -> Profile:
    p = profiles.get_profile(youth_id)
    if p is None:
        raise HTTPException(404, "no profile for this youth_id: upload a resume first")
    return p


def _match(profile: Profile, opps: list[Opportunity], record: VerifiedRecord, lang: str, today: date) -> list[OppMatch]:
    from .. import trust
    return match_all(profile, opps, record, "hi" if lang == "hi" else "en", today, held=trust.held_map())


def _submit(youth_id: str, opportunity_id: str, tailored_id: Optional[str], kind: str) -> str:
    from .. import applications
    note = {"applied": "applied by your agent", "enrolled": "enrolled by your agent", "opted_in": "opted in by your agent"}.get(kind, "")
    try:
        app = applications.apply_opportunity(youth_id, opportunity_id, "en", by_role="agent", tailored_id=tailored_id, note=note)
    except HTTPException as e:
        d = e.detail
        raise SubmitRefused(d.get("message", str(d)) if isinstance(d, dict) else str(d)) from e
    return app.id


def _withdraw(application_id: str) -> None:
    from .. import applications
    with applications._LOCK:
        app = applications._get(application_id)
        if app.status != "withdrawn":
            applications._transition(app, "withdrawn", "agent", "withdrawn with one tap")


def _org_name(org_id: str) -> str:
    o = seed.get_org(org_id)
    return o.name if o else org_id


def _open_opportunities() -> list[Opportunity]:
    """What the agent may look at: everything except postings the scam shield holds (it never reads their text)."""
    from . import scamshield
    held = scamshield.held_ids()
    return [o for o in seed.list_opportunities() if o.id not in held]


def build_deps() -> PortalDeps:
    return PortalDeps(list_opportunities=_open_opportunities, get_profile=_get_profile, get_record=record_mod.get_record,
                      match=_match, submit=_submit, withdraw=_withdraw, org_name=_org_name)
