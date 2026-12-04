"""One place to reset every in-memory portal store (used by /api/demo/reset and /api/portal/reset)."""
from __future__ import annotations

from . import agent, guardian, profiles, record, scamshield, seed, teams


def reset_all() -> None:
    seed.reset()
    profiles.reset()
    record.reset()
    agent.reset_store()
    teams.reset()
    guardian.reset()
    scamshield.reset()           # scam-shield releases belong to the postings they released
