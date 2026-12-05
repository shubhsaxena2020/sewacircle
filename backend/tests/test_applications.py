"""Apply loop (B1 organiser breakdown, B2 youth timeline, B4 over-commit guard). youth_id is a demo identity, not auth."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app import applications, main

DEHAT = dict(lat=26.43, lon=79.95, district="Kanpur Dehat")
PROFILE = {"age": 19, "skills": ["teaching_literacy", "first_aid"], "interests": ["health"],
           "available_slots": ["sat_morning", "sun_morning"], **DEHAT}
ORG = {"X-Demo-Role": "organiser"}
HOST = {"X-Demo-Role": "host"}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    monkeypatch.delenv("SEWA_LEDGER_PATH", raising=False)
    main.S.cards, main.S.ledger = None, None
    applications.reset()
    yield TestClient(main.app)
    applications.reset()
    main.S.cards, main.S.ledger = None, None


def _apply(c, task_id, youth="demo-youth-1", profile=None, lang="en"):
    return c.post("/api/youth/apply", json={"youth_id": youth, "profile": profile or PROFILE, "task_id": task_id, "lang": lang})


def _one(c, task_id="task-01"):
    r = _apply(c, task_id)
    assert r.status_code == 200, r.text
    return r.json()


def test_happy_path_end_to_end(client):
    app = _one(client)
    assert app["status"] == "applied" and app["youth_label"].startswith("Youth ") and "demo-youth-1" not in app["youth_label"]
    assert app["match"]["percent"] == sum(app["match"]["parts"].values())
    assert [e["status"] for e in app["timeline"]] == ["applied"]
    aid = app["id"]
    # organiser opens the applicant list: sees the breakdown, application moves to seen
    r = client.get("/api/drive/task-01/applicants", headers=ORG)
    assert r.status_code == 200, r.text
    row = r.json()["applicants"][0]
    assert row["status"] == "seen" and row["age_band"] == "18-24" and row["label"] == app["youth_label"]
    assert set(row["parts"]) == {"skills", "availability", "distance", "interests"} and row["reasons"] and "name" not in row
    assert r.json()["weights"]["skills"] == 40
    # organiser decides, youth confirms, host marks attendance and confirms
    d = client.post(f"/api/applications/{aid}/decide", json={"decision": "in_crew", "reason": "great fit", "host_checked": True}, headers=ORG)
    assert d.status_code == 200 and d.json()["status"] == "in_crew"
    c = client.post(f"/api/youth/applications/{aid}/confirm", json={"youth_id": "demo-youth-1"})
    assert c.status_code == 200 and c.json()["status"] == "confirmed"
    assert client.post(f"/api/applications/{aid}/host_confirm", json={}, headers=HOST).status_code == 409  # not attended yet
    assert client.post(f"/api/applications/{aid}/attended", json={}, headers=HOST).json()["status"] == "attended"
    done = client.post(f"/api/applications/{aid}/host_confirm", json={}, headers=HOST)
    assert done.status_code == 200 and done.json()["status"] == "host_confirmed"
    mine = client.get("/api/youth/applications", params={"youth_id": "demo-youth-1"}).json()
    assert [e["status"] for e in mine[0]["timeline"]] == ["applied", "seen", "in_crew", "confirmed", "attended", "host_confirmed"]
    assert [e["by_role"] for e in mine[0]["timeline"]] == ["youth", "organiser", "organiser", "youth", "host", "host"]
    assert client.get("/api/youth/applications", params={"youth_id": "someone-else"}).json() == []


def test_minor_cannot_apply_to_an_18_plus_task(client):
    minor = {**PROFILE, "age": 17}
    r = _apply(client, "task-05", profile=minor)           # flood relief is 18+ only
    assert r.status_code == 422 and "18+" in r.json()["detail"]
    assert _apply(client, "task-01", profile=minor).status_code == 200   # a minors-friendly drive is fine


def test_far_task_is_422_and_unknown_task_404(client):
    assert _apply(client, "task-03").status_code == 422     # Gorakhpur is far from Kanpur Dehat
    assert _apply(client, "task-nope").status_code == 404


def test_duplicate_application_is_409(client):
    _one(client)
    r = _apply(client, "task-01")
    assert r.status_code == 409 and "already applied" in r.json()["detail"]


def test_slot_conflict_blocks_a_second_drive_in_the_same_slot(client):
    _one(client, "task-01")                                  # sat_morning
    r = _apply(client, "task-10")                            # also sat_morning
    assert r.status_code == 409
    d = r.json()["detail"]
    assert d["code"] == "slot_conflict" and d["conflicting_task_id"] == "task-01"
    assert "Water and hygiene camp" in d["message"] and "Saturday morning" in d["message"]
    hi = _apply(client, "task-10", lang="hi").json()["detail"]
    assert "शनिवार सुबह" in hi["message"]
    # withdrawing frees the slot
    aid = client.get("/api/youth/applications", params={"youth_id": "demo-youth-1"}).json()[0]["id"]
    assert client.post(f"/api/youth/applications/{aid}/withdraw", json={"youth_id": "demo-youth-1"}).status_code == 200
    assert _apply(client, "task-10").status_code == 200


def test_too_many_active_applications(client, monkeypatch):
    base = main.tasks()[0]
    slots = ["sat_morning", "sun_morning", "sat_afternoon", "sun_afternoon", "sat_evening"]
    fake = [base.model_copy(update={"id": f"x-{i}", "slot": s, "allow_minors": True}) for i, s in enumerate(slots)]
    monkeypatch.setattr(main.S, "tasks", fake)
    profile = {**PROFILE, "available_slots": slots}
    for i in range(applications.MAX_ACTIVE):
        assert _apply(client, f"x-{i}", profile=profile).status_code == 200
    r = _apply(client, "x-3", profile=profile)
    assert r.status_code == 409 and r.json()["detail"]["code"] == "too_many_active"
    assert str(applications.MAX_ACTIVE) in r.json()["detail"]["message"]
    # a different youth is not affected
    assert _apply(client, "x-3", youth="demo-youth-2", profile=profile).status_code == 200


def test_not_needed_application_frees_the_slot(client):
    app = _one(client, "task-01")
    client.get("/api/drive/task-01/applicants", headers=ORG)
    client.post(f"/api/applications/{app['id']}/decide", json={"decision": "not_needed", "reason": "crew full"}, headers=ORG)
    assert _apply(client, "task-10").status_code == 200


def test_invalid_transitions_are_409(client):
    aid = _one(client)["id"]
    # applied cannot jump to a decision, confirmation or attendance
    assert client.post(f"/api/applications/{aid}/decide", json={"decision": "in_crew"}, headers=ORG).status_code == 409
    assert client.post(f"/api/youth/applications/{aid}/confirm", json={"youth_id": "demo-youth-1"}).status_code == 409
    assert client.post(f"/api/applications/{aid}/attended", json={}, headers=HOST).status_code == 409
    client.get("/api/drive/task-01/applicants", headers=ORG)
    client.post(f"/api/applications/{aid}/decide", json={"decision": "not_needed", "reason": "full"}, headers=ORG)
    assert client.post(f"/api/youth/applications/{aid}/confirm", json={"youth_id": "demo-youth-1"}).status_code == 409
    assert client.post(f"/api/applications/{aid}/decide", json={"decision": "in_crew"}, headers=ORG).status_code == 409


def test_role_gates(client):
    aid = _one(client)["id"]
    for role in ("volunteer", "viewer"):
        assert client.get("/api/drive/task-01/applicants", headers={"X-Demo-Role": role}).status_code == 403
    assert client.get("/api/drive/task-01/applicants", headers=HOST).status_code == 200
    assert client.post(f"/api/applications/{aid}/decide", json={"decision": "standby"}, headers=HOST).status_code == 403
    assert client.post(f"/api/applications/{aid}/decide", json={"decision": "standby"}, headers={"X-Demo-Role": "volunteer"}).status_code == 403
    assert client.post(f"/api/applications/{aid}/attended", json={}, headers={"X-Demo-Role": "viewer"}).status_code == 403
    assert client.post(f"/api/applications/{aid}/host_confirm", json={}, headers=ORG).status_code == 403   # host only
    assert client.post(f"/api/applications/{aid}/host_confirm", json={}, headers={"X-Demo-Role": "volunteer"}).status_code == 403
    # the host viewing the list does NOT mark applications seen
    assert client.get("/api/youth/applications", params={"youth_id": "demo-youth-1"}).json()[0]["status"] == "applied"


def test_not_needed_requires_a_reason(client):
    aid = _one(client)["id"]
    client.get("/api/drive/task-01/applicants", headers=ORG)
    for body in ({"decision": "not_needed"}, {"decision": "not_needed", "reason": "   "}):
        assert client.post(f"/api/applications/{aid}/decide", json=body, headers=ORG).status_code == 422
    r = client.post(f"/api/applications/{aid}/decide", json={"decision": "not_needed", "reason": "crew is full"}, headers=ORG)
    assert r.status_code == 200 and r.json()["reason"] == "crew is full" and r.json()["timeline"][-1]["note"] == "crew is full"


def test_organiser_view_marks_seen_and_sorts_by_percent(client):
    _one(client)
    weak = {**PROFILE, "skills": [], "interests": [], "available_slots": []}
    assert _apply(client, "task-01", youth="demo-youth-2", profile=weak).status_code == 200
    rows = client.get("/api/drive/task-01/applicants", headers=ORG).json()["applicants"]
    assert [r["percent"] for r in rows] == sorted((r["percent"] for r in rows), reverse=True) and len(rows) == 2
    assert rows[0]["percent"] > rows[1]["percent"]
    assert all(r["status"] == "seen" and [e["status"] for e in r["timeline"]] == ["applied", "seen"] for r in rows)
    assert client.get("/api/drive/task-nope/applicants", headers=ORG).status_code == 404


def test_withdraw_and_ownership(client):
    aid = _one(client)["id"]
    assert client.post(f"/api/youth/applications/{aid}/withdraw", json={"youth_id": "intruder-1"}).status_code == 403
    r = client.post(f"/api/youth/applications/{aid}/withdraw", json={"youth_id": "demo-youth-1"})
    assert r.status_code == 200 and r.json()["status"] == "withdrawn"
    assert client.post(f"/api/youth/applications/{aid}/withdraw", json={"youth_id": "demo-youth-1"}).status_code == 409
    assert client.post("/api/youth/applications/app-9999/withdraw", json={"youth_id": "demo-youth-1"}).status_code == 404
    assert _apply(client, "task-01").status_code == 200       # may re-apply after withdrawing


def test_withdraw_not_allowed_after_attended(client):
    aid = _one(client)["id"]
    client.get("/api/drive/task-01/applicants", headers=ORG)
    client.post(f"/api/applications/{aid}/decide", json={"decision": "standby", "host_checked": True}, headers=ORG)
    client.post(f"/api/youth/applications/{aid}/confirm", json={"youth_id": "demo-youth-1"})
    client.post(f"/api/applications/{aid}/attended", json={}, headers=HOST)
    assert client.post(f"/api/youth/applications/{aid}/withdraw", json={"youth_id": "demo-youth-1"}).status_code == 409


def test_reset_clears_the_store(client):
    _one(client)
    assert client.get("/api/youth/applications", params={"youth_id": "demo-youth-1"}).json()
    assert client.post("/api/demo/reset", headers=ORG).status_code == 200
    assert client.get("/api/youth/applications", params={"youth_id": "demo-youth-1"}).json() == []
    assert _one(client)["id"] == "app-0001"
