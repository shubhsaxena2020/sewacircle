"""The portal agent engine: mandate checks, per-type permissions, the overnight cycle, digest, withdraw, undo.

Everything the engine needs from the rest of the portal comes in through `PortalDeps` (plain callables), so the real
seed/match/record/application functions are wired in at integration and tests use fakes.

Guardrails enforced here (not in the LLM): acts only inside SevaSetu; under-18 = never auto-submit (queue only with
guardian consent, else skip); hazardous opportunities are never shown to minors; the truth gate blocks any tailored
resume that is not gate == "pass"; the mandate must be active, consented, <= 30 days and unexpired.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from typing import Callable, Optional

from . import passport as passport_mod
from .config import demo_now, simulated_today
from .models import (AgentAction, AgentActionKind, Mandate, Opportunity, OppMatch, Profile, TailoredResume,
                     VerifiedRecord)
from .tailor import _term_in_text, facts_from_record, tailor

class SubmitRefused(Exception):
    """deps.submit refused (seats full, overlapping commitment, locked, ...). The cycle notes it and moves on."""


# --- dependency injection -----------------------------------------------------------------------------------------


@dataclass
class PortalDeps:
    """Callables supplied by the integration layer. Signatures:

    list_opportunities() -> list[Opportunity]                       all OPEN opportunities of every type
    get_profile(youth_id) -> Profile
    get_record(youth_id) -> VerifiedRecord                          host-confirmed hours/skills (re-read every cycle)
    match(profile, opps, record, lang, today) -> list[OppMatch]     one OppMatch per opp; `locked` set when ineligible
    submit(youth_id, opportunity_id, tailored_id, kind) -> str      kind in applied|enrolled|opted_in; returns application_id.
                                                                    tailored_id is None for drives/workshops/programs.
                                                                    Raises SubmitRefused when the application is not allowed.
    withdraw(application_id) -> None                                frees the seat / marks the application withdrawn
    org_name(org_id) -> str
    """
    list_opportunities: Callable[[], list[Opportunity]]
    get_profile: Callable[[str], Profile]
    get_record: Callable[[str], VerifiedRecord]
    match: Callable[[Profile, list[Opportunity], VerifiedRecord, str, date], list[OppMatch]]
    submit: Callable[[str, str, Optional[str], str], str]
    withdraw: Callable[[str], None]
    org_name: Callable[[str], str]


# --- the permission table (ONE place to change policy) --------------------------------------------------------------
# type -> (action if the opportunity is free / has no cost to the person, action if it has a fee or other cost).
# "free" = pay is None or pay.kind == "free". Stipends/salaries are not costs. Minors ignore this table (queue only).
PERMISSIONS: dict[str, tuple[AgentActionKind, AgentActionKind]] = {
    "volunteer_drive": ("opted_in", "opted_in"),            # the organiser's crew engine still decides
    "workshop": ("enrolled", "queued_for_approval"),
    "program": ("enrolled", "queued_for_approval"),
    "internship": ("applied", "applied"),                   # set to ("queued_for_approval",)*2 to make it one-tap
    "fellowship": ("queued_for_approval", "queued_for_approval"),   # statements need the person's own voice
    "job": ("applied", "applied"),
}
AUTO_KINDS: frozenset[str] = frozenset({"applied", "enrolled", "opted_in"})
TAILORED_TYPES: frozenset[str] = frozenset({"internship", "fellowship", "job"})   # types that carry a resume
CLOSER_TYPES: tuple[str, ...] = ("workshop", "program", "volunteer_drive")
MAX_MANDATE_DAYS = 30
EXPIRES_SOON_DAYS = 3


# --- in-memory state ----------------------------------------------------------------------------------------------

@dataclass
class AgentStore:
    mandates: dict[str, Mandate] = field(default_factory=dict)
    actions: dict[str, list[AgentAction]] = field(default_factory=dict)       # youth_id -> actions in order
    tailored: dict[str, TailoredResume] = field(default_factory=dict)
    last_run: dict[str, datetime] = field(default_factory=dict)              # last run that processed postings
    clock: dict[str, datetime] = field(default_factory=dict)                 # last run time of any outcome (agent_now)
    cycles: dict[str, list[list[str]]] = field(default_factory=dict)          # youth_id -> action ids per cycle
    undone: dict[str, int] = field(default_factory=dict)                      # youth_id -> number of cycles already undone
    retry: dict[str, dict[str, str]] = field(default_factory=dict)            # opps to re-evaluate: id -> last noted reason
    counter: int = 0

    def next_id(self) -> str:
        self.counter += 1
        return f"A{self.counter:05d}"

    def find(self, action_id: str) -> AgentAction:
        for acts in self.actions.values():
            for a in acts:
                if a.id == action_id:
                    return a
        raise KeyError(action_id)


STORE = AgentStore()


def reset_store() -> AgentStore:
    global STORE
    STORE = AgentStore()
    return STORE


# --- mandate ------------------------------------------------------------------------------------------------------

def _n(dt: datetime) -> datetime:
    """Naive UTC, so aware and naive datetimes compare."""
    return dt.astimezone(timezone.utc).replace(tzinfo=None) if dt.tzinfo else dt


def agent_now(youth_id: str, now: Optional[datetime] = None, store: Optional[AgentStore] = None) -> datetime:
    """The one clock of the agent path (run, digest, mandate status, approve): an explicit time, else the time of this
    youth's last (simulated) run, else the demo clock. Never the wall clock, so after a run at simulated time T the
    digest and the inactive check read the same T on stage."""
    if now is not None:
        return now
    return (store or STORE).clock.get(youth_id) or demo_now()


def validate_mandate(m: Mandate) -> list[str]:
    """Structural problems (empty list = valid)."""
    p = []
    if _n(m.expires_at) <= _n(m.starts_at):
        p.append("expires_at must be after starts_at")
    if _n(m.expires_at) - _n(m.starts_at) > timedelta(days=MAX_MANDATE_DAYS):
        p.append(f"mandate may last at most {MAX_MANDATE_DAYS} days")
    if not m.consent_text.strip():
        p.append("consent_text is required")
    if m.consented_at is None:
        p.append("consented_at is required")
    return p


def mandate_inactive_reason(m: Optional[Mandate], now: datetime) -> Optional[str]:
    """None when the agent may act, else why it must do nothing."""
    if m is None:
        return "no mandate"
    if not m.active:
        return "mandate is switched off"
    bad = validate_mandate(m)
    if bad:
        return "invalid mandate: " + "; ".join(bad)
    if _n(now) < _n(m.starts_at):
        return "mandate has not started"
    if _n(now) >= _n(m.expires_at):
        return "mandate expired"
    return None


def set_mandate(m: Mandate, store: Optional[AgentStore] = None) -> Mandate:
    st = store or STORE
    bad = validate_mandate(m)
    if bad:
        raise ValueError("; ".join(bad))
    st.mandates[m.youth_id] = m
    return m


def monthly_pay(opp: Opportunity) -> Optional[float]:
    """Monthly rupee equivalent (floor of the range, else the top) for stipend/salary; None if not comparable."""
    p = opp.pay
    if p is None or p.kind not in ("stipend", "salary"):
        return None
    amt = p.amount_min or p.amount_max
    if p.period == "month":
        return float(amt)
    if p.period == "year":
        return amt / 12
    if p.period == "hour":
        return float(amt) * 160
    if p.period == "total" and opp.duration_weeks:
        return amt / (opp.duration_weeks / 4.345)
    return None


def _is_free(opp: Opportunity) -> bool:
    return opp.pay is None or opp.pay.kind == "free"


def mandate_filter(m: Mandate, opp: Opportunity) -> Optional[str]:
    """None if the opportunity passes every mandate filter, else the reason it does not."""
    if opp.org_id in m.exclude_org_ids:
        return "organisation excluded in your mandate"
    if m.keywords:
        hay = " ".join([opp.title, opp.summary, *opp.keywords])
        if not any(_term_in_text(k, hay) for k in m.keywords):
            return "no mandate keyword in title, summary or keywords"
    if m.districts:
        want = {d.strip().lower() for d in m.districts}
        in_district = (opp.district or "").strip().lower() in want
        remote = m.remote_ok and opp.mode in ("remote", "hybrid")
        if not (in_district or remote):
            return f"outside mandate districts ({opp.district or 'no district'})"
    elif not m.remote_ok and opp.mode == "remote":
        return "remote not allowed by mandate"
    if m.min_pay > 0:
        mp = monthly_pay(opp)
        if mp is None:
            if opp.type not in ("workshop", "program"):
                return f"no stipend/salary to compare with minimum pay Rs {m.min_pay}"
        elif mp < m.min_pay:
            return f"pay Rs {mp:.0f}/month below minimum Rs {m.min_pay}"
    return None


# --- helpers ------------------------------------------------------------------------------------------------------

def _norm(s: str) -> str:
    return " ".join(s.replace("_", " ").lower().split())


def _missing_skills(opp: Opportunity, profile: Profile, record: VerifiedRecord) -> list[str]:
    have = {_norm(s) for s in profile.skills} | {_norm(s) for f in profile.facts for s in f.skills} \
        | {_norm(s) for e in record.entries for s in e.skills}
    return [s for s in opp.skills_required if _norm(s) not in have]


def _shown_to_minor(opp: Opportunity, age: int) -> bool:
    if opp.hazardous:
        return False
    if opp.type == "job" and age < 14:
        return False
    return True


def _permitted_kind(opp: Opportunity, profile: Profile) -> tuple[AgentActionKind, str]:
    """(kind, reason) for an opportunity that is open and already passed the mandate filters."""
    if profile.age < 18:
        if profile.guardian_consent is True:
            return "queued_for_approval", "under 18: queued for one tap, guardian consent on file"
        return "skipped", "guardian consent needed"
    free_kind, paid_kind = PERMISSIONS[opp.type]
    kind = free_kind if _is_free(opp) else paid_kind
    why = {"applied": "applied automatically within your mandate", "enrolled": "enrolled automatically (free)",
           "opted_in": "opted in automatically (the organiser decides)",
           "queued_for_approval": ("fellowship drafts need your own voice: one tap" if opp.type == "fellowship"
                                   else "has a fee: one tap to confirm")}[kind]
    return kind, why


class _Cycle:
    def __init__(self, deps: PortalDeps, store: AgentStore, youth_id: str, now: datetime, mandate: Mandate):
        self.deps, self.st, self.youth_id, self.now, self.m = deps, store, youth_id, now, mandate
        self.new: list[AgentAction] = []

    @property
    def history(self) -> list[AgentAction]:
        return self.st.actions.setdefault(self.youth_id, [])

    def record(self, opp_id: str, kind: AgentActionKind, reason: str, tailored_id: Optional[str] = None,
               app_id: Optional[str] = None) -> AgentAction:
        a = AgentAction(id=self.st.next_id(), youth_id=self.youth_id, at=self.now, opportunity_id=opp_id, kind=kind,
                        reason=reason, tailored_resume_id=tailored_id, application_id=app_id)
        self.history.append(a)
        self.new.append(a)
        return a

    def used_today(self) -> int:
        return sum(1 for a in self.history if a.kind in AUTO_KINDS and not a.approves and _n(a.at).date() == _n(self.now).date())

    def org_recent(self, org_id: str, opps_by_id: dict[str, Opportunity]) -> bool:
        cutoff = _n(self.now) - timedelta(days=self.m.per_org_days)
        for a in self.history:
            o = opps_by_id.get(a.opportunity_id)
            if a.kind == "applied" and o and o.org_id == org_id and _n(a.at) > cutoff:
                return True
        return False

    def cap_reason(self, kind: str, opp: Opportunity, opps_by_id: dict[str, Opportunity]) -> Optional[str]:
        if kind not in AUTO_KINDS:
            return None
        if self.used_today() >= self.m.max_per_day:
            return f"daily cap reached ({self.m.max_per_day} per day)"
        if kind == "applied" and self.org_recent(opp.org_id, opps_by_id):
            return f"already applied to this organisation within {self.m.per_org_days} days"
        return None


def _acted_or_declined(history: list[AgentAction]) -> set[str]:
    """Opportunities the agent must not act on again: acted on (any live kind) or withdrawn by the person."""
    return {a.opportunity_id for a in history if a.withdrawn or a.kind in AUTO_KINDS or a.kind == "queued_for_approval"}


def run_cycle(deps: PortalDeps, youth_id: str, now: datetime, lang: str = "en",
              store: Optional[AgentStore] = None) -> list[AgentAction]:
    """The overnight run with a simulated clock. Returns the actions recorded this cycle (also stored).
    Eligibility, deadlines and the apply flow it triggers all use ``now.date()``, not the demo date."""
    (store or STORE).clock[youth_id] = now        # even when the mandate is inactive, later reads use this same time
    with simulated_today(_n(now).date()):
        return _run_cycle(deps, youth_id, now, lang, store)


def _run_cycle(deps: PortalDeps, youth_id: str, now: datetime, lang: str = "en",
               store: Optional[AgentStore] = None) -> list[AgentAction]:
    st = store or STORE
    m = st.mandates.get(youth_id)
    if mandate_inactive_reason(m, now) is not None:
        return []
    assert m is not None
    profile, record = deps.get_profile(youth_id), deps.get_record(youth_id)
    opps = deps.list_opportunities()
    by_id = {o.id: o for o in opps}
    matches = {x.opportunity_id: x for x in deps.match(profile, opps, record, lang, _n(now).date())}
    cyc = _Cycle(deps, st, youth_id, now, m)
    retry = st.retry.setdefault(youth_id, {})
    last = st.last_run.get(youth_id)
    done = _acted_or_declined(cyc.history)
    todo = [o for o in opps if o.id not in done and (last is None or _n(o.posted_at) > _n(last) or o.id in retry)]
    todo.sort(key=lambda o: (-(matches[o.id].percent if o.id in matches else 0), o.id))
    passport = None
    if record.entries:
        passport = (passport_mod.passport_id_for(record, profile.label or youth_id), record.hours)
    record_facts = facts_from_record(record)

    def note_once(opp: Opportunity, kind: AgentActionKind, reason: str, retryable: bool) -> None:
        """Record a skip once per distinct reason; keep the opportunity under review if retryable."""
        if retryable:
            if retry.get(opp.id) == reason:
                return
            retry[opp.id] = reason
        else:
            retry.pop(opp.id, None)
        cyc.record(opp.id, kind, reason)

    for opp in todo:
        if opp.id in done or opp.type not in m.types:
            continue
        if profile.age < 18 and not _shown_to_minor(opp, profile.age):
            continue
        why_not = mandate_filter(m, opp)
        if why_not:
            note_once(opp, "skipped", why_not, False)
            continue
        mm = matches.get(opp.id)
        if mm is None:
            note_once(opp, "skipped", "no match score available", False)
            continue
        if mm.locked:
            reason = f"locked: {mm.locked}"
            closer = _close_gap(cyc, opp, mm, profile, record, opps, matches, done)
            if closer:
                reason += f"; {closer}"
            note_once(opp, "skipped", reason, True)
            continue
        if mm.percent - mm.response_nudge < m.min_match:      # the organiser-response nudge never decides whether the agent may act
            note_once(opp, "skipped", f"match {mm.percent}% is below your minimum {m.min_match}%", False)
            continue
        kind, why = _permitted_kind(opp, profile)
        if kind == "skipped":
            note_once(opp, "skipped", why, False)
            continue
        cap = cyc.cap_reason(kind, opp, by_id)
        if cap:
            note_once(opp, "skipped", cap, True)
            continue
        tid = None
        if opp.type in TAILORED_TYPES:
            tr = tailor(profile, opp, record_facts, passport=passport)
            st.tailored[tr.id] = tr
            tid = tr.id
            if tr.gate != "pass":
                bad = next((p for l in tr.lines for p in l.problems), "a line failed the truth gate")
                note_once(opp, "held_by_truth_gate", f"truth gate held the resume: {bad}", False)
                cyc.new[-1].tailored_resume_id = tid
                continue
        retry.pop(opp.id, None)
        if kind == "queued_for_approval":
            cyc.record(opp.id, kind, why, tid)
        else:
            try:
                app_id = deps.submit(youth_id, opp.id, tid, kind)
            except SubmitRefused as e:
                note_once(opp, "skipped", f"could not apply: {e}", True)
                continue
            cyc.record(opp.id, kind, why, tid, app_id)
        done.add(opp.id)
    st.last_run[youth_id] = now
    st.cycles.setdefault(youth_id, []).append([a.id for a in cyc.new])
    return cyc.new


def gap_candidates(opps: list[Opportunity], matches: dict[str, OppMatch], missing: list[str], hours_gap: bool, age: int, *,
                   allowed_types: Optional[list[str]] = None, exclude_orgs: Optional[list[str]] = None, done: frozenset[str] | set[str] = frozenset(),
                   target_id: Optional[str] = None, free_only: bool = False, teaches_only: bool = False) -> list[tuple[int, str, Opportunity]]:
    """Open workshops, programmes and drives that would close a gap, best match first as (-percent, id, opp).
    ``hours_gap``: only volunteer drives qualify (they earn verified hours). Otherwise an opportunity qualifies when one of the ``missing``
    skills equals one of its terms (skills, interests, keywords) or appears in its title or summary. Shared by the overnight agent
    (``_close_gap``) and the what-if projection (whatif.py), which also sets ``free_only`` (no fees) and ``teaches_only`` (a skill the
    opportunity merely REQUIRES is not one it teaches)."""
    cands = []
    for o in opps:
        om = matches.get(o.id)
        if (o.type not in CLOSER_TYPES or (allowed_types is not None and o.type not in allowed_types)
                or (exclude_orgs and o.org_id in exclude_orgs) or o.id in done or o.id == target_id or om is None or om.locked):
            continue
        if age < 18 and not _shown_to_minor(o, age):
            continue
        if free_only and not _is_free(o):
            continue
        if hours_gap:
            ok = o.type == "volunteer_drive"
        else:
            terms = [*([] if teaches_only else o.skills_required), *o.skills_nice, *o.interests, *o.keywords]
            hay = " ".join([o.title, o.summary])
            ok = any(_norm(s) == _norm(t) or _term_in_text(s, hay) for s in missing for t in terms) or                 any(_term_in_text(s, hay) for s in missing)
        if ok:
            cands.append((-om.percent, o.id, o))
    cands.sort(key=lambda x: (x[0], x[1]))
    return cands


def _close_gap(cyc: _Cycle, target: Opportunity, mm: OppMatch, profile: Profile, record: VerifiedRecord,
               opps: list[Opportunity], matches: dict[str, OppMatch], done: set[str]) -> Optional[str]:
    """Skill-gap closer: enrol/opt in to an open workshop/program/drive that would unlock `target`. Returns a note or None."""
    hours_gap = target.min_verified_hours > record.hours
    missing = _missing_skills(target, profile, record)
    if not hours_gap and not (missing and "skill" in (mm.locked or "").lower()):
        return None
    m = cyc.m
    cands = gap_candidates(opps, matches, missing, hours_gap, profile.age, allowed_types=m.types, exclude_orgs=m.exclude_org_ids,
                           done=done, target_id=target.id)
    if not cands:
        return "no open workshop, programme or drive found to close the gap"
    cand = cands[0][2]
    kind, why = _permitted_kind(cand, profile)
    reason = f"enrolled to unlock {target.title}"
    if kind == "skipped":
        cyc.record(cand.id, "skipped", why, None)
        return f"suggested {cand.title} but {why}"
    cap = cyc.cap_reason(kind, cand, {o.id: o for o in opps})
    if cap:
        return f"wanted {cand.title}: {cap}"
    if kind == "queued_for_approval":
        cyc.record(cand.id, kind, f"{reason} (needs one tap)")
    else:
        try:
            app_id = cyc.deps.submit(cyc.youth_id, cand.id, None, kind)
        except SubmitRefused as e:
            return f"wanted {cand.title}: {e}"
        cyc.record(cand.id, kind, reason, None, app_id)
    done.add(cand.id)
    return f"{'queued' if kind == 'queued_for_approval' else 'acted on'} {cand.title} to close the gap"


# --- digest / withdraw / undo -------------------------------------------------------------------------------------

def digest(deps: PortalDeps, youth_id: str, since: Optional[datetime] = None, now: Optional[datetime] = None,
           store: Optional[AgentStore] = None) -> dict:
    """The 'Night Shift log'."""
    st = store or STORE
    now = agent_now(youth_id, now, st)
    opps = {o.id: o for o in deps.list_opportunities()}
    acts = [a for a in st.actions.get(youth_id, []) if since is None or _n(a.at) >= _n(since)]
    items, counts = [], {}
    for a in acts:
        o = opps.get(a.opportunity_id)
        counts[a.kind] = counts.get(a.kind, 0) + 1
        items.append({"action_id": a.id, "at": a.at.isoformat(), "kind": a.kind, "opportunity_id": a.opportunity_id,
                      "title": o.title if o else a.opportunity_id, "type": o.type if o else None, "org": deps.org_name(o.org_id) if o else "",
                      "reason": a.reason, "tailored_resume_id": a.tailored_resume_id, "withdrawn": a.withdrawn,
                      "application_id": a.application_id, "approved": a.approved, "approves": a.approves})
    m = st.mandates.get(youth_id)
    out: dict = {"youth_id": youth_id, "items": items, "counts": counts}
    if m:
        used = sum(1 for a in st.actions.get(youth_id, []) if a.kind in AUTO_KINDS and not a.approves and _n(a.at).date() == _n(now).date())
        left = _n(m.expires_at) - _n(now)
        out["caps"] = {"max_per_day": m.max_per_day, "used_today": used, "remaining_today": max(0, m.max_per_day - used),
                       "per_org_days": m.per_org_days}
        out["mandate"] = {"active": m.active, "expires_at": m.expires_at.isoformat(),
                          "days_left": max(0, left.days), "expires_soon": left <= timedelta(days=EXPIRES_SOON_DAYS),
                          "inactive_reason": mandate_inactive_reason(m, now)}
    return out


def withdraw(deps: PortalDeps, action_id: str, store: Optional[AgentStore] = None) -> AgentAction:
    """One-tap withdraw. Idempotent: a second call does nothing. Actions without an application are just dismissed."""
    st = store or STORE
    a = st.find(action_id)
    if a.withdrawn:
        return a
    if a.application_id:
        deps.withdraw(a.application_id)
    if a.approved:      # a queued action the person approved: withdrawing it withdraws the resulting application too
        for x in st.actions.get(a.youth_id, []):
            if x.approves == a.id and not x.withdrawn:
                withdraw(deps, x.id, st)
    a.withdrawn = True
    return a


def undo_last_cycle(deps: PortalDeps, youth_id: str, store: Optional[AgentStore] = None) -> list[AgentAction]:
    """Withdraw everything the most recent cycle did. Calling again does nothing (it never walks further back)."""
    st = store or STORE
    cycles = st.cycles.get(youth_id, [])
    if not cycles or st.undone.get(youth_id) == len(cycles):
        return []
    st.undone[youth_id] = len(cycles)
    out = []
    for aid in cycles[-1]:
        a = st.find(aid)
        if not a.withdrawn and a.kind in AUTO_KINDS | {"queued_for_approval"}:
            out.append(withdraw(deps, aid, st))
    return out


class ApprovalRefused(Exception):
    """Approve not allowed. ``code`` is an HTTP-like status (403 guardian, 404 unknown, 409 state, 422 gate)."""

    def __init__(self, code: int, message: str):
        super().__init__(message)
        self.code = code


_APPROVE_KIND = {"volunteer_drive": "opted_in", "workshop": "enrolled", "program": "enrolled"}


def approve(deps: PortalDeps, action_id: str, youth_id: str, now: Optional[datetime] = None,
            store: Optional[AgentStore] = None) -> AgentAction:
    """One-tap approve of a queued_for_approval action. Returns the NEW entry (applied / enrolled / opted_in).

    Recording choice: the queued action stays in the history with ``approved=True`` and a NEW action entry records the
    submission (``approves`` = the queued id, so it shows in the digest as applied and does not use the agent's daily cap).
    Idempotent: approving again returns the same entry. Allowed only when the action is queued_for_approval, not
    withdrawn, belongs to ``youth_id``, its tailored resume (if any) passed the truth gate, and for under-18s
    guardian_consent is True.
    """
    st = store or STORE
    try:
        a = st.find(action_id)
    except KeyError as e:
        raise ApprovalRefused(404, "unknown action") from e
    if a.youth_id != youth_id:
        raise ApprovalRefused(403, "this action belongs to another demo identity (youth_id is not authentication)")
    done = next((x for x in st.actions.get(youth_id, []) if x.approves == a.id), None)
    if done is not None:
        return done
    if a.kind != "queued_for_approval":
        raise ApprovalRefused(409, f"only queued actions can be approved, this one is {a.kind}")
    if a.withdrawn:
        raise ApprovalRefused(409, "this action was withdrawn")
    tr = st.tailored.get(a.tailored_resume_id) if a.tailored_resume_id else None
    if a.tailored_resume_id and (tr is None or tr.gate != "pass"):
        raise ApprovalRefused(422, "the truth gate did not pass for this resume, so it cannot be submitted")
    profile = deps.get_profile(youth_id)
    if profile.age < 18 and profile.guardian_consent is not True:
        raise ApprovalRefused(403, "guardian consent is needed before an under-18 application can be submitted")
    opp = next((o for o in deps.list_opportunities() if o.id == a.opportunity_id), None)
    if opp is None:
        raise ApprovalRefused(404, "this opportunity is no longer listed")
    kind = _APPROVE_KIND.get(opp.type, "applied")
    now = agent_now(youth_id, now, st)
    try:
        with simulated_today(_n(now).date()):   # the apply flow checks deadlines against the same clock as the run
            app_id = deps.submit(youth_id, opp.id, a.tailored_resume_id, kind)
    except SubmitRefused as e:
        raise ApprovalRefused(409, str(e)) from e
    new = AgentAction(id=st.next_id(), youth_id=youth_id, at=now, opportunity_id=opp.id, kind=kind,  # type: ignore[arg-type]
                      reason=f"approved by you: {a.reason}", tailored_resume_id=a.tailored_resume_id, application_id=app_id,
                      approves=a.id)
    st.actions.setdefault(youth_id, []).append(new)
    a.approved = True
    return new


def forget_youth(youth_id: str, store: Optional[AgentStore] = None) -> dict[str, int]:
    """Erase everything the agent keeps for one youth: mandate, action history, tailored resumes, cycles, clock and retry notes.
    Returns counts only. Applications the agent submitted live in applications.py and are removed there."""
    st = store or STORE
    tailored = [k for k, t in st.tailored.items() if t.youth_id == youth_id]
    for k in tailored:
        del st.tailored[k]
    counts = {"mandates": int(st.mandates.pop(youth_id, None) is not None), "actions": len(st.actions.pop(youth_id, [])),
              "tailored_resumes": len(tailored)}
    for d in (st.last_run, st.clock, st.cycles, st.undone, st.retry):
        d.pop(youth_id, None)
    return counts
