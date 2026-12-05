"""Guardian view for an under-18 profile: what the agent suggested, what it may do, and the consent state, in EN and HI.

Deterministic. Every sentence comes from i18n.GUARDIAN_TEXT, filled from stored fields of the opportunity, the action and the
profile. No model is called and nothing is inferred. Phone numbers, emails and free-text summaries are never copied in.

youth_id is a DEMO identity, not authentication (see profiles.py): anyone who sends it can open or change this consent.
Consent grant and revoke only set Profile.guardian_consent and write a timestamped log line. The verified record, the
applications and the agent's own history are not touched. agent.approve() reads Profile.guardian_consent at the moment of
the tap, so a revoke takes effect on the next approve call.
"""
from __future__ import annotations

import re
import threading
from datetime import datetime, timezone
from typing import Any, Callable, Optional

from .. import i18n
from . import agent as agent_mod, profiles, scamshield, seed
from .models import AgentAction, Opportunity, Profile

LANGS: tuple[str, str] = ("en", "hi")
_DAYS_EN = {"mon": "Monday", "tue": "Tuesday", "wed": "Wednesday", "thu": "Thursday", "fri": "Friday", "sat": "Saturday", "sun": "Sunday"}
_CONSENT_SKIP_REASON = "guardian consent needed"       # the reason agent._permitted_kind writes for an under-18 without consent

_CONTACT = re.compile(
    r"(?<!\w)[\w.+-]+@[\w-]+(?:\.[\w-]+)+|https?://\S+|www\.\S+|\b(?:wa\.me|t\.me)/\S+|\b[\w-]+\.(?:com|in|org|gov|net)\b\S*|"
    + scamshield._PHONE.pattern + r"|(?<!\d)\d[\d\s-]{7,}\d(?!\d)", re.I)
REMOVED = "[contact removed]"


def _clean(text: str) -> str:
    """Free text written by an organiser (title, organisation, district, skill terms): phone numbers, emails and links are masked."""
    return _CONTACT.sub(REMOVED, text)


_LOCK = threading.RLock()
_LOG: dict[str, list[dict[str, str]]] = {}              # youth_id -> [{"action": "granted"|"revoked", "at": iso}] in order


def reset() -> None:
    with _LOCK:
        _LOG.clear()


class NotApplicable(Exception):
    """The profile is 18 or older, so there is no guardian view."""


def _both(code: str, **params: Any) -> dict[str, str]:
    return {lang: i18n.guardian_text(code, lang, **params) for lang in LANGS}  # type: ignore[arg-type]


def _pair(fn: Callable[[str], str]) -> dict[str, str]:
    return {lang: fn(lang) for lang in LANGS}


def _slot(slot: str, lang: str) -> str:
    if lang == "hi":
        return i18n.slot_label(slot, "hi")
    day, _, period = slot.partition("_")
    return f"{_DAYS_EN.get(day, day)} {period}".strip()


def _rupees(n: int) -> str:
    return f"Rs {n:,}"


def _amount(opp: Opportunity, lang: str) -> str:
    p = opp.pay
    assert p is not None
    span = _rupees(p.amount_min) if p.amount_min == p.amount_max else f"{_rupees(p.amount_min)} to {_rupees(p.amount_max)}"
    return f"{span} {i18n.guardian_period(p.period, lang)}"  # type: ignore[arg-type]


def _money(opp: Opportunity, flagged: bool) -> dict[str, Any]:
    if flagged:     # a flagged posting's own money claims are not repeated as reassurance
        return {"code": "distrust", **_both("money_distrust")}
    p = opp.pay
    if p is None:
        code, params = "money_none_listed", {}
    elif p.kind == "free":
        code, params = "money_free", {}
    elif p.kind == "fee":
        return {"code": "fee", **_pair(lambda l: i18n.guardian_text("money_fee", l, amount=_amount(opp, l)))}  # type: ignore[arg-type]
    else:
        return {"code": p.kind, **_pair(lambda l: i18n.guardian_text("money_pays", l, amount=_amount(opp, l)))}  # type: ignore[arg-type]
    return {"code": code.removeprefix("money_"), **_both(code, **params)}


def _scam(opp: Opportunity) -> dict[str, Any]:
    v = scamshield.verdict(opp)
    if v["flagged"]:
        return {"flagged": True, "check": v["check"], **_both("scam_flagged")}
    check_code = "check_rules_ai" if v["check"] == scamshield.RULES_AND_AI else "check_rules"
    return {"flagged": False, "check": v["check"],
            **_pair(lambda l: i18n.guardian_text("scam_clear", l, check=i18n.guardian_text(check_code, l)))}  # type: ignore[arg-type]


def _when(opp: Opportunity) -> dict[str, str]:
    def line(lang: str) -> str:
        parts: list[str] = []
        if opp.start_date:
            parts.append(i18n.guardian_text("when_start", lang, date=opp.start_date.isoformat()))  # type: ignore[arg-type]
        if opp.slot:
            parts.append(i18n.guardian_text("when_slot", lang, slot=_slot(opp.slot, lang)))  # type: ignore[arg-type]
        if opp.deadline:
            parts.append(i18n.guardian_text("when_deadline", lang, date=opp.deadline.isoformat()))  # type: ignore[arg-type]
        return ". ".join(parts) if parts else i18n.guardian_text("when_none", lang)  # type: ignore[arg-type]
    return _pair(line)


def _does(opp: Opportunity) -> dict[str, str]:
    def line(lang: str) -> str:
        skills = ", ".join(_clean(i18n.skill_label(s, lang)) for s in opp.skills_required)  # type: ignore[arg-type]
        tail = i18n.guardian_text("does_skills", lang, skills=skills) if skills else i18n.guardian_text("does_no_skills", lang)  # type: ignore[arg-type]
        return i18n.guardian_text("does_intro", lang, action=i18n.guardian_text("type_" + opp.type, lang)) + tail  # type: ignore[arg-type]
    return _pair(line)


def _item(opp: Opportunity, org_name: str, status: str) -> dict[str, Any]:
    scam = _scam(opp)
    in_person = {"onsite": "yes", "hybrid": "partly", "remote": "no"}[opp.mode]
    return {
        "opportunity_id": opp.id, "type": opp.type, "title": _clean(opp.title), "run_by": _clean(org_name),
        "status": status, "status_text": _both("status_" + status),
        "where": _pair(lambda l: i18n.guardian_text("where", l, district=_clean(opp.district)) if opp.district else i18n.guardian_text("where_none", l)),  # type: ignore[arg-type]
        "when": _when(opp),
        "hours": _pair(lambda l: i18n.guardian_text("hours_weeks", l, weeks=opp.duration_weeks) if opp.duration_weeks else i18n.guardian_text("hours_none", l)),  # type: ignore[arg-type]
        "money": _money(opp, scam["flagged"]), "scam_check": scam,
        "in_person": in_person, "in_person_text": _both("in_person_" + in_person),
        "what_you_do": _does(opp),
    }


def consent_state(profile: Profile, log: list[dict[str, str]]) -> str:
    """Revoked means a guardian pressed revoke here. A plain False on the profile (set at sign-up) is just not given."""
    if profile.guardian_consent is True:
        return "granted"
    return "revoked" if profile.guardian_consent is False and log and log[-1]["action"] == "revoked" else "not_given"


def build_summary(profile: Profile, actions: list[AgentAction], get_opp: Callable[[str], Optional[Opportunity]],
                  org_name: Callable[[str], str], log: list[dict[str, str]], held: frozenset[str] | set[str] = frozenset(),
                  now: Optional[datetime] = None) -> dict[str, Any]:
    """The guardian summary for ONE under-18 profile. ``actions`` must already be that youth's own actions."""
    if profile.age >= 18:
        raise NotApplicable()
    state = consent_state(profile, log)
    granted = state == "granted"
    withdrawn_sent = {x.approves for x in actions if x.approves and x.withdrawn}      # queued actions whose submission was later withdrawn
    latest: dict[str, AgentAction] = {}                   # one line per opportunity: the newest suggestion or queued action
    for a in actions:
        if a.withdrawn or a.approves:
            continue
        if a.kind == "queued_for_approval" or (a.kind == "skipped" and a.reason == _CONSENT_SKIP_REASON):
            latest[a.opportunity_id] = a
    today = agent_mod._n(agent_mod.agent_now(profile.youth_id, now)).date()     # the agent's simulated clock, never the wall clock
    items: list[dict[str, Any]] = []
    for opp_id, a in latest.items():
        opp = get_opp(opp_id)
        if opp is None or opp_id in held or not agent_mod._shown_to_minor(opp, profile.age):          # hazardous (and under-14 jobs) never reach a minor or a guardian page
            continue
        if a.approved:
            status = "withdrawn" if a.id in withdrawn_sent else "sent"      # an already-sent line stays as it was
        elif opp.deadline is not None and opp.deadline < today:             # same rules as match.py: past deadline / no seats left
            status = "closed_deadline"
        elif opp.seats is not None and opp.seats_taken >= opp.seats:
            status = "closed_full"
        elif a.kind == "skipped":               # nothing is queued yet: with consent the agent lines it up on its next run
            status = "next_run" if granted else "waiting_consent"
        else:
            status = "queued" if granted else "waiting_consent"
        items.append(_item(opp, org_name(opp.org_id), status))
    last = log[-1] if log else None
    at = last["at"] if last and ((last["action"] == "granted") == granted) and state != "not_given" else None
    return {
        "youth_id": profile.youth_id, "label": profile.label, "age": profile.age,
        "consent": {"state": state, "granted": granted, "at": at, "text": _both("consent_" + state),
                    "how_to_revoke": _both("consent_how_to_revoke"), "how_to_grant": _both("consent_how_to_grant")},
        "mandate": {lang: [i18n.guardian_text(c, lang) for c in ("mandate_suggest", "mandate_one_tap", "mandate_no_consent",  # type: ignore[arg-type]
                                                                 "mandate_hazardous", "mandate_inside", "mandate_withdraw")] for lang in LANGS},
        "opportunities": items, "empty_text": _both("no_opportunities"),
        "note": "Demo identity, not authentication. Built only from stored fields; no model wrote this.",
    }


def _need_minor(youth_id: str) -> Profile:
    p = profiles.get_profile(youth_id)
    if p is None:
        raise KeyError(youth_id)
    if p.age >= 18:
        raise NotApplicable()
    return p


def summary_for(youth_id: str) -> dict[str, Any]:
    """Live data: profile store, agent history, seed opportunities. KeyError = no profile, NotApplicable = 18 or older."""
    p = _need_minor(youth_id)

    def org_name(org_id: str) -> str:
        o = seed.get_org(org_id)
        return o.name if o else org_id
    with _LOCK:
        log = list(_LOG.get(youth_id, []))
    from .. import trust
    return build_summary(p, list(agent_mod.STORE.actions.get(youth_id, [])), seed.get_opportunity, org_name, log, set(trust.held_map()))


def note_change(youth_id: str, before: Optional[bool], after: Optional[bool]) -> None:
    """Log a consent flip made outside the guardian page (a re-upload), so consent_state and the log agree. No change, no line."""
    if (before is True) != (after is True):
        with _LOCK:
            _LOG.setdefault(youth_id, []).append({"action": "granted" if after is True else "revoked",
                                                  "at": datetime.now(timezone.utc).isoformat(timespec="seconds")})


def set_consent(youth_id: str, grant: bool) -> dict[str, Any]:
    """Grant or revoke. Writes only Profile.guardian_consent and a log line (UTC timestamp).

    Idempotent: granting when already granted, or revoking when consent was never on, changes and logs nothing.
    """
    with profiles._LOCK:
        p = _need_minor(youth_id)
        if (p.guardian_consent is True) != grant:
            profiles.put_profile(p.model_copy(update={"guardian_consent": grant}))
            with _LOCK:
                _LOG.setdefault(youth_id, []).append({"action": "granted" if grant else "revoked",
                                                      "at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    return summary_for(youth_id)


def forget(youth_id: str) -> int:
    """Erase the consent log of one youth (erasure of the youth's data includes the consent trail); returns the entries removed."""
    with _LOCK:
        return len(_LOG.pop(youth_id, []))


def log_for(youth_id: str) -> list[dict[str, str]]:
    """The consent grant/revoke log of one youth (copy), for the data export."""
    with _LOCK:
        return list(_LOG.get(youth_id, []))
