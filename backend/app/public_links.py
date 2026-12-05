"""Read-only routes a phone needs to open a verify link cold: the public base URL and a passport lookup by id.

PUBLIC_BASE_URL (env, optional, e.g. http://192.168.1.20:5173) is the address a judge's phone can reach; ops/start.ps1 -Lan
sets it. The passport lookup serves only passports this server issued (pseudonymous label and verified hours, never a
name); the verify page still POSTs what it got back to /api/agent/passport/verify so validity is checked server-side.
"""
from __future__ import annotations

import os
from typing import Any

from fastapi import APIRouter, HTTPException

from .portal import passport as passport_mod

router = APIRouter(tags=["public-links"])


def public_base_url() -> str | None:
    raw = os.environ.get("PUBLIC_BASE_URL", "").strip().rstrip("/")
    return raw or None


@router.get("/api/config/public")
def get_public_config() -> dict[str, Any]:
    return {"public_base_url": public_base_url()}


@router.get("/api/passport/{passport_id}")
def get_passport(passport_id: str) -> dict[str, Any]:
    p = passport_mod.lookup(passport_id)
    if p is None and passport_mod.revoked_at(passport_id):      # the holder erased their data: say so, show nothing else
        raise HTTPException(410, {"code": "revoked", "message": passport_mod.REVOKED_REASON, "passport_id": passport_id})
    if p is None:
        raise HTTPException(404, "unknown passport: it was not issued by this server (or the demo was reset)")
    return p
