"""Full backend journey through the real wiring: resume -> drives -> verified record -> unlock -> agent -> passport.

youth_id is a demo identity and X-Demo-Role a demo switch, not authentication. All data is synthetic.
"""
from __future__ import annotations

import base64
import copy
from pathlib import Path

import pytest
from app.portal import match as match_mod
from fastapi.testclient import TestClient

from app import applications, main
from app.portal import agent_api, state, wiring

DATA = Path(__file__).resolve().parents[1] / "app" / "portal" / "data"
ORG = {"X-Demo-Role": "organiser"}
HOST = {"X-Demo-Role": "host"}
NOW = "2026-12-08T22:00:00"
FELLOWSHIP = dict(type="fellowship", title="Sample: Community fellowship", summary="civic work", org_name="Gomti Civic Trust (sample)",
                  district="Lucknow", min_age=18, seats=5, deadline="2026-12-30", start_date="2027-01-10", duration_weeks=20,
                  keywords=["civic"], pay={"kind": "stipend", "amount_min": 5000, "amount_max": 5000, "period": "month"})


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    monkeypatch.delenv("SEWA_LEDGER_PATH", raising=False)
    main.S.cards, main.S.ledger = None, None
    agent_api.set_deps(wiring.build_deps())      # test_portal_agent leaves the module deps unset
    state.reset_all()
    applications.reset()
    yield TestClient(main.app)
    state.reset_all()
    applications.reset()
    main.S.cards, main.S.ledger = None, None


def upload(c, youth, age=19, **kw):
    body = dict(youth_id=youth, filename="cv.txt", content_base64=base64.b64encode((DATA / "sample_resume_class12.txt").read_bytes()).decode(),
                age=age, district="Kanpur Dehat", education="class12", interests=["health", "education"],
                slots=["sat_morning", "sun_morning", "sat_afternoon"])
    body.update(kw)
    r = c.post("/api/portal/profile/resume", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def mandate(youth, types, **kw):
    m = {"youth_id": youth, "types": types, "keywords": [], "districts": [], "remote_ok": True, "min_pay": 0, "exclude_org_ids": [],
         "max_per_day": 5, "per_org_days": 7, "min_match": 0, "starts_at": "2026-12-08T00:00:00", "expires_at": "2027-01-05T00:00:00",
         "active": True, "consent_text": "I agree to this mandate.", "consented_at": "2026-12-08T00:00:00"}
    m.update(kw)
    return m


def match_of(c, youth, opp_id):
    return next(m for m in c.post("/api/portal/match", json={"youth_id": youth}).json() if m["opportunity_id"] == opp_id)


def run_drive(c, youth, task_id, **confirm):
    """apply -> organiser views (seen) -> in_crew -> youth confirms -> host attended -> host_confirm (any opportunity type)."""
    a = c.post("/api/portal/apply", json={"youth_id": youth, "opportunity_id": task_id})
    assert a.status_code == 200, a.text
    aid = a.json()["id"]
    rows = c.get(f"/api/opportunity/{task_id}/applicants", headers=ORG).json()["applicants"]
    assert [r["status"] for r in rows if r["id"] == aid] == ["seen"]
    assert c.post(f"/api/applications/{aid}/decide", json={"decision": "in_crew"}, headers=ORG).json()["status"] == "in_crew"
    assert c.post(f"/api/youth/applications/{aid}/confirm", json={"youth_id": youth}).json()["status"] == "confirmed"
    assert c.post(f"/api/applications/{aid}/attended", json={}, headers=HOST).json()["status"] == "attended"
    done = c.post(f"/api/applications/{aid}/host_confirm", json=confirm, headers=HOST)
    assert done.status_code == 200 and done.json()["status"] == "host_confirmed", done.text
    return aid


def test_full_journey(client):
    c, y = client, "journey-19"
    assert c.post("/api/demo/reset").json()["ok"]                                   # 1
    prof = upload(c, y)                                                              # 2
    assert prof["age"] == 19 and prof["facts"]
    m = match_of(c, y, "opp-intern-data")                                            # 3
    assert m["locked"] == "Needs 8 verified hours, you have 0" and m["percent"] == 0

    run_drive(c, y, "task-01")                                                       # 4: two drives, default 4 h each
    run_drive(c, y, "task-08")
    rec = c.get("/api/portal/record", params={"youth_id": y}).json()                 # 5
    assert rec["hours"] >= 8 and {e["opportunity_id"] for e in rec["entries"]} == {"task-01", "task-08"}
    unlocked = match_of(c, y, "opp-intern-data")
    assert unlocked["locked"] is None and unlocked["percent"] > 0

    assert c.post("/api/portal/opportunities", json=FELLOWSHIP, headers=ORG).status_code == 200
    fid = "opp-posted-001"
    r = c.put("/api/agent/mandate", json=mandate(y, ["internship", "workshop", "fellowship"]))   # 6
    assert r.status_code == 200, r.text
    run = c.post("/api/agent/run", json={"youth_id": y, "now": NOW})
    assert run.status_code == 200, run.text
    items = run.json()["digest"]["items"]
    kinds = {i["kind"] for i in items}                                               # 7
    assert {"applied", "enrolled", "queued_for_approval", "skipped"} <= kinds and all(i["reason"] for i in items)
    by_opp = {i["opportunity_id"]: i for i in items}
    assert by_opp["opp-intern-data"]["kind"] == "applied" and by_opp[fid]["kind"] == "queued_for_approval"
    # the agent enrols in the best-ranked open workshop; the others clash on dates and are skipped by the overlap guard
    ws = {k: v for k, v in by_opp.items() if k.startswith("opp-ws-") and "locked" not in v["reason"]}
    assert sum(v["kind"] == "enrolled" for v in ws.values()) == 1
    assert all("overlap" in v["reason"] for v in ws.values() if v["kind"] == "skipped")
    mine = c.get("/api/youth/applications", params={"youth_id": y}).json()
    intern = next(a for a in mine if a["opportunity_id"] == "opp-intern-data")
    assert intern["type"] == "internship" and intern["tailored_id"] and intern["passport_id"].startswith("SP-")
    assert intern["submitted_by"] == "agent" and intern["status_label"] == "Applied"
    assert {a["type"] for a in mine} >= {"volunteer_drive", "internship", "workshop"}
    assert c.get(f"/api/agent/tailored/{intern['tailored_id']}").json()["gate"] == "pass"

    v = c.get("/api/opportunity/opp-intern-data/applicants", headers=ORG)            # 8
    assert v.status_code == 200
    row = v.json()["applicants"][0]
    assert row["status"] == "seen" and v.json()["weights"] == {k: w for k, w in match_mod.WEIGHTS.items()}
    assert set(row["parts"]) == {"skills", "schedule", "location", "interests", "verified"} and row["reasons"]
    assert row["passport"]["valid"] is True and row["passport"]["passport_id"] == intern["passport_id"] and row["passport"]["hours"] >= 8
    assert "name" not in row and row["label"].startswith("Youth ")
    assert c.get("/api/opportunity/opp-intern-data/applicants", headers={"X-Demo-Role": "volunteer"}).status_code == 403
    assert c.get("/api/opportunity/nope/applicants", headers=ORG).status_code == 404

    survey = by_opp["opp-intern-survey"]                                             # 9
    w = c.post(f"/api/agent/actions/{survey['action_id']}/withdraw")
    assert w.status_code == 200 and w.json()["withdrawn"] is True
    after = {a["id"]: a for a in c.get("/api/youth/applications", params={"youth_id": y}).json()}
    assert after[survey["application_id"]]["status"] == "withdrawn"
    assert c.post(f"/api/agent/actions/{survey['action_id']}/withdraw").status_code == 200   # idempotent

    q = by_opp[fid]                                                                  # 10
    ap = c.post(f"/api/agent/actions/{q['action_id']}/approve", json={"youth_id": y})
    assert ap.status_code == 200, ap.text
    new = ap.json()["action"]
    assert new["kind"] == "applied" and new["approves"] == q["action_id"] and new["application_id"]
    again = c.post(f"/api/agent/actions/{q['action_id']}/approve", json={"youth_id": y}).json()["action"]
    assert again["id"] == new["id"]
    fel = next(a for a in c.get("/api/youth/applications", params={"youth_id": y}).json() if a["opportunity_id"] == fid)
    assert fel["type"] == "fellowship" and fel["tailored_id"] and fel["passport_id"] and fel["status"] == "applied"
    dg = c.get("/api/agent/digest", params={"youth_id": y, "now": NOW}).json()
    assert any(i["kind"] == "applied" and i["opportunity_id"] == fid and i["approves"] for i in dg["items"])
    assert any(i["action_id"] == q["action_id"] and i["approved"] for i in dg["items"])
    assert dg["caps"]["used_today"] == sum(1 for i in dg["items"] if i["kind"] in ("applied", "enrolled", "opted_in") and not i["approves"])

    p = c.post("/api/agent/passport/issue", json={"youth_id": y}).json()             # 11
    assert c.post("/api/agent/passport/verify", json=p).json()["valid"] is True
    bad = copy.deepcopy(p)
    bad["claims"]["hours"] = 99
    bad["claims"]["entries"][0]["hours"] = 99
    assert c.post("/api/agent/passport/verify", json=bad).json()["valid"] is False

    # demo reset clears the agent store, applications and passports
    assert c.post("/api/demo/reset").json()["ok"]
    from app.portal import agent
    assert agent.STORE.actions == {} and agent.STORE.mandates == {} and not applications._APPS and not applications._PASSPORTS


def test_minor_journey(client):
    c, y = client, "minor-17"
    upload(c, y, age=17)                                                             # no guardian consent
    assert c.put("/api/agent/mandate", json=mandate(y, ["workshop", "internship"])).status_code == 200
    first = c.post("/api/agent/run", json={"youth_id": y, "now": NOW}).json()
    assert first["digest"]["items"] and {i["kind"] for i in first["digest"]["items"]} == {"skipped"}
    assert all("guardian consent" in i["reason"] or "locked" in i["reason"] or "below" in i["reason"] for i in first["digest"]["items"])
    assert not [a for a in c.get("/api/youth/applications", params={"youth_id": y}).json()]

    c.post("/api/demo/reset")
    upload(c, y, age=17, guardian_consent=True)
    c.put("/api/agent/mandate", json=mandate(y, ["workshop"]))
    items = c.post("/api/agent/run", json={"youth_id": y, "now": NOW}).json()["digest"]["items"]
    kinds = {i["kind"] for i in items}
    assert "queued_for_approval" in kinds and not kinds & {"applied", "enrolled", "opted_in"}
    assert not c.get("/api/youth/applications", params={"youth_id": y}).json()      # nothing submitted by the agent
    queued = [i for i in items if i["kind"] == "queued_for_approval"]
    assert c.post(f"/api/agent/actions/{queued[0]['action_id']}/approve", json={"youth_id": "someone-else"}).status_code == 403
    ok = c.post(f"/api/agent/actions/{queued[0]['action_id']}/approve", json={"youth_id": y})
    assert ok.status_code == 200 and ok.json()["action"]["kind"] == "enrolled"
    assert [a["opportunity_id"] for a in c.get("/api/youth/applications", params={"youth_id": y}).json()] == [queued[0]["opportunity_id"]]
    # consent withdrawn: the next approval is refused
    assert c.put("/api/portal/profile", json={"youth_id": y, "guardian_consent": False}).status_code == 200
    assert len(queued) > 1
    assert c.post(f"/api/agent/actions/{queued[1]['action_id']}/approve", json={"youth_id": y}).status_code == 403
    assert not [a for a in c.get("/api/youth/applications", params={"youth_id": y}).json() if a["opportunity_id"] == queued[1]["opportunity_id"]]


def test_apply_guards_for_other_types(client):
    c, y = client, "guards-19"
    upload(c, y)
    ok = c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": "opp-ws-digital"})
    assert ok.status_code == 200 and ok.json()["opp_match"]["percent"] == ok.json()["percent"] and ok.json()["match"] is None
    assert c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": "opp-ws-digital"}).status_code == 409        # duplicate
    full = c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": "opp-ws-python"})
    assert full.status_code == 409 and full.json()["detail"]["code"] == "seats_full"
    locked = c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": "opp-intern-data"})
    assert locked.status_code == 422 and "8 verified hours" in locked.json()["detail"]
    clash = c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": "opp-ws-health"})                          # dates overlap
    assert clash.status_code == 409 and clash.json()["detail"]["code"] == "slot_conflict"
    assert clash.json()["detail"]["conflicting_opportunity_id"] == "opp-ws-digital"
    assert c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": "nope"}).status_code == 404
    assert c.post("/api/portal/apply", json={"youth_id": "no-profile-1", "opportunity_id": "opp-ws-digital"}).status_code == 404
    # MAX_ACTIVE is drives only: three drives are capped, other types are not counted
    org = c.get("/api/opportunity/opp-ws-digital/applicants", headers=ORG).json()["applicants"][0]
    assert c.post(f"/api/applications/{org['id']}/decide", json={"decision": "not_needed"}, headers=ORG).status_code == 422
    d = c.post(f"/api/applications/{org['id']}/decide", json={"decision": "standby"}, headers=ORG).json()
    assert d["status_label"] == "Waitlisted"
    assert c.post(f"/api/youth/applications/{org['id']}/withdraw", json={"youth_id": y}).json()["status"] == "withdrawn"
    assert c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": "opp-ws-health"}).status_code == 200    # clash gone


def test_host_confirm_hours_defaults_and_overrides(client):
    c, y = client, "hours-19"
    upload(c, y)
    run_drive(c, y, "task-01", hours=8, role="Lead", skills=["first_aid"])
    rec = c.get("/api/portal/record", params={"youth_id": y}).json()
    assert rec["hours"] == 8 and rec["entries"][0]["role"] == "Lead" and rec["entries"][0]["skills"] == ["first_aid"]
    # workshop defaults to 3 hours; an internship adds none unless hours are given
    run_drive(c, y, "opp-ws-resume")
    assert c.get("/api/portal/record", params={"youth_id": y}).json()["hours"] == 11
    run_drive(c, y, "opp-intern-pm")
    rec = c.get("/api/portal/record", params={"youth_id": y}).json()
    assert rec["hours"] == 11 and {e["opportunity_id"] for e in rec["entries"]} == {"task-01", "opp-ws-resume"}
    assert next(a for a in c.get("/api/youth/applications", params={"youth_id": y}).json() if a["opportunity_id"] == "opp-intern-pm")["passport_id"]
    run_drive(c, y, "opp-job-support", hours=2)                      # an explicit hours value is always honoured
    assert c.get("/api/portal/record", params={"youth_id": y}).json()["hours"] == 13


def test_approve_refusals(client):
    c, y = client, "approve-19"
    upload(c, y)
    c.post("/api/portal/opportunities", json=FELLOWSHIP, headers=ORG)
    c.put("/api/agent/mandate", json=mandate(y, ["fellowship", "internship"]))
    items = c.post("/api/agent/run", json={"youth_id": y, "now": NOW}).json()["digest"]["items"]
    applied = next(i for i in items if i["kind"] == "applied" or i["kind"] == "skipped")
    assert c.post(f"/api/agent/actions/{applied['action_id']}/approve", json={"youth_id": y}).status_code == 409   # not queued
    assert c.post("/api/agent/actions/A99999/approve", json={"youth_id": y}).status_code == 404
    q = next(i for i in items if i["kind"] == "queued_for_approval")
    # truth gate: a resume that did not pass cannot be approved
    from app.portal import agent
    agent.STORE.tailored[q["tailored_resume_id"]].gate = "held"
    assert c.post(f"/api/agent/actions/{q['action_id']}/approve", json={"youth_id": y}).status_code == 422
    agent.STORE.tailored[q["tailored_resume_id"]].gate = "pass"
    ok = c.post(f"/api/agent/actions/{q['action_id']}/approve", json={"youth_id": y})
    assert ok.status_code == 200
    # withdrawing the queued action after approval withdraws the resulting application too
    assert c.post(f"/api/agent/actions/{q['action_id']}/withdraw").status_code == 200
    app = next(a for a in c.get("/api/youth/applications", params={"youth_id": y}).json() if a["id"] == ok.json()["action"]["application_id"])
    assert app["status"] == "withdrawn"
