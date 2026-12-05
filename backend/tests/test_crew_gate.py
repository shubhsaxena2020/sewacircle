"""Red-team 77, bug B2: the organiser's "In crew" / "Standby" on the Applicants page must follow the same rules as the
solver (solver/metrics.is_eligible): an under-18 needs recorded guardian consent, and a safety-role skill that is only
self-declared needs a host check before the person is seated. youth_id is a demo identity, not authentication."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app import applications, main
from app.portal import agent_api, state, wiring
from test_portal_journey import upload

DEHAT = dict(lat=26.43, lon=79.95, district="Kanpur Dehat")
ORG = {"X-Demo-Role": "organiser"}
SAFE = {"skills": ["teaching_literacy"], "interests": ["education"], "available_slots": ["sat_morning", "sun_morning"], **DEHAT}
FIRST_AID = {"skills": ["first_aid"], "interests": ["health"], "available_slots": ["sat_morning", "sun_morning"], **DEHAT}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    monkeypatch.delenv("SEWA_LEDGER_PATH", raising=False)
    main.S.cards, main.S.ledger = None, None
    agent_api.set_deps(wiring.build_deps())
    state.reset_all()
    applications.reset()
    yield TestClient(main.app)
    state.reset_all()
    applications.reset()
    main.S.cards, main.S.ledger = None, None


def _apply_seen(c, youth, profile, task_id=None):
    """Apply to the first drive this profile can apply to, then have the organiser read the list (applied -> seen)."""
    tasks = [task_id] if task_id else [t["id"] for t in c.get("/api/tasks").json()]
    for tid in tasks:
        r = c.post("/api/youth/apply", json={"youth_id": youth, "profile": profile, "task_id": tid, "lang": "en"})
        if r.status_code == 200:
            app = r.json()
            rows = c.get(f"/api/drive/{tid}/applicants", headers=ORG).json()["applicants"]
            row = next(x for x in rows if x["id"] == app["id"])
            return app, row
    raise AssertionError(f"{youth} could not apply to any drive")


def _decide(c, aid, decision, **kw):
    return c.post(f"/api/applications/{aid}/decide", json={"decision": decision, **kw}, headers=ORG)


def test_minor_without_consent_cannot_be_put_in_crew_or_standby(client):
    app, row = _apply_seen(client, "gate-minor-1", {"age": 16, **SAFE})
    assert row["crew_block"]["code"] == "needs_guardian_consent"
    assert "guardian consent" in row["crew_block"]["en"].lower() and row["crew_block"]["hi"]
    for d in ("in_crew", "standby"):
        r = _decide(client, app["id"], d)
        assert r.status_code == 409 and r.json()["detail"]["code"] == "needs_guardian_consent", r.text
    hi = _decide(client, app["id"], "in_crew", lang="hi")
    assert "सहमति" in hi.json()["detail"]["message"]
    # declining is always allowed (with a reason), and the status did not move
    assert _decide(client, app["id"], "not_needed", reason="needs consent first").json()["status"] == "not_needed"


def test_minor_with_recorded_guardian_consent_can_be_seated(client):
    y = "gate-minor-2"
    upload(client, y, age=17, guardian_consent=False)
    app, row = _apply_seen(client, y, {"age": 17, **SAFE})
    assert row["crew_block"]["code"] == "needs_guardian_consent"
    assert client.post(f"/api/portal/guardian/{y}/consent/grant").status_code == 200
    rows = client.get(f"/api/drive/{app['task_id']}/applicants", headers=ORG).json()["applicants"]
    assert next(x for x in rows if x["id"] == app["id"])["crew_block"] is None
    assert _decide(client, app["id"], "in_crew").json()["status"] == "in_crew"


def test_self_declared_safety_skill_needs_a_host_check(client):
    app, row = _apply_seen(client, "gate-adult-fa", {"age": 22, **FIRST_AID})
    assert row["host_check_needed"] is True and row["crew_block"]["code"] == "needs_host_check"
    r = _decide(client, app["id"], "in_crew")
    assert r.status_code == 409 and r.json()["detail"]["code"] == "needs_host_check"
    ok = _decide(client, app["id"], "in_crew", host_checked=True).json()
    assert ok["status"] == "in_crew"
    assert "checked in person" in ok["timeline"][-1]["note"]


def test_host_check_does_not_override_missing_consent(client):
    app, _ = _apply_seen(client, "gate-minor-fa", {"age": 16, **FIRST_AID})
    r = _decide(client, app["id"], "in_crew", host_checked=True)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "needs_guardian_consent"


def test_adult_with_a_non_safety_match_is_not_blocked(client):
    app, row = _apply_seen(client, "gate-adult", {"age": 22, **SAFE})
    assert row["crew_block"] is None
    assert _decide(client, app["id"], "standby").json()["status"] == "standby"


def _far_profile(c, factor=1.5, age=22):
    """A profile 1.5x the travel limit north of a drive: it may apply (under twice the limit) but is beyond the limit."""
    for t in c.get("/api/tasks").json():
        lim = t["max_travel_km"]
        prof = {"age": age, "skills": ["teaching_literacy"], "interests": ["education"], "available_slots": [t["slot"]],
                "lat": t["lat"] + factor * lim / 111.0, "lon": t["lon"], "district": t["district"]}
        return t, prof
    raise AssertionError("no tasks")


def test_beyond_travel_limit_needs_the_organiser_to_confirm(client):
    t, prof = _far_profile(client)
    app, row = _apply_seen(client, "gate-far", prof, task_id=t["id"])
    codes = [b["code"] for b in row["crew_blocks"]]
    assert "beyond_travel_limit" in codes, row["crew_blocks"]
    far = next(b for b in row["crew_blocks"] if b["code"] == "beyond_travel_limit")
    assert f"limit is {t['max_travel_km']:.0f} km" in far["en"] and far["hi"]
    assert any("beyond the" in r and "travel limit" in r for r in row["reasons"]), row["reasons"]   # the youth saw it too
    r = _decide(client, app["id"], "in_crew")
    assert r.status_code == 409 and r.json()["detail"]["code"] in codes
    lifts = {"travel_confirmed": True, "host_checked": "needs_host_check" in codes}
    ok = _decide(client, app["id"], "in_crew", **lifts).json()
    assert ok["status"] == "in_crew" and "confirmed they can travel" in ok["timeline"][-1]["note"]


def test_travel_confirmation_does_not_lift_missing_consent(client):
    t, prof = _far_profile(client, age=16)
    app, row = _apply_seen(client, "gate-far-minor", prof, task_id=t["id"])
    r = _decide(client, app["id"], "in_crew", travel_confirmed=True, host_checked=True)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "needs_guardian_consent"
