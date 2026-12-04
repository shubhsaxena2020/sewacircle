"""Trust layer: verification badge states, report-and-hold, release, and the recommend integration."""
import pytest
from fastapi.testclient import TestClient

from app import trust
from app.main import app, tasks
from app.youth import YouthProfile, recommend

PROFILE = {"age": 20, "lat": 26.43, "lon": 79.95, "district": "Kanpur Dehat", "skills": ["first_aid"],
           "interests": [], "available_slots": ["sat_morning", "sun_morning"]}


@pytest.fixture()
def client():
    trust.reset()
    yield TestClient(app)
    trust.reset()


def _ids(client, key):
    return {m["task_id"] if key == "matches" else m["task_id"] for m in client.post("/api/youth/recommend", json={"profile": PROFILE})
            .json()[key]}


def test_badge_states(client):
    body = client.get("/api/trust/drives").json()
    assert set(body) == {t.id for t in tasks()}
    unverified = {i for i, v in body.items() if v["verified_by"] is None}
    assert unverified == set(trust.UNVERIFIED_DRIVES) and "task-05" not in unverified
    assert body["task-01"]["verified_by"] == "District Youth Office, Kanpur Dehat (demo verification)"
    assert all(v["held"] is False and v["hold_reason"] is None for v in body.values())


def test_report_holds_the_drive_and_hides_it_from_matches(client):
    assert "task-01" in _ids(client, "matches")
    r = client.post("/api/drive/task-01/report", json={"category": "asks_money", "note": "asked for 200 rupees"})
    assert r.status_code == 200 and r.json()["held"] is True
    assert client.get("/api/trust/drives").json()["task-01"] == {
        "verified_by": "District Youth Office, Kanpur Dehat (demo verification)", "held": True, "hold_reason": trust.HOLD_REASON}
    res = client.post("/api/youth/recommend", json={"profile": PROFILE}).json()
    assert "task-01" not in {m["task_id"] for m in res["matches"]}
    assert [e["reason"] for e in res["excluded"] if e["task_id"] == "task-01"] == ["On hold: under review after a report"]
    hi = client.post("/api/youth/recommend", json={"profile": PROFILE, "lang": "hi"}).json()
    assert [e["reason"] for e in hi["excluded"] if e["task_id"] == "task-01"] == ["रोक पर: शिकायत के बाद जाँच जारी"]


def test_recommend_held_parameter_directly():
    res = recommend(YouthProfile(**PROFILE), tasks(), held={"task-01"})
    assert "task-01" not in {m.task_id for m in res.matches}
    assert "task-01" in {e.task_id for e in res.excluded}


def test_any_role_may_report_but_reading_and_release_are_organiser_only(client):
    for role in ("host", "volunteer", "viewer", "organiser"):
        assert client.post("/api/drive/task-02/report", json={"category": "unsafe"}, headers={"X-Demo-Role": role}).status_code == 200
    for role in ("host", "volunteer", "viewer"):
        assert client.get("/api/trust/reports", headers={"X-Demo-Role": role}).status_code == 403
        r = client.post("/api/drive/task-02/release", json={"resolution": "ok"}, headers={"X-Demo-Role": role})
        assert r.status_code == 403
    assert client.get("/api/trust/drives").json()["task-02"]["held"] is True          # a forbidden release changed nothing


def test_release_unholds_with_a_recorded_resolution(client):
    client.post("/api/drive/task-01/report", json={"category": "fake_organiser", "note": "x"})
    rep = client.get("/api/trust/reports").json()
    assert [h["task_id"] for h in rep["held"]] == ["task-01"] and len(rep["reports"]) == 1
    assert rep["reports"][0]["ts"] and rep["reports"][0]["category"] == "fake_organiser"
    assert client.post("/api/drive/task-01/release", json={"resolution": "Called the district office; genuine."}).status_code == 200
    assert "task-01" in _ids(client, "matches")
    after = client.get("/api/trust/reports").json()
    assert after["held"] == [] and after["releases"][0]["resolution"].startswith("Called the district")
    assert client.post("/api/drive/task-01/release", json={"resolution": "again"}).status_code == 409
    assert client.post("/api/drive/task-01/release", json={"resolution": ""}).status_code == 422


def test_unknown_drive_is_404(client):
    assert client.post("/api/drive/task-99/report", json={"category": "other"}).status_code == 404
    assert client.post("/api/drive/task-99/release", json={"resolution": "x"}).status_code == 404


def test_note_limit_category_and_redaction(client):
    assert client.post("/api/drive/task-01/report", json={"category": "other", "note": "a" * 501}).status_code == 422
    assert client.post("/api/drive/task-01/report", json={"category": "bogus"}).status_code == 422
    assert client.post("/api/drive/task-01/report", json={"category": "other", "note": "a" * 500}).status_code == 200
    client.post("/api/drive/task-01/report", json={"category": "other", "note": "call me on 9876543210"})
    notes = [r["note"] for r in client.get("/api/trust/reports").json()["reports"]]
    assert all("9876543210" not in n for n in notes) and any("[PHONE]" in n for n in notes)


def test_at_most_20_reports_per_drive(client):
    for i in range(25):
        client.post("/api/drive/task-01/report", json={"category": "other", "note": f"n{i}"})
    rows = client.get("/api/trust/reports").json()["reports"]
    assert len(rows) == 20 and rows[-1]["note"] == "n24" and rows[0]["note"] == "n5"


def test_demo_reset_clears_trust_state(client, tmp_path, monkeypatch):
    from app import main
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    client.post("/api/drive/task-01/report", json={"category": "unsafe"})
    assert client.post("/api/demo/reset").status_code == 200
    body = client.get("/api/trust/drives").json()
    assert not any(v["held"] for v in body.values())
    rep = client.get("/api/trust/reports").json()
    scam = rep.pop("scam_held")                      # the two seeded synthetic scam samples are held at load (see test_scamshield.py)
    assert {r["opportunity_id"] for r in scam} == {"opp-scam-sample-1", "opp-scam-sample-2"}
    assert rep == {"reports": [], "held": [], "releases": [], "synthetic": True}
