"""Agent engine: mandate, permissions, caps, closer, digest, withdraw/undo, passport, research, API. No network."""
from datetime import datetime, timedelta

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.portal import agent as A
from app.portal import agent_api, passport, research
from app.portal.models import Pay
from portal_agent_fakes import (NOW, STIPEND, F, World, mandate, opp, opportunities, profile_a, profile_b, profile_c,
                                record_with)


@pytest.fixture
def st():
    return A.AgentStore()


def world_a(opps=None, **kw):
    return World([profile_a()], opps if opps is not None else opportunities(), **kw)


def run(w, st, m=None, now=NOW, youth="yA"):
    A.set_mandate(m or mandate(youth), st)
    return A.run_cycle(w.deps(), youth, now, "en", st)


def by_opp(acts):
    return {a.opportunity_id: a for a in acts}


# --- mandate validation + filters ---------------------------------------------------------------------------------

def test_mandate_validation():
    assert A.validate_mandate(mandate()) == []
    assert any("30 days" in p for p in A.validate_mandate(mandate(expires_at=NOW + timedelta(days=45))))
    assert A.validate_mandate(mandate(consent_text="  "))
    with pytest.raises(ValueError):
        A.set_mandate(mandate(expires_at=NOW + timedelta(days=45)), A.AgentStore())


def test_expired_inactive_or_missing_mandate_does_nothing(st):
    w = world_a()
    assert A.run_cycle(w.deps(), "yA", NOW, "en", st) == []
    assert run(w, st, mandate(active=False)) == []
    assert run(w, st, mandate(expires_at=NOW - timedelta(minutes=1), starts_at=NOW - timedelta(days=5))) == []
    assert w.submitted == []


def test_filter_types_keywords_districts_pay_exclude_minmatch(st):
    w = world_a()
    acts = by_opp(run(w, st, mandate(types=["internship", "job"], keywords=["html", "python"], districts=["Kanpur Nagar"],
                                      min_pay=5000, exclude_org_ids=["o6"], min_match=60)))
    assert "w1" not in acts and "d1" not in acts                       # type filter is silent
    assert "organisation excluded" in acts["j3"].reason and acts["j3"].kind == "skipped"
    assert "keyword" in acts["i3"].reason and "keyword" in acts["j1"].reason       # neither mentions html/python
    assert acts["i1"].kind == "applied"                                 # html keyword, stipend 6000 >= 5000, match 95
    st2 = A.AgentStore()
    w2 = world_a()
    acts2 = by_opp(run(w2, st2, mandate(types=["internship"], min_pay=7000)))
    assert all(a.kind == "skipped" and "below minimum" in a.reason for a in acts2.values())   # stipends 6000 < 7000
    st3, w3 = A.AgentStore(), world_a()
    acts3 = by_opp(run(w3, st3, mandate(types=["internship"], min_match=99)))
    assert all("below your minimum" in a.reason for a in acts3.values())


def test_district_and_remote(st):
    far = opp("r1", "internship", "Remote Python Intern", "o1", ["python"], keywords=["python"], pay=STIPEND, district="Lucknow", mode="remote")
    far2 = opp("r2", "internship", "Lucknow Python Intern", "o2", ["python"], keywords=["python"], pay=STIPEND, district="Lucknow")
    w = world_a([far, far2])
    acts = by_opp(run(w, st, mandate(types=["internship"], districts=["Kanpur Nagar"], remote_ok=True)))
    assert acts["r1"].kind == "applied" and acts["r2"].kind == "skipped" and "outside mandate districts" in acts["r2"].reason
    st2, w2 = A.AgentStore(), world_a([far])
    assert by_opp(run(w2, st2, mandate(types=["internship"], districts=["Kanpur Nagar"], remote_ok=False)))["r1"].kind == "skipped"


def test_free_and_fee_pass_min_pay_only_for_workshop_program_or_zero(st):
    w = world_a()
    acts = by_opp(run(w, st, mandate(types=["workshop", "program", "volunteer_drive"], min_pay=5000, min_match=0)))
    assert acts["w1"].kind == "enrolled" and acts["p1"].kind == "enrolled"
    assert acts["d1"].kind == "skipped"                                  # a drive has no stipend/salary to compare
    st2, w2 = A.AgentStore(), world_a()
    assert by_opp(run(w2, st2, mandate(types=["volunteer_drive"], min_pay=0, min_match=0)))["d1"].kind == "opted_in"


# --- permissions --------------------------------------------------------------------------------------------------

def test_permission_table_adult(st):
    w = world_a(opportunities() + [opp("w3", "workshop", "Paid Excel Course", "o13", ["excel"], pay=Pay(kind="fee", amount_min=500, amount_max=500, period="total")),
                                    opp("p2", "program", "Paid Python Programme", "o14", ["python"], pay=Pay(kind="fee", amount_min=2000, amount_max=2000, period="total"))])
    acts = by_opp(run(w, st, mandate(max_per_day=10, min_match=0)))
    assert acts["d1"].kind == "opted_in" and acts["w1"].kind == "enrolled" and acts["p1"].kind == "enrolled"
    assert acts["w3"].kind == "queued_for_approval" and acts["p2"].kind == "queued_for_approval"
    assert acts["f1"].kind == "queued_for_approval" and acts["f1"].tailored_resume_id          # fellowship drafted, never auto
    assert acts["i1"].kind == "applied" and acts["j3"].kind == "applied"
    assert {s[1] for s in w.submitted}.isdisjoint({"f1", "w3", "p2"})                        # queued ones never submitted


def test_permission_constant_can_be_changed(st, monkeypatch):
    monkeypatch.setitem(A.PERMISSIONS, "internship", ("queued_for_approval", "queued_for_approval"))
    w = world_a()
    assert by_opp(run(w, st, mandate(types=["internship"])))["i1"].kind == "queued_for_approval"


def test_minor_path_queue_only_with_consent_else_skip(st):
    opps = [opp("m1", "internship", "Teaching Intern", "o1", ["teaching"], keywords=["teaching"], pay=STIPEND),
            opp("m2", "volunteer_drive", "Library Drive", "o2", ["teaching"], slot="sat_morning"),
            opp("m3", "job", "Night Shift Welder", "o3", ["teaching"], hazardous=True),
            opp("m4", "workshop", "Free Canva Workshop", "o4", ["canva"], pay=Pay(kind="free"))]
    w = World([profile_c(True)], opps)
    acts = by_opp(run(w, st, mandate("yC", types=["internship", "volunteer_drive", "job", "workshop"]), youth="yC"))
    assert {a.kind for a in acts.values()} == {"queued_for_approval"}
    assert "m3" not in acts                                   # hazardous: never shown or queued
    assert w.submitted == []                                  # never auto-submit
    st2 = A.AgentStore()
    w2 = World([profile_c(None)], opps)
    acts2 = by_opp(run(w2, st2, mandate("yC", types=["internship", "volunteer_drive", "job", "workshop"]), youth="yC"))
    assert {a.kind for a in acts2.values()} == {"skipped"} and all(a.reason == "guardian consent needed" for a in acts2.values())
    assert w2.submitted == []


def test_caps_per_day_and_per_org(st):
    opps = [opp(f"c{i}", "internship", f"Python Intern {i}", f"org{i}", ["python"], keywords=["python"], pay=STIPEND) for i in range(5)]
    w = world_a(opps)
    acts = run(w, st, mandate(max_per_day=2))
    assert sum(a.kind == "applied" for a in acts) == 2
    assert sum("daily cap" in a.reason for a in acts) == 3
    acts2 = A.run_cycle(w.deps(), "yA", NOW + timedelta(days=1), "en", st)          # next day: capped ones are retried
    assert sum(a.kind == "applied" for a in acts2) == 2
    opps_o = [opp("s1", "job", "Python Job A", "same", ["python"], keywords=["python"], pay=Pay(kind="salary", amount_min=15000, amount_max=15000)),
              opp("s2", "job", "Python Job B", "same", ["python"], keywords=["python"], pay=Pay(kind="salary", amount_min=15000, amount_max=15000))]
    st2, w2 = A.AgentStore(), world_a(opps_o)
    acts3 = by_opp(run(w2, st2, mandate(per_org_days=7)))
    assert sorted(a.kind for a in acts3.values()) == ["applied", "skipped"]
    assert any("same organisation" in a.reason or "this organisation" in a.reason for a in acts3.values() if a.kind == "skipped")


def test_truth_gate_blocks_submission(st):
    p = profile_a()
    p.facts[2] = F("F3", "skill", "Python scripting for data cleaning", ["python"])
    bad = opp("g1", "job", "Python Data Cleaner", "o6", ["python"], keywords=["python"], pay=Pay(kind="salary", amount_min=15000, amount_max=15000))
    w = World([p], [bad])
    import app.portal.agent as agent_mod
    orig = agent_mod.tailor

    def poisoned(profile, o, rf, **kw):
        tr = orig(profile, o, rf, **kw)
        from app.portal import tailor as T
        from app.portal.models import TailoredLine
        tr.lines = T.truth_gate(tr.lines + [TailoredLine(text="Expert in Kubernetes", fact_ids=["F3"])], profile.facts + rf)
        tr.gate = T.gate_of(tr.lines)
        return tr
    agent_mod.tailor = poisoned
    try:
        acts = run(w, st)
    finally:
        agent_mod.tailor = orig
    assert acts[0].kind == "held_by_truth_gate" and "kubernetes" in acts[0].reason.lower() and w.submitted == []
    assert st.tailored[acts[0].tailored_resume_id].gate == "held"


# --- skill-gap closer ---------------------------------------------------------------------------------------------

def test_closer_hours_gap_enrols_drive_then_applies_next_cycle(st):
    target = opp("t1", "internship", "Community Data Intern", "o20", ["excel"], keywords=["excel"], pay=STIPEND, min_verified_hours=10)
    drive = opp("d9", "volunteer_drive", "Ward Survey Drive", "o21", ["teamwork"], slot="sat_morning")
    w = world_a([target, drive], grants={"d9": ("Ward Survey Drive", "Surveyor", 12.0, ["field survey"])})
    c1 = by_opp(run(w, st, mandate(types=["internship", "volunteer_drive"])))
    assert c1["t1"].kind == "skipped" and c1["t1"].reason.startswith("locked")
    assert c1["d9"].kind == "opted_in" and c1["d9"].reason == "enrolled to unlock Community Data Intern"
    assert w.records["yA"].hours == 12
    c2 = by_opp(A.run_cycle(w.deps(), "yA", NOW + timedelta(days=1), "en", st))
    assert c2["t1"].kind == "applied" and c2["t1"].tailored_resume_id
    assert st.tailored[c2["t1"].tailored_resume_id].gate == "pass"
    assert "Seva Passport" in " ".join(l.text for l in st.tailored[c2["t1"].tailored_resume_id].lines)


def test_closer_skill_gap_picks_workshop_and_minor_is_queued(st):
    target = opp("t2", "internship", "SQL Reporting Intern", "o20", ["tableau"], keywords=["tableau"], pay=STIPEND)
    ws = opp("w9", "workshop", "Tableau Dashboards Workshop", "o22", ["excel"], nice=["tableau"], pay=Pay(kind="free"))
    w = world_a([target, ws], grants={"w9": ("Tableau Dashboards Workshop", None, 6.0, ["tableau"])}, skill_lock_types={"internship"})
    c1 = by_opp(run(w, st, mandate(types=["internship", "workshop"], keywords=["reporting"])))
    assert c1["w9"].kind == "enrolled" and c1["w9"].reason == "enrolled to unlock SQL Reporting Intern"
    st2 = A.AgentStore()
    pc = profile_c(True)
    target_c = opp("t3", "internship", "Tableau Intern", "o20", ["tableau"], keywords=["tableau"], pay=STIPEND)
    ws_c = opp("w8", "workshop", "Tableau Workshop", "o22", ["canva"], nice=["tableau"], pay=Pay(kind="free"))
    wc = World([pc], [target_c, ws_c], skill_lock_types={"internship"})
    cc = by_opp(run(wc, st2, mandate("yC", types=["internship", "workshop"]), youth="yC"))
    assert cc["w8"].kind == "queued_for_approval" and wc.submitted == []


def test_locked_for_other_reason_has_no_closer(st):
    t = opp("t4", "internship", "Locked Intern", "o20", ["excel"], pay=STIPEND)
    t.deadline = None
    w = world_a([t, opp("d8", "volunteer_drive", "Some Drive", "o21", slot="sat_morning")])
    w.match = lambda profile, opps, record, lang, today: [__import__("app.portal.models", fromlist=["OppMatch"]).OppMatch(
        opportunity_id=o.id, type=o.type, title=o.title, org_name="x", percent=80, parts=[], reasons=[],
        locked="deadline passed" if o.id == "t4" else None) for o in opps]
    acts = by_opp(run(w, st, mandate(types=["internship", "volunteer_drive"])))
    assert acts["t4"].kind == "skipped" and "enrolled to unlock" not in acts["t4"].reason + acts["d8"].reason


# --- digest / withdraw / undo --------------------------------------------------------------------------------------

def test_digest_withdraw_idempotent_and_undo(st):
    w = world_a()
    acts = run(w, st, mandate(max_per_day=4, min_match=0))
    d = A.digest(w.deps(), "yA", now=NOW, store=st)
    assert d["counts"]["applied"] == sum(a.kind == "applied" for a in acts)
    assert d["caps"]["used_today"] == 4 and d["caps"]["remaining_today"] == 0
    assert d["mandate"]["expires_soon"] is False and d["mandate"]["days_left"] == 14
    first = d["items"][0]
    assert first["title"] and first["org"].startswith("Org ") and first["reason"]
    assert any(i["tailored_resume_id"] for i in d["items"])
    soon = A.digest(w.deps(), "yA", now=NOW + timedelta(days=12), store=st)
    assert soon["mandate"]["expires_soon"] is True
    applied = next(a for a in acts if a.application_id)
    A.withdraw(w.deps(), applied.id, st)
    A.withdraw(w.deps(), applied.id, st)
    assert w.withdrawn == [applied.application_id] and applied.withdrawn
    n_live = sum(1 for a in acts if a.application_id and not a.withdrawn)
    undone = A.undo_last_cycle(w.deps(), "yA", st)
    assert all(a.withdrawn for a in acts if a.kind in A.AUTO_KINDS)
    assert len(w.withdrawn) == 1 + n_live and len(undone) >= n_live
    assert A.undo_last_cycle(w.deps(), "yA", st) == []
    with pytest.raises(KeyError):
        A.withdraw(w.deps(), "nope", st)


def test_withdrawn_opportunity_is_not_reapplied(st):
    w = world_a([opportunities()[0]])
    a = run(w, st, mandate(types=["internship"]))[0]
    A.withdraw(w.deps(), a.id, st)
    assert A.run_cycle(w.deps(), "yA", NOW + timedelta(days=1), "en", st) == [] and len(w.submitted) == 1


def test_second_cycle_only_considers_new_postings(st):
    w = world_a()
    run(w, st, mandate())
    n = len(w.submitted)
    assert A.run_cycle(w.deps(), "yA", NOW + timedelta(days=1), "en", st) == [] and len(w.submitted) == n
    w.opps.append(opp("n1", "internship", "New Python Intern", "o30", ["python"], keywords=["python"], pay=STIPEND, posted_at=NOW + timedelta(hours=30)))
    acts = A.run_cycle(w.deps(), "yA", NOW + timedelta(days=2), "en", st)
    assert [a.opportunity_id for a in acts] == ["n1"] and acts[0].kind == "applied"


# --- passport ------------------------------------------------------------------------------------------------------

def test_passport_sign_verify_tamper(monkeypatch):
    rec = record_with("yA", ("Yamuna Cleanup Drive", "Crew lead", 8, ["teamwork"]), ("Reading Circle", None, 2.5, ["teaching"]))
    p = passport.issue(rec, "Youth 3F2A")
    assert p["claims"]["hours"] == 10.5 and p["claims"]["label"] == "Youth 3F2A" and "name" not in str(p).lower()
    assert passport.verify(p)["valid"]
    import copy
    t = copy.deepcopy(p)
    t["claims"]["entries"][0]["hours"] = 80
    assert not passport.verify(t)["valid"]
    t2 = copy.deepcopy(p)
    t2["claims"]["hours"] = 99
    assert not passport.verify(t2)["valid"]
    assert not passport.verify({"junk": 1})["valid"]
    monkeypatch.setenv("SEWA_PASSPORT_KEY", "another-key")
    assert not passport.verify(p)["valid"]
    assert passport.passport_id_for(rec, "Youth 3F2A") == p["passport_id"]


# --- research ------------------------------------------------------------------------------------------------------

def test_research_offline_shape_and_no_personal_data():
    r = research.research_targets(["Web Developer", "Data Analyst"], ["html", "excel"], "Kanpur Nagar")
    assert r["provider"] == "offline" and r["sources"] and r["summary"]
    assert {g["skill"] for g in r["skill_gaps"]} >= {"css", "sql"} and "html" not in {g["skill"] for g in r["skill_gaps"]}
    assert all(g["sources"] and g["why"] for g in r["skill_gaps"])
    assert all("curated, verify" in s["title"] for s in r["sources"])
    q = research.sanitise(["web developer, call 9876543210 a@b.com"], ["html"], "Kanpur")
    assert "9876543210" not in str(q) and "a@b.com" not in str(q)
    assert research.research_targets(["astronaut"], [], "")["roles"][0]["typical_skills"] == []


def test_research_notes_cover_12_roles_with_sources():
    import json
    d = json.loads(research.NOTES_PATH.read_text(encoding="utf-8"))["roles"]
    assert len(d) >= 12 and all(len(r["sources"]) >= 2 and r["typical_skills"] for r in d)


def test_research_cache_roundtrip_and_live_skipped_without_env(tmp_path, monkeypatch):
    monkeypatch.setattr(research, "CACHE_DIR", tmp_path)
    monkeypatch.delenv("SEWA_RESEARCH", raising=False)
    assert research.default_mode() == "offline"
    q = research.sanitise(["web developer"], ["html"], "Kanpur")
    research._cache_path(q).write_text('{"summary":"cached","skill_gaps":[],"roles":[],"sources":[]}', encoding="utf-8")
    assert research.research_targets(["web developer"], ["html"], "Kanpur", mode="cache")["provider"] == "cache"
    assert research.research_targets(["web developer"], ["html"], "Kanpur", mode="offline")["provider"] == "offline"
    monkeypatch.setattr(research, "_live", lambda q: (_ for _ in ()).throw(RuntimeError("no network in tests")))
    assert research.research_targets(["web developer"], ["html"], "Kanpur", mode="live")["provider"] == "cache"


@pytest.mark.skipif(not (__import__("os").environ.get("SEWA_RESEARCH") == "live" and __import__("os").environ.get("OPENAI_API_KEY")),
                    reason="live research needs SEWA_RESEARCH=live and OPENAI_API_KEY")
def test_research_live():
    assert research.research_targets(["web developer"], ["html"], "Kanpur", mode="live")["provider"] in ("live", "cache", "offline")


# --- API -----------------------------------------------------------------------------------------------------------

@pytest.fixture
def restore_agent_deps():
    """test_api_roundtrip sets and clears the module-level deps; put back whatever was there so later tests still work."""
    previous = agent_api._deps
    yield
    agent_api.set_deps(previous)


def test_api_roundtrip(restore_agent_deps):
    w = world_a()
    agent_api.set_deps(w.deps())
    A.reset_store()
    app = FastAPI()
    app.include_router(agent_api.router)
    c = TestClient(app)
    m = mandate(types=["internship"]).model_dump(mode="json")
    assert c.put("/api/agent/mandate", json=m).status_code == 200
    assert c.get("/api/agent/mandate", params={"youth_id": "yA"}).json()["types"] == ["internship"]
    bad = dict(m, expires_at=(NOW + timedelta(days=60)).isoformat())
    assert c.put("/api/agent/mandate", json=bad).status_code == 422
    r = c.post("/api/agent/run", json={"youth_id": "yA", "now": NOW.isoformat()}).json()
    assert r["actions"] and r["digest"]["counts"]
    applied = next(a for a in r["actions"] if a["kind"] == "applied")
    assert c.get(f"/api/agent/tailored/{applied['tailored_resume_id']}").json()["gate"] == "pass"
    assert c.get("/api/agent/digest", params={"youth_id": "yA", "now": NOW.isoformat()}).json()["items"]
    assert c.post(f"/api/agent/actions/{applied['id']}/withdraw").json()["withdrawn"] is True
    assert c.post("/api/agent/actions/zzz/withdraw").status_code == 404
    assert c.post("/api/agent/undo", json={"youth_id": "yA"}).status_code == 200
    ps = c.post("/api/agent/passport/issue", json={"youth_id": "yA"}).json()
    assert c.post("/api/agent/passport/verify", json=ps).json()["valid"] is True
    assert c.post("/api/agent/research", json={"youth_id": "yA", "mode": "offline"}).json()["provider"] == "offline"
    agent_api.set_deps(None)
    assert c.post("/api/agent/run", json={"youth_id": "yA"}).status_code == 503
    A.reset_store()


def test_one_clock_run_digest_mandate_status_and_approve_read_the_same_simulated_time(restore_agent_deps):
    """Stage bug: the run used the simulated time but the digest and GET /mandate used the wall clock, so after a
    simulated night they could say 'nothing applied today' or 'not started'. T is years from any wall clock, so a
    wall-clock read cannot agree by luck."""
    T = datetime(2030, 1, 15, 0, 30)
    w = world_a()
    agent_api.set_deps(w.deps())
    A.reset_store()
    app = FastAPI()
    app.include_router(agent_api.router)
    c = TestClient(app)
    m = mandate(starts_at=T - timedelta(hours=2), consented_at=T - timedelta(hours=2), expires_at=T + timedelta(days=14),
                max_per_day=4, min_match=0)
    assert c.put("/api/agent/mandate", json=m.model_dump(mode="json")).status_code == 200
    assert c.get("/api/agent/mandate", params={"youth_id": "yA"}).json()["inactive_reason"] == "mandate has not started"  # demo clock, before T
    r = c.post("/api/agent/run", json={"youth_id": "yA", "now": T.isoformat()}).json()
    auto = [a for a in r["actions"] if a["kind"] in A.AUTO_KINDS]
    assert auto
    d = c.get("/api/agent/digest", params={"youth_id": "yA"}).json()                     # no time given: reads T
    assert d == r["digest"]
    assert d["caps"]["used_today"] == len(auto) and d["mandate"]["inactive_reason"] is None and d["mandate"]["days_left"] == 14
    assert c.get("/api/agent/mandate", params={"youth_id": "yA"}).json()["inactive_reason"] is None
    # a later simulated night past expiry: the run does nothing, and the reads agree it has expired
    T2 = T + timedelta(days=15)
    assert c.post("/api/agent/run", json={"youth_id": "yA", "now": T2.isoformat()}).json()["actions"] == []
    assert c.get("/api/agent/mandate", params={"youth_id": "yA"}).json()["inactive_reason"] == "mandate expired"
    d2 = c.get("/api/agent/digest", params={"youth_id": "yA"}).json()
    assert d2["mandate"]["inactive_reason"] == "mandate expired" and d2["caps"]["used_today"] == 0
    # an explicit time still wins
    assert c.get("/api/agent/digest", params={"youth_id": "yA", "now": T.isoformat()}).json()["caps"]["used_today"] == len(auto)
    A.reset_store()


def test_approve_without_a_time_is_stamped_with_the_agent_clock(st):
    T = datetime(2030, 1, 15, 0, 30)
    opps = [opp("m1", "internship", "Teaching Intern", "o1", ["teaching"], keywords=["teaching"], pay=STIPEND)]
    w = World([profile_c(True)], opps)
    m = mandate("yC", types=["internship"], starts_at=T - timedelta(hours=2), consented_at=T - timedelta(hours=2),
                expires_at=T + timedelta(days=14))
    q = by_opp(run(w, st, m, now=T, youth="yC"))["m1"]
    assert q.kind == "queued_for_approval"
    new = A.approve(w.deps(), q.id, "yC", store=st)
    assert new.at == T and A.agent_now("yC", store=st) == T
    assert A.agent_now("nobody", store=st) == A.demo_now()                                # no run yet: the demo clock


def test_passport_survives_javascript_reserialisation():
    """A JS client turns 8.0 into 8 (JSON.parse + JSON.stringify); the passport must still verify, and tampering must not."""
    import json
    rec = record_with("yA", ("Yamuna Cleanup Drive", "Crew lead", 4, ["teamwork"]), ("Reading Circle", None, 4, ["teaching"]))
    p = passport.issue(rec, "Youth 3F2A")
    assert '8.0' in json.dumps(p["claims"]) or p["claims"]["hours"] == 8
    js = json.loads(json.dumps(p).replace(".0,", ",").replace(".0}", "}"))   # what JSON.stringify would emit for whole numbers
    assert passport.verify(js)["valid"]
    js["claims"]["hours"] = 9
    assert not passport.verify(js)["valid"]


def test_passport_with_zero_confirmed_hours_still_issues_and_verifies():
    """R3-7: the demo beat must keep working out of order - issuing is never blocked; the UI labels the empty credential."""
    from app.portal.models import VerifiedRecord
    p = passport.issue(VerifiedRecord(youth_id="y-empty"), "Youth 0000")
    assert p["claims"]["hours"] == 0 and p["claims"]["entries"] == []
    assert passport.verify(p)["valid"] is True
