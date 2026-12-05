"""Pins DEMO-SCRIPT beat 2 (stage path) to the real backend.

Script claim: for the stage profile (age 19, Education + Health, Sat morning, sample resume) one row is locked at 0 verified
hours ("needs 8 verified hours, you have 0") and unlocks after the host confirms 14 hours. That row is the Community data
internship, NOT a fellowship: no seed fellowship can show locked-then-unlocked for an age-19 profile. Demo identity, synthetic data.
"""
from __future__ import annotations

import base64
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import applications, main
from app.portal import agent_api, seed, state, wiring

ROOT = Path(__file__).resolve().parents[2]
RESUME = ROOT / "frontend" / "scripts" / "fixtures" / "sample-resume.txt"
SCRIPT = ROOT / "docs" / "v8" / "DEMO-SCRIPT.md"
HOST = {"X-Demo-Role": "host"}
YOUTH = "stage-youth"
SCRIPTED = "opp-intern-data"       # the row beat 2b/2e names
SCRIPTED_HOURS = 8                 # the number beat 2b says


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


def _stage_profile(c):
    # the /profile page defaults: district Kanpur Nagar, education ug_student
    r = c.post("/api/portal/profile/resume", json=dict(
        youth_id=YOUTH, filename="sample-resume.txt", content_base64=base64.b64encode(RESUME.read_bytes()).decode(),
        age=19, district="Kanpur Nagar", education="ug_student", interests=["education", "health"], slots=["sat_morning"]))
    assert r.status_code == 200, r.text


def _matches(c):
    r = c.post("/api/portal/match", json=dict(youth_id=YOUTH, lang="en", filters={}))
    assert r.status_code == 200, r.text
    return {m["opportunity_id"]: m for m in r.json()}


def test_beat2_scripted_row_locks_at_zero_and_unlocks_at_14_hours(client):
    _stage_profile(client)
    m = _matches(client)[SCRIPTED]
    assert m["locked"] == f"Needs {SCRIPTED_HOURS} verified hours, you have 0" and m["percent"] == 0
    assert seed.get_opportunity(SCRIPTED).min_verified_hours == SCRIPTED_HOURS
    r = client.post("/api/portal/record/confirm", headers=HOST, json=dict(
        youth_id=YOUTH, opportunity_id="task-08", hours=14, role="Hygiene volunteer"))
    assert r.status_code == 200, r.text
    m = _matches(client)[SCRIPTED]
    assert m["locked"] is None and m["percent"] > 0


def test_beat2_no_fellowship_is_the_locked_then_unlocked_row_for_this_profile(client):
    """Guards the old script line 'The fellowship is locked: it needs 12 verified hours': it was false."""
    _stage_profile(client)
    fellowships = [o.id for o in seed.list_opportunities() if o.type == "fellowship"]
    assert fellowships
    before = _matches(client)
    client.post("/api/portal/record/confirm", headers=HOST, json=dict(youth_id=YOUTH, opportunity_id="task-08", hours=14))
    after = _matches(client)
    for fid in fellowships:
        assert not (before[fid]["locked"] and not after[fid]["locked"]), f"{fid} now unlocks: the script may name a fellowship again"
    # the civic fellowship is open from the start (no hour minimum), so it can never be "the locked one"
    assert seed.get_opportunity("opp-fellow-civic").min_verified_hours == 0 and before["opp-fellow-civic"]["locked"] is None


def test_demo_script_beat2_text_names_the_scripted_row():
    text = SCRIPT.read_text(encoding="utf-8")
    assert f"it needs {SCRIPTED_HOURS} verified hours and the person has 0" in text
    assert "The data internship is locked" in text and "The fellowship is locked" not in text
