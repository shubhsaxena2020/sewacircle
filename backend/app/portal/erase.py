"""Download and delete the data SevaSetu holds about one young person ("Download my data", "Delete my data").

DEMO IDENTITY, NOT AUTHENTICATION: ``youth_id`` is chosen by the browser, so anyone who sends it can export or erase that profile.
This is a design toward DPDP access and erasure rights (see docs/v8/DPDP-MAPPING.md rows 11 and 12), not a compliant process.

What is held per youth, and where (every store below is in process memory, keyed by youth_id):
profile (profiles.py), verified record (record.py), applications and their passports (applications.py, passport.py), the agent's
mandate, action history and tailored resumes (agent.py), the guardian consent log (guardian.py), and the confirmed or drafted
teams that name the person's applications (teams.py).

What is NOT keyed to a youth, so nothing is exported or deleted for it:
* the evidence ledger and card store: they are about the volunteer roster (``volunteer_id``), and the apply loop never writes to
  them (applications.py, "Why this is NOT written into the evidence ledger"). A portal youth_id has no link to any card.
* backend/data/llm_cache: files are named by a hash of the prompt and hold only the model's answer, with no youth_id and no stored
  prompt, so no entry can be tied to a person. Callers mask phones, emails and ID numbers before a prompt is sent (llm/redact.py).
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from . import agent as agent_mod, guardian, passport as passport_mod, profiles, record as record_mod, teams
from .models import Profile

CONFIRM_WORD = "DELETE"

NOT_HELD = {
    "ledger": ("The evidence ledger and card store are about the volunteer roster, not about portal profiles. The apply loop never writes to "
               "them, and a youth_id has no link to any card, so there are no ledger items about this person."),
    "llm_cache": ("Saved model answers are filed by a hash of the prompt and carry no youth_id and no prompt text, so none can be tied to "
                  "this person. Phone numbers, emails and ID numbers are masked before any prompt is built."),
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _passport_ids(youth_id: str, app_pids: list[str]) -> list[str]:
    return sorted(set(passport_mod.owned_by(youth_id)) | set(app_pids))


def export_data(youth_id: str) -> dict[str, Any] | None:
    """Everything held for this youth as one JSON-ready dict, or None when nothing is held at all."""
    from .. import applications
    prof: Profile | None = profiles.get_profile(youth_id)
    rec = record_mod.get_record(youth_id)
    with applications._LOCK:
        apps = [a.model_dump(mode="json") for a in applications._APPS.values() if a.youth_id == youth_id]
    store = agent_mod.STORE
    mandate = store.mandates.get(youth_id)
    actions = [a.model_dump(mode="json") for a in store.actions.get(youth_id, [])]
    tailored = [t.model_dump(mode="json") for t in store.tailored.values() if t.youth_id == youth_id]
    log = guardian.log_for(youth_id)
    pids = _passport_ids(youth_id, [a["passport_id"] for a in apps if a.get("passport_id")])
    passports = [p for p in (passport_mod.lookup(pid) for pid in pids) if p is not None]
    if not any((prof, rec.entries, apps, mandate, actions, tailored, log, passports)):
        return None
    return {
        "exported_at": _now(), "youth_id": youth_id,
        "about": ("Everything SevaSetu holds about this demo identity, in one file. Demo identity, not authentication. Synthetic data. "
                  "Designed toward the DPDP right of access; not a compliant process."),
        "profile": prof.model_dump(mode="json") if prof else None,
        "consent": {"guardian_consent": prof.guardian_consent if prof else None, "guardian_log": log,
                    "agent_mandate": mandate.model_dump(mode="json") if mandate else None},
        "verified_record": {"hours": rec.hours, "entries": [e.model_dump(mode="json") for e in rec.entries]},
        "applications": apps,
        "agent": {"actions": actions, "tailored_resumes": tailored},
        "passports": passports,
        "teams": teams.team_for_youth(youth_id),
        "evidence_ledger": {"items": [], "note": NOT_HELD["ledger"]},
        "model_cache": {"items": [], "note": NOT_HELD["llm_cache"]},
    }


def erase(youth_id: str) -> dict[str, Any]:
    """Delete everything held for this youth. Idempotent. Returns a receipt of counts and ids: no personal data."""
    from .. import applications
    gone_apps, app_pids = applications.erase_youth(youth_id)
    pids = _passport_ids(youth_id, app_pids)
    revoked = passport_mod.revoke(pids)
    agent_counts = agent_mod.forget_youth(youth_id)
    removed = {
        "profile": int(profiles.delete_profile(youth_id)),
        "verified_entries": record_mod.delete_record(youth_id),
        "applications": len(gone_apps),
        "agent_mandates": agent_counts["mandates"], "agent_actions": agent_counts["actions"], "tailored_resumes": agent_counts["tailored_resumes"],
        "consent_log_entries": guardian.forget(youth_id),
        "team_drafts_reset": teams.forget_apps({a.id for a in gone_apps}),
        "passports_revoked": len(revoked),
    }
    return {"erased": True, "erased_at": _now(), "removed": removed, "revoked_passport_ids": revoked,
            "kept": {"revocation_record": "passport id and revocation time only, no label, hours or youth_id", **NOT_HELD}}
