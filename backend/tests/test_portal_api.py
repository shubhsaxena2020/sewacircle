"""Portal API: happy paths, role gates, posting, reset."""
import base64
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import main
from app.portal import state

DATA = Path(__file__).resolve().parents[1] / "app" / "portal" / "data"
HOST = {"X-Demo-Role": "host"}
VIEWER = {"X-Demo-Role": "viewer"}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    main.S.cards, main.S.ledger = None, None
    state.reset_all()
    yield TestClient(main.app)
    state.reset_all()
    main.S.cards, main.S.ledger = None, None


def b64(name="sample_resume_class12.txt"):
    return base64.b64encode((DATA / name).read_bytes()).decode()


def upload(client, youth="y1", **kw):
    body = dict(youth_id=youth, filename="cv.txt", content_base64=b64(), age=19, district="Kanpur Dehat", education="class12",
                interests=["environment", "bogus"], slots=["sat_morning", "nope"], guardian_consent=None)
    body.update(kw)
    return client.post("/api/portal/profile/resume", json=body)


def test_list_and_get_opportunities(client):
    r = client.get("/api/portal/opportunities")
    assert r.status_code == 200 and len(r.json()) == 10 + 24
    only = client.get("/api/portal/opportunities", params=[("type", "job"), ("type", "workshop")]).json()
    assert {o["type"] for o in only} == {"job", "workshop"}
    assert client.get("/api/portal/opportunities", params={"remote_only": "true", "q": "python"}).json()[0]["id"] == "opp-intern-testing"
    assert client.get("/api/portal/opportunities", params={"min_pay": 30000}).json()[0]["id"] == "opp-fellow-tfi"
    one = client.get("/api/portal/opportunities/opp-fellow-gandhi").json()
    assert one["pay"]["amount_min"] == 24500 and one["modelled_on"]["url"] == "https://www.gandhifellowship.org"
    assert client.get("/api/portal/opportunities/task-01").json()["type"] == "volunteer_drive"
    assert client.get("/api/portal/opportunities/nope").status_code == 404


def test_resume_upload_profile_and_redaction(client):
    r = upload(client)
    assert r.status_code == 200, r.text
    prof = r.json()
    assert prof["slots"] == ["sat_morning"] and prof["interests"] == ["environment"]
    assert prof["facts"] and "first_aid" in prof["skills"] and prof["lat"] and prof["label"].startswith("Youth ")
    assert "9123456780" not in " ".join(prof["resume_lines"]) and "[PHONE]" in " ".join(prof["resume_lines"])
    assert client.get("/api/portal/profile", params={"youth_id": "y1"}).json() == prof
    assert client.get("/api/portal/profile", params={"youth_id": "zz"}).status_code == 404


def test_resume_upload_errors(client):
    assert upload(client, content_base64="***").status_code == 400
    assert upload(client, filename="cv.exe").status_code == 422
    assert upload(client, age=5).status_code == 422
    pdf = base64.b64encode((DATA / "sample_resume_bca.pdf").read_bytes()).decode()
    assert upload(client, filename="cv.pdf", content_base64=pdf).status_code == 200


def test_put_profile(client):
    upload(client)
    r = client.put("/api/portal/profile", json={"youth_id": "y1", "age": 21, "district": "Lucknow", "education": "graduate",
                                                "skills": ["python"], "guardian_consent": True})
    assert r.status_code == 200
    p = r.json()
    assert p["age"] == 21 and p["district"] == "Lucknow" and p["skills"] == ["python"] and p["guardian_consent"] is True
    assert abs(p["lat"] - 26.8) < 0.2 and p["facts"]          # coordinates follow the district; facts kept
    assert client.put("/api/portal/profile", json={"youth_id": "new"}).status_code == 404
    assert client.put("/api/portal/profile", json={"youth_id": "new", "age": 20}).status_code == 200      # typed profile, no resume


def test_match_and_unlock_story(client):
    upload(client, age=24, education="graduate", district="Kanpur Dehat")
    ms = client.post("/api/portal/match", json={"youth_id": "y1"}).json()
    row = next(m for m in ms if m["opportunity_id"] == "opp-fellow-yfi")
    assert row["locked"] == "Needs 12 verified hours, you have 0" and ms.index(row) > 0
    assert client.post("/api/portal/match", json={"youth_id": "none"}).status_code == 404
    # host confirms 14 hours
    r = client.post("/api/portal/record/confirm", headers=HOST,
                    json={"youth_id": "y1", "opportunity_id": "task-01", "hours": 14, "role": "Hygiene educator", "skills": ["hygiene_promotion"]})
    assert r.status_code == 200 and r.json()["hours"] == 14
    assert r.json()["facts"][0]["id"] == "V1" and r.json()["facts"][0]["verified"] is True
    rec = client.get("/api/portal/record", params={"youth_id": "y1"}).json()
    assert rec["hours"] == 14 and rec["entries"][0]["title"] == "Water and hygiene camp"
    row = next(m for m in client.post("/api/portal/match", json={"youth_id": "y1", "lang": "hi"}).json() if m["opportunity_id"] == "opp-fellow-yfi")
    assert row["locked"] is None and row["percent"] > 0
    flt = client.post("/api/portal/match", json={"youth_id": "y1", "filters": {"types": ["fellowship"], "min_pay": 20000}}).json()
    assert {m["opportunity_id"] for m in flt} == {"opp-fellow-gandhi", "opp-fellow-tfi"}


def test_record_roles_and_validation(client):
    body = {"youth_id": "y1", "opportunity_id": "task-01", "hours": 3}
    assert client.post("/api/portal/record/confirm", json=body).status_code == 403                       # default organiser
    assert client.post("/api/portal/record/confirm", headers={"X-Demo-Role": "organiser"}, json=body).status_code == 403
    assert client.post("/api/portal/record/confirm", headers=VIEWER, json=body).status_code == 403
    assert client.post("/api/portal/record/confirm", headers={"X-Demo-Role": "volunteer"}, json=body).status_code == 403
    assert client.post("/api/portal/record/confirm", headers=HOST, json={**body, "hours": 0}).status_code == 422
    assert client.post("/api/portal/record/confirm", headers=HOST, json={**body, "opportunity_id": "nope"}).status_code == 404
    assert client.get("/api/portal/record", params={"youth_id": "empty"}).json()["hours"] == 0
    client.post("/api/portal/record/confirm", headers=HOST, json=body)
    client.post("/api/portal/record/confirm", headers=HOST, json={**body, "hours": 5})           # same drive: replaced, not summed
    assert client.get("/api/portal/record", params={"youth_id": "y1"}).json()["hours"] == 5


NEW = {"type": "workshop", "title": "Sample: Zebra crossing safety workshop", "summary": "road safety zebra", "org_name": "Zebra Trust (sample)",
       "mode": "remote", "pay": {"kind": "free"}, "skills_nice": ["communication"], "keywords": ["road safety"]}


def test_post_opportunity_roles_and_appears_in_match(client):
    for hdrs in (HOST, VIEWER, {"X-Demo-Role": "volunteer"}):
        assert client.post("/api/portal/opportunities", headers=hdrs, json=NEW).status_code == 403
    assert client.post("/api/portal/opportunities", headers={"X-Demo-Role": "bogus"}, json=NEW).status_code == 403
    r = client.post("/api/portal/opportunities", json=NEW)                                          # default organiser
    assert r.status_code == 200, r.text
    opp = r.json()
    assert opp["id"].startswith("opp-posted-") and opp["org_id"].startswith("org-posted-")
    assert client.get(f"/api/portal/opportunities/{opp['id']}").status_code == 200
    upload(client)
    ms = client.post("/api/portal/match", json={"youth_id": "y1", "filters": {"query": "zebra"}}).json()
    assert [m["opportunity_id"] for m in ms] == [opp["id"]] and ms[0]["org_name"] == "Zebra Trust (sample)"
    assert client.post("/api/portal/opportunities", json={**NEW, "id": opp["id"]}).status_code == 409
    assert client.post("/api/portal/opportunities", json={k: v for k, v in NEW.items() if k != "org_name"}).status_code == 422
    assert client.post("/api/portal/opportunities", json={**NEW, "seats": 2, "seats_taken": 3}).status_code == 422
    assert client.post("/api/portal/opportunities", json={**NEW, "title": "x"}).status_code == 422


def test_post_volunteer_drive_matches_with_youth_rules(client):
    drive = {"type": "volunteer_drive", "title": "Sample: Ghat cleanup drive", "org_name": "Ghat Samiti (sample)", "district": "Kanpur Dehat",
             "slot": "sat_morning", "min_age": 16}
    assert client.post("/api/portal/opportunities", json=drive).status_code == 200
    upload(client)
    ms = client.post("/api/portal/match", json={"youth_id": "y1", "filters": {"query": "ghat"}}).json()
    assert ms[0]["locked"] is None and {p["key"] for p in ms[0]["parts"]} == {"skills", "availability", "distance", "interests"}


def test_reset_roles_and_effect(client):
    upload(client)
    client.post("/api/portal/opportunities", json=NEW)
    client.post("/api/portal/record/confirm", headers=HOST, json={"youth_id": "y1", "opportunity_id": "task-01", "hours": 3})
    assert client.post("/api/portal/reset", headers=HOST).status_code == 403
    assert client.post("/api/portal/reset", headers=VIEWER).status_code == 403
    assert client.post("/api/portal/reset").json() == {"ok": True}
    assert len(client.get("/api/portal/opportunities").json()) == 34
    assert client.get("/api/portal/profile", params={"youth_id": "y1"}).status_code == 404
    assert client.get("/api/portal/record", params={"youth_id": "y1"}).json()["hours"] == 0


def test_demo_reset_also_resets_portal(client):
    upload(client)
    client.post("/api/portal/opportunities", json=NEW)
    assert client.post("/api/demo/reset").status_code == 200
    assert client.get("/api/portal/profile", params={"youth_id": "y1"}).status_code == 404
    assert len(client.get("/api/portal/opportunities").json()) == 34


def test_capability_menu_lists_new_actions(client):
    assert "post_opportunity" in client.get("/api/capabilities", params={"role": "organiser"}).json()["actions"]
    assert "confirm_record" in client.get("/api/capabilities", params={"role": "host"}).json()["actions"]
