"""In-memory profile store keyed by youth_id.

youth_id is a DEMO identity chosen by the caller, not authentication: anyone who sends the same id reads and writes the
same profile. Real deployments need an authenticated identity in front of this. Data is lost on restart and on reset().
"""
from __future__ import annotations

import threading
from typing import Optional

from .models import Profile

_LOCK = threading.RLock()
_PROFILES: dict[str, Profile] = {}


def get_profile(youth_id: str) -> Optional[Profile]:
    with _LOCK:
        p = _PROFILES.get(youth_id)
        return p.model_copy(deep=True) if p else None


def put_profile(profile: Profile) -> Profile:
    with _LOCK:
        _PROFILES[profile.youth_id] = profile.model_copy(deep=True)
        return profile


def reset() -> None:
    with _LOCK:
        _PROFILES.clear()


def delete_profile(youth_id: str) -> bool:
    with _LOCK:
        return _PROFILES.pop(youth_id, None) is not None
