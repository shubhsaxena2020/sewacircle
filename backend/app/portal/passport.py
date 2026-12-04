"""Seva Passport: a portable, tamper-evident summary of host-confirmed volunteer hours.

Claims carry only the pseudonymous label (never a name) and the verified entries. The signature is HMAC-SHA256 over
canonical JSON with a server key from env SEWA_PASSPORT_KEY. A real deployment would sign asymmetrically (e.g. Open
Badges 3.0 / W3C Verifiable Credentials with an issuer key) so third parties can verify without holding the secret;
HMAC only lets the issuing server verify. The default key below is a DEMO KEY and must never be used in production.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import threading
from datetime import datetime, timezone
from typing import Any, Optional

from .models import VerifiedRecord

DEMO_KEY = "demo-key-not-secret-do-not-use-in-production"


def _key() -> bytes:
    return os.environ.get("SEWA_PASSPORT_KEY", DEMO_KEY).encode()


def _norm(obj: Any) -> Any:
    """Integral floats become ints (8.0 -> 8), so a passport re-serialised by a JavaScript client
    (JSON.parse then JSON.stringify drops the '.0') still verifies."""
    if isinstance(obj, float) and obj.is_integer():
        return int(obj)
    if isinstance(obj, dict):
        return {k: _norm(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_norm(v) for v in obj]
    return obj


def _canon(obj: Any) -> bytes:
    return json.dumps(_norm(obj), sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def _sign(body: dict[str, Any]) -> str:
    return hmac.new(_key(), _canon(body), hashlib.sha256).hexdigest()


def build_claims(record: VerifiedRecord, profile_label: str) -> dict[str, Any]:
    return {"label": profile_label, "hours": record.hours,
            "entries": [{"title": e.title, "role": e.role, "hours": e.hours, "skills": list(e.skills),
                         "confirmed_at": e.confirmed_at.isoformat()} for e in record.entries]}


def passport_id_for(record: VerifiedRecord, profile_label: str) -> str:
    """Deterministic id: changes whenever the verified record changes."""
    return "SP-" + hashlib.sha256(_canon(build_claims(record, profile_label))).hexdigest()[:10].upper()


_ISSUED_LOCK = threading.Lock()
_ISSUED: dict[str, dict[str, Any]] = {}   # passport_id -> latest issued passport, so GET /api/passport/{id} works cold


def remember(passport: dict[str, Any]) -> dict[str, Any]:
    """Keep an issued passport so a verify link (which carries only the id) can be opened on another device."""
    with _ISSUED_LOCK:
        _ISSUED[passport["passport_id"]] = passport
    return passport


def lookup(passport_id: str) -> Optional[dict[str, Any]]:
    with _ISSUED_LOCK:
        return _ISSUED.get(passport_id)


def reset_issued() -> None:
    with _ISSUED_LOCK:
        _ISSUED.clear()


def issue(record: VerifiedRecord, profile_label: str, now: Optional[datetime] = None) -> dict[str, Any]:
    claims = build_claims(record, profile_label)
    body = {"passport_id": passport_id_for(record, profile_label), "claims": claims,
            "issued_at": (now or datetime.now(timezone.utc)).isoformat()}
    return {**body, "signature": _sign(body)}


def verify(passport: dict[str, Any]) -> dict[str, Any]:
    try:
        body = {k: passport[k] for k in ("passport_id", "claims", "issued_at")}
        sig = str(passport["signature"])
    except (KeyError, TypeError):
        return {"valid": False, "reason": "malformed passport"}
    if not hmac.compare_digest(sig, _sign(body)):
        return {"valid": False, "reason": "signature mismatch: the passport was altered or signed with another key"}
    try:
        total = round(sum(float(e["hours"]) for e in body["claims"]["entries"]), 1)
    except (KeyError, TypeError, ValueError):
        return {"valid": False, "reason": "malformed claims"}
    if abs(total - float(body["claims"].get("hours", -1))) > 0.05:
        return {"valid": False, "reason": "hours do not equal the sum of entries"}
    return {"valid": True, "reason": "signature valid"}
