"""One place to reset every in-memory portal store (used by /api/demo/reset and /api/portal/reset)."""
from __future__ import annotations

from . import profiles, record, seed


def reset_all() -> None:
    seed.reset()
    profiles.reset()
    record.reset()
