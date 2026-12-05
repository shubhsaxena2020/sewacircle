"""Verified experience record: hours, roles and skills that a HOST confirmed. Nothing here is self-declared.

In memory, keyed by youth_id (a demo identity, not authentication). The apply loop calls on_host_confirmed() when a host
confirms a contribution; until it is wired, POST /api/portal/record/confirm (host role) does the same.
A second confirmation for the same (youth, opportunity) REPLACES the first so a double click never double-counts hours.
"""
from __future__ import annotations

import threading
from datetime import datetime, timezone
from typing import Iterable, Optional

from . import seed
from .models import Fact, VerifiedEntry, VerifiedRecord

_LOCK = threading.RLock()
_RECORDS: dict[str, VerifiedRecord] = {}

HOST_LABEL = "host (demo role)"


def get_record(youth_id: str) -> VerifiedRecord:
    with _LOCK:
        r = _RECORDS.get(youth_id)
        return r.model_copy(deep=True) if r else VerifiedRecord(youth_id=youth_id)


def add_entry(youth_id: str, opportunity_id: str, title: str, hours: float, role: Optional[str] = None,
              skills: Iterable[str] = (), confirmed_by: str = HOST_LABEL, confirmed_at: Optional[datetime] = None) -> VerifiedEntry:
    if hours <= 0:
        raise ValueError("hours must be positive")
    entry = VerifiedEntry(opportunity_id=opportunity_id, title=title, role=role, hours=float(hours),
                          skills=[s.strip().lower() for s in skills if s and s.strip()], confirmed_by=confirmed_by,
                          confirmed_at=confirmed_at or datetime.now(timezone.utc))
    with _LOCK:
        rec = _RECORDS.setdefault(youth_id, VerifiedRecord(youth_id=youth_id))
        rec.entries = [e for e in rec.entries if e.opportunity_id != opportunity_id] + [entry]
    return entry


def on_host_confirmed(youth_id: str, opportunity_id: str, hours: float, role: Optional[str] = None,
                      skills: Iterable[str] = ()) -> VerifiedEntry:
    """Hook for the apply loop: a host confirmed this youth's work on this opportunity."""
    opp = seed.get_opportunity(opportunity_id)
    return add_entry(youth_id, opportunity_id, opp.title if opp else opportunity_id, hours, role, skills)


def record_facts(youth_id: str) -> list[Fact]:
    """The record as Facts (V1, V2, ...; verified=True, no source lines) for the agent's truth gate."""
    facts: list[Fact] = []
    for i, e in enumerate(get_record(youth_id).entries, 1):
        who = f" as {e.role}" if e.role else ""
        facts.append(Fact(id=f"V{i}", kind="verified",
                          text=f"Volunteered {e.hours:g} hours{who} on {e.title} (confirmed by host)",
                          skills=list(e.skills), numbers=[f"{e.hours:g}"], orgs=[], dates=[e.confirmed_at.date().isoformat()],
                          source_lines=[], verified=True))
    return facts


def seed_demo_record(youth_id: str, hours: float = 4.0) -> VerifiedEntry:
    """Demo helper: give a sample youth some host-confirmed hours (default 4, so a 12-hour minimum shows as locked)."""
    return add_entry(youth_id, "task-08", "Cleanliness drive", hours, "Cleaning volunteer", ["teamwork", "community_mobilisation"])


def reset() -> None:
    with _LOCK:
        _RECORDS.clear()


def delete_record(youth_id: str) -> int:
    """Remove the verified record of one youth; returns how many entries went."""
    with _LOCK:
        r = _RECORDS.pop(youth_id, None)
    return len(r.entries) if r else 0
