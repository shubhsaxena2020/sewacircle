"""Organiser response score: how fast an organiser answers applications. The answer to "I applied and never heard back".

What it measures, per organisation (``org_stats``)
--------------------------------------------------
* ``median_first_hours``    median hours from "applied" to the organiser's first move (seen, or straight to a decision), over the
                            applications that were answered at all
* ``median_decision_hours`` median hours from "applied" to the decision (in_crew, standby or not_needed)
* ``within_48h_share``      answered within 48 h / all counted applications (an application nobody ever answered counts AGAINST the share)
* ``n``                     counted applications

Where the numbers come from (``basis``)
---------------------------------------
* LIVE: the application timelines in the store (``applications._APPS``). An unanswered application only counts once it is older than
  48 h (before that it is simply pending); a withdrawn one never counts; the 'seen' mark an organiser's own page view makes is a real
  first response, because that is exactly what the youth sees. They update as the demo runs and vanish on reset.
* SAMPLE HISTORY: a fixed, deterministic past per seed organisation (``SAMPLE_PROFILES``), so a fresh demo has numbers to show. It is
  invented, labelled as sample data in every response (``n_sample``, ``basis``) and in the UI tooltip. No real organisation's behaviour.

Fewer than ``MIN_N`` (5) counted applications: tier ``new``, no numbers are invented ("New organiser, no reply history yet").

Tier (from ``within_48h_share``): green >= 0.70, amber >= 0.40, red below. ``new`` when n < 5.

Ranking nudge (``nudge_for``), the exact rule used by match.py
--------------------------------------------------------------
Non-drive, OPEN matches only: red -3 points, amber -1 point, green and new 0. Added to the finished percent, clamped to 0..100, shown
as its own line in the breakdown. Never touches eligibility (locked stays locked, open stays open), never touches volunteer drives
(drive scores stay the original engine's), and does not rescale the tuned weights. It is a user-experience tie-breaker, not a relevance signal.

Expected reply (``expected_reply``)
-----------------------------------
For an applied or seen application: days = max(1, ceil(median hours / 24)), where the median is the organiser's median first response
(applied) or median decision (seen); expected date = the IST calendar day of applied_at + days. Once the IST day of "now" is past that
date with no reply: ``overdue``. New organisers: ``none`` ("No reply history yet").
"""
from __future__ import annotations

import math
import random
import statistics
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from . import seed

MIN_N = 5
WITHIN_H = 48.0
GREEN_AT = 0.70
AMBER_AT = 0.40
NUDGE = {"red": -3, "amber": -1, "green": 0, "new": 0}
NUDGE_NOTE = {
    "red": ("Organiser often doesn't reply: {n}", "आयोजक अक्सर जवाब नहीं देते: {n}"),
    "amber": ("Organiser replies slowly: {n}", "आयोजक देर से जवाब देते हैं: {n}"),
}
IST = timezone(timedelta(hours=5, minutes=30))
SAMPLE_NOTE = ("Sample history: invented past applications per organisation, there so a fresh demo has numbers. "
               "Live applications in this demo are added on top and update the score.")
RESPONSES = ("seen", "in_crew", "standby", "not_needed")
DECISIONS = ("in_crew", "standby", "not_needed")

#: org id -> (n past applications, share answered within 48 h, share never answered). Invented, deterministic.
SAMPLE_PROFILES: dict[str, tuple[int, float, float]] = {
    "org-kdsc": (34, 0.94, 0.00),
    "org-lsmc": (28, 0.89, 0.00),
    "org-vstp": (25, 0.64, 0.04),
    "org-gecc": (30, 0.42, 0.06),
    "org-lihc": (40, 0.31, 0.20),
    "org-rft": (22, 0.91, 0.00),
    "org-plft": (26, 0.52, 0.04),
    "org-cft": (24, 0.83, 0.00),
    "org-odw": (36, 0.30, 0.22),
    "org-gcht": (31, 0.77, 0.03),
    "org-krt": (29, 0.58, 0.07),
}
#: District Youth Offices (the drive organisers): a fixed variety so the drives show badges too.
_DYO_CYCLE = [(24, 0.92, 0.0), (22, 0.85, 0.0), (26, 0.80, 0.04), (21, 0.60, 0.05), (28, 0.88, 0.0)]


def _profile_for(org_id: str) -> Optional[tuple[int, float, float]]:
    if org_id in SAMPLE_PROFILES:
        return SAMPLE_PROFILES[org_id]
    if org_id.startswith("org-dyo-"):
        return _DYO_CYCLE[sum(org_id.encode()) % len(_DYO_CYCLE)]
    return None


_SAMPLE_CACHE: dict[str, list[tuple[Optional[float], Optional[float]]]] = {}


def sample_history(org_id: str) -> list[tuple[Optional[float], Optional[float]]]:
    """Deterministic (first_response_hours, decision_hours) pairs for a seed organisation; None = never answered / no decision yet."""
    if org_id in _SAMPLE_CACHE:
        return _SAMPLE_CACHE[org_id]
    prof = _profile_for(org_id)
    rows: list[tuple[Optional[float], Optional[float]]] = []
    if prof:
        n, fast, ghost = prof
        rng = random.Random(f"resp-sample:{org_id}")
        n_fast = round(n * fast)
        n_ghost = round(n * ghost)
        n_slow = n - n_fast - n_ghost
        for i in range(n_fast):                                       # quick: 2 .. 44 h
            f = 2 + 42 * (i + rng.random() * 0.8) / max(1, n_fast)
            rows.append((round(f, 1), round(f + rng.uniform(3, 40), 1) if rng.random() < 0.9 else None))
        for i in range(n_slow):                                       # slow: 52 .. 200 h
            f = 52 + 148 * (i + rng.random() * 0.8) / max(1, n_slow)
            rows.append((round(f, 1), round(f + rng.uniform(10, 90), 1) if rng.random() < 0.7 else None))
        rows += [(None, None)] * n_ghost
    _SAMPLE_CACHE[org_id] = rows
    return rows


def _parse(iso: str) -> datetime:
    d = datetime.fromisoformat(iso)
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def _live_by_org(now: datetime) -> tuple[dict[str, list[tuple[Optional[float], Optional[float]]]], dict[str, int]]:
    """(org_id -> counted (first, decision) pairs, org_id -> applications waiting for a decision) from the application store."""
    from .. import applications as appmod
    opp_org = {o.id: o.org_id for o in seed.list_opportunities()}
    recs: dict[str, list[tuple[Optional[float], Optional[float]]]] = {}
    waiting: dict[str, int] = {}
    with appmod._LOCK:
        for a in appmod._APPS.values():
            org = opp_org.get(a.opportunity_id)
            if org is None:
                continue
            t0 = _parse(a.timeline[0].at)
            first = next((e for e in a.timeline[1:] if e.status in RESPONSES), None)
            dec = next((e for e in a.timeline[1:] if e.status in DECISIONS), None)
            if a.status in ("applied", "seen"):
                waiting[org] = waiting.get(org, 0) + 1
            if first is None:
                if a.status == "withdrawn" or (now - t0).total_seconds() / 3600 < WITHIN_H:
                    continue                                          # withdrawn, or still inside the 48 h window: not a ghosting yet
                recs.setdefault(org, []).append((None, None))
                continue
            h = lambda e: (_parse(e.at) - t0).total_seconds() / 3600
            recs.setdefault(org, []).append((max(0.0, h(first)), max(0.0, h(dec)) if dec else None))
    return recs, waiting


def tier_of(n: int, share: float) -> str:
    if n < MIN_N:
        return "new"
    return "green" if share >= GREEN_AT else "amber" if share >= AMBER_AT else "red"


def nudge_for(tier: str) -> int:
    return NUDGE.get(tier, 0)


def nudge_note(tier: str, hi: bool = False) -> Optional[str]:
    t = NUDGE_NOTE.get(tier)
    return None if t is None else t[1 if hi else 0].format(n=f"−{abs(NUDGE[tier])}")


def _build(org_id: str, sample: list, live: list, waiting: int) -> dict[str, Any]:
    rows = sample + live
    n = len(rows)
    firsts = [f for f, _ in rows if f is not None]
    decs = [d for _, d in rows if d is not None]
    share = sum(1 for f in firsts if f <= WITHIN_H) / n if n else 0.0
    tier = tier_of(n, share)
    basis = "live" if not sample else "sample history" if not live else "sample history + live"
    ok = tier != "new"
    return {"org_id": org_id, "n": n, "n_sample": len(sample), "n_live": len(live), "basis": basis, "tier": tier,
            "median_first_hours": round(statistics.median(firsts), 1) if ok and firsts else None,
            "median_decision_hours": round(statistics.median(decs), 1) if ok and decs else None,
            "within_48h_share": round(share, 3) if ok else None, "answered_share": round(len(firsts) / n, 3) if ok else None,
            "waiting": waiting, "nudge": nudge_for(tier), "sample_note": SAMPLE_NOTE if sample else None}


def all_stats(now: Optional[datetime] = None, org_ids: Optional[list[str]] = None) -> dict[str, dict[str, Any]]:
    """Stats for every organisation (or the given ids): sample history plus live applications."""
    now = now or datetime.now(timezone.utc)
    live, waiting = _live_by_org(now)
    ids = org_ids if org_ids is not None else sorted({o.id for o in seed.list_orgs()} | set(live))
    return {oid: _build(oid, sample_history(oid), live.get(oid, []), waiting.get(oid, 0)) for oid in ids}


def org_stats(org_id: str, now: Optional[datetime] = None) -> dict[str, Any]:
    return all_stats(now, [org_id])[org_id]


def expected_reply(app: Any, now: Optional[datetime] = None, stats: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    """The 'expected reply by' state of one application: none | expected | overdue | answered (see the module docstring)."""
    now = now or datetime.now(timezone.utc)
    if app.status not in ("applied", "seen"):
        return {"state": "answered" if app.status != "withdrawn" else "none"}
    if stats is None:
        opp = seed.get_opportunity(app.opportunity_id)
        if opp is None:
            return {"state": "none"}
        stats = org_stats(opp.org_id, now)
    hours = stats["median_decision_hours"] if app.status == "seen" and stats["median_decision_hours"] is not None else stats["median_first_hours"]
    if stats["tier"] == "new" or hours is None:
        return {"state": "none"}
    days = max(1, math.ceil(hours / 24))
    applied_day: date = _parse(app.timeline[0].at).astimezone(IST).date()
    by = applied_day + timedelta(days=days)
    overdue = now.astimezone(IST).date() > by
    return {"state": "overdue" if overdue else "expected", "expected_by": datetime(by.year, by.month, by.day, tzinfo=IST).isoformat(),
            "days": days, "median_hours": hours, "n": stats["n"], "basis": stats["basis"]}
