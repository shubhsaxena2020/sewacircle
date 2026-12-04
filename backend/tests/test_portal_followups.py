"""Backend follow-ups: trust holds on the portal paths, the agent's simulated clock, reset parity, free-text skill ids."""
from __future__ import annotations

import base64
from datetime import date, datetime

import pytest
from fastapi import HTTPException

from app import applications, trust
from app.main import tasks
from app.portal import agent, config, profiles, state
from test_portal_journey import FELLOWSHIP, ORG, client, mandate, match_of, upload  # noqa: F401  (client is a fixture)

DRIVE = "task-01"
HELD_EN = "On hold: under review after a report"
HELD_HI = "रोक पर: शिकायत के बाद जाँच जारी"


@pytest.fixture(autouse=True)
def _clean_trust():
    trust.reset()
    yield
    trust.reset()


def _title(task_id):
    return next(t.title for t in tasks() if t.id == task_id)


def _agent_actions(c, y, opp_id, now="2026-12-08T22:00:00"):
    r = c.post("/api/agent/run", json={"youth_id": y, "now": now})
    assert r.status_code == 200, r.text
    return [a for a in r.json()["actions"] if a["opportunity_id"] == opp_id]


def test_hold_blocks_apply_match_and_agent_then_release_restores(client):
    c, y = client, "hold-19"
    upload(c, y)
    assert match_of(c, y, DRIVE)["locked"] is None
    assert c.put("/api/agent/mandate", json=mandate(y, ["volunteer_drive"], keywords=[_title(DRIVE)])).status_code == 200

    assert c.post(f"/api/drive/{DRIVE}/report", json={"category": "unsafe"}).json()["held"] is True
    for path, body in (("/api/portal/apply", {"youth_id": y, "opportunity_id": DRIVE}),
                       ("/api/youth/apply", {"youth_id": y, "task_id": DRIVE, "profile": {
                           "age": 19, "lat": 26.43, "lon": 79.95, "district": "Kanpur Dehat", "skills": [], "interests": [],
                           "available_slots": ["sat_morning", "sun_morning"]}})):
        r = c.post(path, json=body)
        assert r.status_code == 409 and r.json()["detail"] == {"code": "on_hold", "message": HELD_EN}, (path, r.text)
    hi = c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": DRIVE, "lang": "hi"})
    assert hi.status_code == 409 and hi.json()["detail"]["message"] == HELD_HI
    m = match_of(c, y, DRIVE)
    assert m["locked"] == HELD_EN and m["percent"] == 0
    assert c.post("/api/portal/match", json={"youth_id": y, "lang": "hi"}).json()
    assert next(x for x in c.post("/api/portal/match", json={"youth_id": y, "lang": "hi"}).json()
                if x["opportunity_id"] == DRIVE)["locked"] == HELD_HI

    skipped = _agent_actions(c, y, DRIVE)                       # the agent never opts in, and never records an application
    assert skipped and all(a["kind"] == "skipped" and "On hold" in a["reason"] for a in skipped)
    assert not [a for a in c.get("/api/youth/applications", params={"youth_id": y}).json() if a["opportunity_id"] == DRIVE]

    assert c.post(f"/api/drive/{DRIVE}/release", json={"resolution": "checked, fine"}, headers=ORG).status_code == 200
    assert match_of(c, y, DRIVE)["locked"] is None
    again = _agent_actions(c, y, DRIVE)                         # the skip was retryable, so the next cycle picks it up
    assert [a["kind"] for a in again] == ["opted_in"], [a["reason"] for a in again]
    assert c.post("/api/portal/apply", json={"youth_id": "hold-other", "opportunity_id": DRIVE}).status_code == 404  # no profile, unrelated
    upload(c, "hold-b")
    assert c.post("/api/portal/apply", json={"youth_id": "hold-b", "opportunity_id": DRIVE}).status_code == 200


def test_closer_never_suggests_a_held_drive(client):
    c, y = client, "closer-19"
    upload(c, y)
    # hold every drive: nothing the closer could pick is a drive, and no drive is opted in
    for t in tasks():
        c.post(f"/api/drive/{t.id}/report", json={"category": "other"})
    assert c.put("/api/agent/mandate", json=mandate(y, ["volunteer_drive", "internship"])).status_code == 200
    items = c.post("/api/agent/run", json={"youth_id": y, "now": "2026-12-08T22:00:00"}).json()["digest"]["items"]
    assert not [i for i in items if i["kind"] == "opted_in"]


def _internship(deadline):
    return dict(FELLOWSHIP, type="internship", title="Sample: Deadline internship", deadline=deadline, min_age=18,
                keywords=[], pay={"kind": "stipend", "amount_min": 3000, "amount_max": 3000, "period": "month"})


@pytest.mark.parametrize("now, expect", [("2026-12-08T22:00:00", "applied"), ("2026-12-10T00:30:00", "skipped")])
def test_agent_uses_the_simulated_clock_for_deadlines(client, now, expect):
    c, y = client, f"clock-{expect}"
    upload(c, y)
    oid = c.post("/api/portal/opportunities", json=_internship("2026-12-09"), headers=ORG).json()["id"]
    assert c.put("/api/agent/mandate", json=mandate(y, ["internship"], expires_at="2027-01-05T00:00:00")).status_code == 200
    acts = _agent_actions(c, y, oid, now)
    assert [a["kind"] for a in acts] == [expect], acts
    if expect == "skipped":
        assert "closed" in acts[0]["reason"] and "2026-12-09" in acts[0]["reason"]
        assert not [a for a in c.get("/api/youth/applications", params={"youth_id": y}).json() if a["opportunity_id"] == oid]


def test_apply_flow_inside_a_cycle_uses_the_cycle_date(client):
    c, y = client, "clock-direct"
    upload(c, y)
    oid = c.post("/api/portal/opportunities", json=_internship("2026-12-09"), headers=ORG).json()["id"]
    assert config.effective_today() == config.demo_today()
    with config.simulated_today(date(2026, 12, 10)):
        with pytest.raises(HTTPException) as e:
            applications.apply_opportunity(y, oid)
    assert e.value.status_code == 422 and "closed" in e.value.detail
    assert applications.apply_opportunity(y, oid).status == "applied"      # outside the block the demo date applies again


def test_agent_run_without_now_defaults_to_the_demo_clock(client):
    c, y = client, "clock-default"
    upload(c, y)
    oid = c.post("/api/portal/opportunities", json=_internship("2026-12-09"), headers=ORG).json()["id"]
    c.put("/api/agent/mandate", json=mandate(y, ["internship"]))
    r = c.post("/api/agent/run", json={"youth_id": y})
    assert r.status_code == 200 and [a["kind"] for a in r.json()["actions"] if a["opportunity_id"] == oid] == ["applied"]


def test_portal_reset_clears_applications_and_passports(client):
    c, y = client, "reset-19"
    upload(c, y)
    assert c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": DRIVE}).status_code == 200
    applications._PASSPORTS["SP-x"] = {"stub": True}
    assert applications._APPS
    assert c.post("/api/portal/reset", headers=ORG).status_code == 200
    assert not applications._APPS and not applications._PASSPORTS
    assert profiles.get_profile(y) is None and agent.STORE.actions == {}


def test_free_text_resume_skills_map_to_taxonomy_ids_for_drives(client):
    c, y = client, "skills-19"
    text = "\n".join(["Priya Sharma (synthetic sample)", "Kanpur", "", "SKILLS", "Hindi, first aid, Excel", ""])
    prof = upload(c, y, filename="cv.txt", content_base64=base64.b64encode(text.encode()).decode(), interests=[])
    assert "first aid" in prof["skills"] and "first_aid" in prof["skills"]
    drive = next(t.id for t in tasks() if any("first_aid" in r.required_skills for r in t.roles) and t.slot in ("sat_morning", "sun_morning"))
    r = c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": drive})
    assert r.status_code == 200, r.text
    app = r.json()
    assert "ms excel" in prof["skills"]                        # Excel folds to a lexicon term; the taxonomy has no spreadsheet id
    assert app["profile"]["skills"] == ["first_aid", "hindi_fluent"]
    assert all(s in __import__("app.taxonomy", fromlist=["SKILLS"]).SKILLS for s in app["profile"]["skills"])   # taxonomy ids only
    assert app["match"]["parts"]["skills"] > 0 and app["percent"] > 0
