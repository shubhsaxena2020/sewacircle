"""Portal configuration. DEMO_TODAY is the fixed 'today' of the demo so seed dates and tests are stable.

Override with the environment variable SEWA_DEMO_TODAY (ISO date, e.g. 2026-12-09). Use demo_today() to read it at call time.
"""
from __future__ import annotations

import os
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import date, datetime
from typing import Iterator, Optional

DEFAULT_DEMO_TODAY = date(2026, 12, 8)


def demo_today() -> date:
    raw = os.environ.get("SEWA_DEMO_TODAY", "").strip()
    if raw:
        try:
            return date.fromisoformat(raw)
        except ValueError:
            pass
    return DEFAULT_DEMO_TODAY


_CLOCK: ContextVar[Optional[date]] = ContextVar("sewa_sim_today", default=None)


def effective_today() -> date:
    """The simulated date of the running agent cycle when there is one, else demo_today()."""
    return _CLOCK.get() or demo_today()


@contextmanager
def simulated_today(d: date) -> Iterator[None]:
    """Make effective_today() return ``d`` inside the block (the agent cycle uses its own ``now.date()``)."""
    tok = _CLOCK.set(d)
    try:
        yield
    finally:
        _CLOCK.reset(tok)


DEMO_TODAY: date = demo_today()          # value at import time; seed dates are relative to this


def demo_now() -> datetime:
    return datetime.combine(demo_today(), datetime.min.time()).replace(hour=9)
