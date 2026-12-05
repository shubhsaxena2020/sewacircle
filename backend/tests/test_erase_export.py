"""Download my data / delete my data: export completeness, erasure of every youth-keyed store, revoked passports, roles, guardian path, demo reset.

Synthetic data only. youth_id is a demo identity and X-Demo-Role a demo switch, not authentication.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app import applications, capabilities, main
from app.portal import agent as agent_mod, agent_api, guardian, passport as passport_mod, profiles, record as record_mod, state, teams, wiring
from test_portal_journey import FELLOWSHIP, NOW, mandate, upload

VOL = {"X-Demo-Role": "volunteer"}
ORG = {"X-Demo-Role": "organiser"}
YOUTH_ROUTES = [("get", "/api/portal/export?youth_id=e-adult"), ("post", "/api/portal/erase"),
                ("get", "/api/portal/guardian/e-minor/export"), ("post", "/api/portal/guardian/e-minor/erase")]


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


def _full_youth(c, y="e-adult", age=19):
    """A youth with a profile, verified hours, an application with a passport, agent history and an issued passport."""
    upload(c, y, age=age)
    record_mod.add_entry(y, "task-08", "Cleanliness drive", 6.0, "Cleaning volunteer", ["teamwork"])
    oid = c.post("/api/portal/opportunities", json=FELLOWSHIP, headers=ORG).json()["id"]
    app = c.post("/api/portal/apply", json={"youth_id": y, "opportunity_id": oid})
    assert app.status_code == 200, app.text
    c.put("/api/agent/mandate", json=mandate(y, ["workshop", "internship", "job"]))
    c.post("/api/agent/run", json={"youth_id": y, "now": NOW})
    issued = c.post("/api/agent/passport/issue", json={"youth_id": y}).json()
    return app.json(), issued


def _erase(c, y, headers=VOL, confirm="DELETE"):
    return c.post("/api/portal/erase", json={"youth_id": y, "confirm": confirm}, headers=headers)


# ---------------------------------------------------------------- export

def test_export_holds_everything_listed(client):
    c, y = client, "e-adult"
    app, issued = _full_youth(c, y)
    r = c.get("/api/portal/export", params={"youth_id": y}, headers=VOL)
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    d = r.json()
    assert d["youth_id"] == y and d["profile"]["youth_id"] == y and d["profile"]["resume_lines"]
    assert [e["title"] for e in d["verified_record"]["entries"]] == ["Cleanliness drive"] and d["verified_record"]["hours"] == 6.0
    assert app["id"] in [a["id"] for a in d["applications"]] and all(a["youth_id"] == y for a in d["applications"])
    assert d["agent"]["actions"] and d["consent"]["agent_mandate"]["youth_id"] == y
    assert [p["passport_id"] for p in d["passports"]] == [issued["passport_id"]]
    assert d["passports"][0]["claims"]["entries"]
    assert d["evidence_ledger"]["items"] == [] and "volunteer roster" in d["evidence_ledger"]["note"]
    assert d["model_cache"]["items"] == [] and "no youth_id" in d["model_cache"]["note"]


def test_export_includes_the_consent_log_of_a_minor(client):
    c, y = client, "e-minor"
    upload(c, y, age=17, guardian_consent=True)
    c.post(f"/api/portal/guardian/{y}/consent/revoke")
    d = c.get("/api/portal/export", params={"youth_id": y}, headers=VOL).json()
    assert [x["action"] for x in d["consent"]["guardian_log"]] == ["revoked"] and d["consent"]["guardian_consent"] is False


def test_export_is_scoped_to_one_youth(client):
    c = client
    _full_youth(c, "e-adult")
    upload(c, "e-other", age=20)
    d = c.get("/api/portal/export", params={"youth_id": "e-other"}, headers=VOL).json()
    assert d["applications"] == [] and d["passports"] == [] and d["verified_record"]["entries"] == []


def test_export_of_unknown_id_is_404(client):
    assert client.get("/api/portal/export", params={"youth_id": "nobody"}, headers=VOL).status_code == 404


# ---------------------------------------------------------------- erase

def test_erase_removes_every_store(client):
    c, y = client, "e-adult"
    app, issued = _full_youth(c, y)
    other, _ = "e-other", upload(c, "e-other", age=20)
    record_mod.add_entry("e-other", "task-08", "Cleanliness drive", 4.0)
    assert agent_mod.STORE.actions.get(y) and agent_mod.STORE.mandates.get(y)
    n_apps = len(c.get("/api/youth/applications", params={"youth_id": y}).json())
    assert n_apps >= 1
    r = _erase(c, y)
    assert r.status_code == 200, r.text
    got = r.json()
    assert got["erased"] is True and got["removed"]["profile"] == 1 and got["removed"]["applications"] == n_apps
    assert got["removed"]["verified_entries"] == 1 and got["removed"]["agent_actions"] > 0 and got["removed"]["passports_revoked"] >= 1
    assert y not in str(got["removed"]) and "Cleanliness" not in str(got)          # the receipt carries counts and ids, nothing personal
    # every store, directly
    assert profiles.get_profile(y) is None
    assert record_mod.get_record(y).entries == []
    assert not [a for a in applications._APPS.values() if a.youth_id == y]
    st = agent_mod.STORE
    assert y not in st.mandates and y not in st.actions and y not in st.cycles and y not in st.clock and y not in st.last_run
    assert not [t for t in st.tailored.values() if t.youth_id == y]
    assert guardian.log_for(y) == []
    assert passport_mod.lookup(issued["passport_id"]) is None and passport_mod.owned_by(y) == []
    assert all(p.get("claims", {}).get("label") != issued["claims"]["label"] for p in applications._PASSPORTS.values())
    # and through the API
    assert c.get("/api/portal/profile", params={"youth_id": y}).status_code == 404
    assert c.get("/api/youth/applications", params={"youth_id": y}).json() == []
    assert c.get("/api/portal/export", params={"youth_id": y}, headers=VOL).status_code == 404
    # nothing of anyone else went
    assert profiles.get_profile(other) is not None and record_mod.get_record(other).hours == 4.0
    assert _erase(c, y).json()["removed"]["profile"] == 0                            # idempotent


def test_erase_frees_the_seat_and_the_team_draft(client):
    c, y = client, "e-adult"
    app, _ = _full_youth(c, y)
    upload(c, "e-mate", age=21)
    c.post("/api/portal/apply", json={"youth_id": "e-mate", "opportunity_id": app["opportunity_id"]})
    c.post(f"/api/teams/{app['opportunity_id']}/form", json={}, headers=ORG)
    assert teams._STATE
    got = _erase(c, y).json()
    assert got["removed"]["team_drafts_reset"] == 1 and not teams._STATE
    rows = c.get(f"/api/opportunity/{app['opportunity_id']}/applicants", headers=ORG).json()["applicants"]
    assert all(r["id"] != app["id"] for r in rows)


def test_erase_needs_the_typed_confirmation(client):
    c, y = client, "e-adult"
    _full_youth(c, y)
    assert _erase(c, y, confirm="").status_code == 422
    assert _erase(c, y, confirm="delete").status_code == 422
    assert c.post("/api/portal/erase", json={"youth_id": y}, headers=VOL).status_code == 422
    assert profiles.get_profile(y) is not None and applications._APPS


# ---------------------------------------------------------------- revoked passports

def test_issued_passport_verifies_as_revoked_after_erase(client):
    c, y = client, "e-adult"
    _, issued = _full_youth(c, y)
    pid = issued["passport_id"]
    assert c.post("/api/agent/passport/verify", json=issued).json()["valid"] is True
    _erase(c, y)
    v = c.post("/api/agent/passport/verify", json=issued).json()                    # an old link that carried the passport itself
    assert v["valid"] is False and v["revoked"] is True and v["reason"].startswith("revoked")
    gone = c.get(f"/api/passport/{pid}")                                            # the bare-id link a QR carries
    assert gone.status_code == 410 and gone.json()["detail"]["code"] == "revoked"
    assert "label" not in gone.text and "hours" not in gone.text and y not in gone.text
    assert c.get("/api/passport/SP-NOSUCHID").status_code == 404                     # unknown stays "unknown", not "revoked"
    forged = {**issued, "claims": {**issued["claims"], "hours": 99}}
    bad = c.post("/api/agent/passport/verify", json=forged).json()
    assert bad["valid"] is False and not bad.get("revoked")                          # a forged copy is invalid, not revoked


def test_revocation_record_holds_only_id_and_time(client):
    c, y = client, "e-adult"
    _, issued = _full_youth(c, y)
    _erase(c, y)
    assert set(passport_mod._REVOKED) >= {issued["passport_id"]}
    assert all(isinstance(v, str) and v.startswith("20") for v in passport_mod._REVOKED.values())
    assert not passport_mod._ISSUED and not passport_mod._OWNERS and not applications._PASSPORTS


# ---------------------------------------------------------------- roles

@pytest.mark.parametrize("role", ["organiser", "host", "viewer"])
@pytest.mark.parametrize("method,path", YOUTH_ROUTES)
def test_only_the_volunteer_role_may_export_or_erase(client, role, method, path):
    c = client
    _full_youth(c, "e-adult")
    upload(c, "e-minor", age=17, guardian_consent=True)
    body = {"youth_id": "e-adult", "confirm": "DELETE"}
    r = getattr(c, method)(path, headers={"X-Demo-Role": role}, **({"json": body} if method == "post" else {}))
    assert r.status_code == 403 and "demo role" in r.text
    assert profiles.get_profile("e-adult") is not None and profiles.get_profile("e-minor") is not None


def test_capability_matrix_lists_the_two_actions_for_volunteer_only():
    for action in ("export_own_data", "erase_own_data"):
        assert [r for r in capabilities.DEMO_ROLES if capabilities.may(r, action)] == ["volunteer"]


# ---------------------------------------------------------------- under 18, the guardian path

def test_guardian_can_export_and_erase_an_under_18(client):
    c, y = client, "e-minor"
    upload(c, y, age=17, guardian_consent=True)
    c.put("/api/agent/mandate", json=mandate(y, ["workshop", "volunteer_drive"]))
    c.post("/api/agent/run", json={"youth_id": y, "now": NOW})
    d = c.get(f"/api/portal/guardian/{y}/export", headers=VOL)
    assert d.status_code == 200 and d.json()["profile"]["age"] == 17 and d.json()["agent"]["actions"]
    assert c.post(f"/api/portal/guardian/{y}/erase", json={}, headers=VOL).status_code == 422
    r = c.post(f"/api/portal/guardian/{y}/erase", json={"confirm": "DELETE"}, headers=VOL)
    assert r.status_code == 200 and r.json()["removed"]["profile"] == 1 and r.json()["removed"]["agent_actions"] > 0
    assert c.get(f"/api/portal/guardian/{y}").status_code == 404                    # no profile, so no guardian page
    assert guardian.log_for(y) == [] and y not in agent_mod.STORE.actions


def test_guardian_routes_refuse_an_adult(client):
    c = client
    upload(c, "e-grown", age=19)
    for r in (c.get("/api/portal/guardian/e-grown/export", headers=VOL), c.post("/api/portal/guardian/e-grown/erase", json={"confirm": "DELETE"}, headers=VOL)):
        assert r.status_code == 404 and "not applicable" in r.text
    assert profiles.get_profile("e-grown") is not None
    assert c.get("/api/portal/guardian/nobody/export", headers=VOL).status_code == 404


# ---------------------------------------------------------------- demo reset

def test_demo_reset_still_works_after_a_delete_and_clears_revocations(client):
    c, y = client, "e-adult"
    _, issued = _full_youth(c, y)
    _erase(c, y)
    assert c.get(f"/api/passport/{issued['passport_id']}").status_code == 410
    r = c.post("/api/demo/reset", headers=ORG)
    assert r.status_code == 200
    assert not passport_mod._REVOKED
    assert c.get(f"/api/passport/{issued['passport_id']}").status_code == 404        # a clean slate, as after any reset
    again = upload(c, y, age=19)                                                     # the same demo identity can start over
    assert again["youth_id"] == y and c.get("/api/portal/profile", params={"youth_id": y}).status_code == 200
    record_mod.add_entry(y, "task-08", "Cleanliness drive", 6.0)
    fresh = c.post("/api/agent/passport/issue", json={"youth_id": y}).json()
    assert c.post("/api/agent/passport/verify", json=fresh).json()["valid"] is True
