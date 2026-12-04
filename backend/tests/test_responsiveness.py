"""Organiser response score: stats math, live updates, the bounded ranking nudge, expected-reply date math, seed hygiene.

youth_id is a demo identity and X-Demo-Role a demo switch, not authentication. The sample history is invented.
"""
from __future__ import annotations

import base64
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import applications, main
from app.applications import Application, TimelineEvent
from app.portal import agent_api, config, record, responsiveness as resp, seed, state, wiring
from app.portal.match import match_all
from app.portal.models import Profile

DATA = Path(__file__).resolve().parents[1] / "app" / "portal" / "data"
ORG = {"X-Demo-Role": "organiser"}
UTC = timezone.utc
T0 = datetime(2026, 12, 8, 6, 0, tzinfo=UTC)          # 11:30 IST on 8 Dec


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


def _upload(c, youth, age=21):
    r = c.post("/api/portal/profile/resume", json=dict(youth_id=youth, filename="cv.txt", age=age, district="Lucknow", education="graduate",
               content_base64=base64.b64encode((DATA / "sample_resume_class12.txt").read_bytes()).decode(), interests=["health"], slots=["sat_morning"]))
    assert r.status_code == 200, r.text


def _fake_app(opp_id: str, applied: datetime, events: list[tuple[str, float]] = (), status: str = "applied") -> Application:
    """An Application whose timeline is built by hand: (status, hours after applied)."""
    tl = [TimelineEvent(status="applied", at=applied.isoformat(), by_role="youth")]
    tl += [TimelineEvent(status=s, at=(applied + timedelta(hours=h)).isoformat(), by_role="organiser") for s, h in events]
    return Application(id="app-x", youth_id="y", youth_label="Youth 0000", task_id=opp_id, task_title="t", slot="", district="",
                       opportunity_id=opp_id, type="job", status=status, timeline=tl)


# ---- stats math ---------------------------------------------------------------------------------------------------

def test_median_and_share_within_48h():
    s = resp._build("o", [(10.0, 20.0), (30.0, 50.0), (47.9, None), (48.0, 90.0), (100.0, None), (None, None)], [], 0)
    # six counted applications; answered within 48 h: 10, 30, 47.9, 48.0 (the boundary counts) = 4 of 6
    assert s["n"] == 6 and s["within_48h_share"] == round(4 / 6, 3)
    assert s["median_first_hours"] == 47.9 and s["median_decision_hours"] == 50.0 and s["answered_share"] == round(5 / 6, 3)


def test_unanswered_counts_against_the_share():
    s = resp._build("o", [(5.0, 6.0)] * 5 + [(None, None)] * 5, [], 0)
    assert s["within_48h_share"] == 0.5 and s["answered_share"] == 0.5


def test_fewer_than_five_is_new_with_no_numbers():
    s = resp._build("o", [(1.0, 2.0)] * 4, [], 0)
    assert s["tier"] == "new" and s["n"] == 4
    assert s["median_first_hours"] is None and s["within_48h_share"] is None and s["nudge"] == 0
    assert resp._build("o", [(1.0, 2.0)] * 5, [], 0)["tier"] == "green"


@pytest.mark.parametrize("share,tier", [(0.9, "green"), (0.70, "green"), (0.69, "amber"), (0.40, "amber"), (0.39, "red"), (0.0, "red")])
def test_tier_thresholds(share, tier):
    assert resp.tier_of(20, share) == tier


def test_sample_history_is_deterministic_labelled_and_varied(client):
    a, b = resp.all_stats(), resp.all_stats()
    assert a == b
    tiers = {oid: s["tier"] for oid, s in a.items()}
    assert {"green", "amber", "red"} <= set(tiers.values())
    assert tiers["org-kdsc"] == "green" and tiers["org-lihc"] == "red" and tiers["org-odw"] == "red"
    for oid in resp.SAMPLE_PROFILES:
        s = a[oid]
        assert 20 <= s["n"] <= 40 and s["basis"] == "sample history" and s["n_live"] == 0 and s["n_sample"] == s["n"] and s["sample_note"]
    assert a["org-scam-sample"]["tier"] == "new" and a["org-scam-sample"]["n"] == 0


def test_stats_endpoint_labels_sample_data(client):
    r = client.get("/api/portal/response-stats").json()
    assert "Sample history" in r["sample_note"] and r["stats"]["org-lihc"]["basis"] == "sample history"
    assert client.get("/api/portal/orgs/org-kdsc/response").json()["tier"] == "green"
    assert client.get("/api/portal/orgs/nope/response").status_code == 404


# ---- live events update the stats ---------------------------------------------------------------------------------

def test_live_applications_update_the_stats(client):
    _upload(client, "y-live")
    before = resp.org_stats("org-lihc")
    r = client.post("/api/portal/apply", json={"youth_id": "y-live", "opportunity_id": "opp-job-support", "lang": "en"})
    assert r.status_code == 200, r.text
    opp = seed.get_opportunity("opp-job-support")
    mid = resp.org_stats(opp.org_id)
    assert mid["waiting"] == 1 and mid["n_live"] == 0              # pending and young: not counted yet, but waiting
    assert client.get(f"/api/opportunity/{opp.id}/applicants", headers=ORG).status_code == 200       # organiser reads: applied -> seen
    after = resp.org_stats(opp.org_id)
    assert after["n_live"] == 1 and after["basis"] in ("sample history + live", "live") and after["n"] == mid["n"] + 1
    app_id = r.json()["id"]
    assert client.post(f"/api/applications/{app_id}/decide", json={"decision": "in_crew"}, headers=ORG).status_code == 200
    final = resp.org_stats(opp.org_id)
    assert final["waiting"] == 0 and final["n_live"] == 1
    applications.reset()
    assert resp.org_stats(opp.org_id)["n_live"] == 0 and resp.org_stats("org-lihc")["n"] == before["n"]


def test_live_ghosting_counts_only_after_48h_and_withdrawn_never(client):
    ghost = _fake_app("opp-job-support", T0)
    withdrawn = _fake_app("opp-job-support", T0, [("withdrawn", 3)], status="withdrawn")
    answered = _fake_app("opp-job-support", T0, [("seen", 1)], status="seen")
    for i, a in enumerate((ghost, withdrawn, answered)):
        a.id = f"app-t{i}"
        applications._APPS[a.id] = a
    org = seed.get_opportunity("opp-job-support").org_id
    base = len(resp.sample_history(org))
    assert resp.org_stats(org, T0 + timedelta(hours=47))["n"] == base + 1               # only the answered one; the ghost is still pending
    late = resp.org_stats(org, T0 + timedelta(hours=49))
    assert late["n"] == base + 2 and late["n_live"] == 2                                  # the ghost now counts against; withdrawn never


def test_live_decision_hours(client):
    a = _fake_app("opp-job-support", T0, [("seen", 2), ("in_crew", 30)], status="in_crew")
    applications._APPS["app-d"] = a
    org = seed.get_opportunity("opp-job-support").org_id
    live, _ = resp._live_by_org(T0 + timedelta(hours=1))
    assert live[org] == [(2.0, 30.0)]


# ---- the ranking nudge --------------------------------------------------------------------------------------------

def _profile(**kw):
    base = dict(youth_id="y-n", age=22, district="Lucknow", education="graduate", skills=["first_aid", "communication", "typing"],
                interests=["health"], slots=["sat_morning", "sun_morning"])
    base.update(kw)
    return Profile(**base)


def _run(p, **kw):
    from app import trust
    return match_all(p, seed.list_opportunities(), record.get_record(p.youth_id), "en", config.DEMO_TODAY, held=trust.held_map(), **kw)


def test_nudge_rule_is_bounded_and_exact():
    assert resp.NUDGE == {"red": -3, "amber": -1, "green": 0, "new": 0}
    assert min(resp.NUDGE.values()) >= -3 and max(resp.NUDGE.values()) <= 3


def test_nudge_applies_visibly_and_only_to_open_non_drive_rows(client, monkeypatch):
    p = _profile()
    stats = resp.all_stats()
    ms = _run(p)
    saw = set()
    for m in ms:
        opp = seed.get_opportunity(m.opportunity_id)
        tier = stats[opp.org_id]["tier"]
        if m.locked or m.type == "volunteer_drive":
            assert m.response_nudge == 0 and m.response_note is None
            continue
        assert m.response_nudge == resp.NUDGE[tier]
        assert m.percent == max(0, min(100, sum(x.score for x in m.parts) + m.response_nudge))
        if m.response_nudge:
            saw.add(tier)
            assert m.response_note and "−" in m.response_note
    assert saw == {"red", "amber"}


def test_nudge_hindi_note():
    assert resp.nudge_note("red", True) == "आयोजक अक्सर जवाब नहीं देते: −3"
    assert resp.nudge_note("amber") == "Organiser replies slowly: −1" and resp.nudge_note("green") is None


def test_nudge_never_changes_locked_or_open(client, monkeypatch):
    p = _profile(age=17, education="class12")
    with_nudge = {m.opportunity_id: bool(m.locked) for m in _run(p)}
    monkeypatch.setattr(resp, "NUDGE", {"red": 0, "amber": 0, "green": 0, "new": 0})
    without = {m.opportunity_id: bool(m.locked) for m in _run(p)}
    assert with_nudge == without


def test_drive_scores_unchanged_by_the_nudge(client, monkeypatch):
    p = _profile()
    drives = lambda ms: {m.opportunity_id: (m.percent, tuple((x.key, x.score) for x in m.parts), bool(m.locked)) for m in ms if m.type == "volunteer_drive"}
    with_n = drives(_run(p))
    monkeypatch.setattr(resp, "NUDGE", {"red": 0, "amber": 0, "green": 0, "new": 0})
    assert with_n == drives(_run(p)) and with_n


def test_drive_parity_with_original_engine(client):
    from app import youth
    from app.portal.skilllex import canon
    from app.taxonomy import SKILLS
    p = _profile()
    got = {m.opportunity_id: m for m in _run(p) if m.type == "volunteer_drive"}
    tasks = dict(seed.DRIVE_TASKS)
    yp = youth.YouthProfile(age=p.age, lat=seed.district_coords("Lucknow")[0], lon=seed.district_coords("Lucknow")[1], district=p.district,
                            skills=sorted({canon(s) for s in p.skills if canon(s) in SKILLS}),
                            interests=[i for i in p.interests if i in youth.INTERESTS], available_slots=list(p.slots))
    assert got
    for oid, m in got.items():
        res = youth.recommend(yp, [tasks[oid]], "en", top=1)
        assert (bool(res.excluded) == bool(m.locked)) and (res.excluded or res.matches[0].percent == m.percent)


def test_youth_match_endpoint_exposes_the_note_and_organiser_sees_unnudged_percent(client):
    _upload(client, "y-ep")
    ms = client.post("/api/portal/match", json={"youth_id": "y-ep", "lang": "en"}).json()
    red = next(m for m in ms if m["opportunity_id"] == "opp-job-support")
    assert red["response_nudge"] == -3 and red["response_note"].startswith("Organiser often doesn't reply")
    app = client.post("/api/portal/apply", json={"youth_id": "y-ep", "opportunity_id": "opp-job-support", "lang": "en"}).json()
    assert app["percent"] == red["percent"] + 3 and app["opp_match"]["response_nudge"] == 0
    ap = client.get("/api/opportunity/opp-job-support/applicants", headers=ORG).json()
    assert ap["org_response"]["tier"] == "red" and ap["org_response"]["waiting"] in (0, 1) and ap["applicants"][0]["percent"] == app["percent"]


# ---- expected reply by --------------------------------------------------------------------------------------------

OPP_RED = "opp-job-support"     # org-odw: a red organiser with a ~3-5 day median


def test_expected_by_is_applied_day_plus_median_days_rounded_up(client):
    org = seed.get_opportunity(OPP_RED).org_id
    st = resp.org_stats(org, T0)
    import math
    days = max(1, math.ceil(st["median_first_hours"] / 24))
    e = resp.expected_reply(_fake_app(OPP_RED, T0), T0 + timedelta(hours=2))
    assert e["state"] == "expected" and e["days"] == days and e["n"] == st["n"]
    assert e["expected_by"] == (datetime(2026, 12, 8, tzinfo=timezone(timedelta(hours=5, minutes=30))) + timedelta(days=days)).isoformat()


def test_expected_by_uses_the_ist_calendar_day():
    late = datetime(2026, 12, 8, 20, 0, tzinfo=UTC)               # 01:30 IST on 9 Dec
    st = {"tier": "green", "median_first_hours": 20.0, "median_decision_hours": 20.0, "n": 30, "basis": "sample history"}
    e = resp.expected_reply(_fake_app("x", late), late, stats=st)
    assert e["days"] == 1 and e["expected_by"].startswith("2026-12-10T00:00:00+05:30")


def test_seen_uses_the_decision_median_applied_uses_first_response():
    st = {"tier": "amber", "median_first_hours": 30.0, "median_decision_hours": 80.0, "n": 30, "basis": "sample history"}
    assert resp.expected_reply(_fake_app("x", T0), T0, stats=st)["days"] == 2
    assert resp.expected_reply(_fake_app("x", T0, [("seen", 1)], "seen"), T0, stats=st)["days"] == 4


def test_overdue_after_the_expected_day_has_passed():
    st = {"tier": "red", "median_first_hours": 70.0, "median_decision_hours": 100.0, "n": 30, "basis": "sample history"}   # 3 days
    a = _fake_app("x", T0)
    assert resp.expected_reply(a, T0 + timedelta(days=3), stats=st)["state"] == "expected"                # the day itself is not overdue yet
    assert resp.expected_reply(a, T0 + timedelta(days=4), stats=st)["state"] == "overdue"
    e = resp.expected_reply(a, T0 + timedelta(days=4), stats=st)
    assert e["expected_by"].startswith("2026-12-11")


def test_new_organiser_and_closed_states():
    new = {"tier": "new", "median_first_hours": None, "median_decision_hours": None, "n": 2, "basis": "live"}
    assert resp.expected_reply(_fake_app("x", T0), T0, stats=new) == {"state": "none"}
    assert resp.expected_reply(_fake_app("x", T0, [("seen", 1), ("in_crew", 5)], "in_crew"), T0)["state"] == "answered"
    assert resp.expected_reply(_fake_app("x", T0, [("withdrawn", 1)], "withdrawn"), T0)["state"] == "none"


def test_application_json_carries_expected_reply_then_answered(client):
    _upload(client, "y-er")
    app = client.post("/api/portal/apply", json={"youth_id": "y-er", "opportunity_id": OPP_RED, "lang": "en"}).json()
    assert app["expected_reply"]["state"] == "expected" and app["expected_reply"]["expected_by"].endswith("+05:30")
    client.get(f"/api/opportunity/{OPP_RED}/applicants", headers=ORG)
    client.post(f"/api/applications/{app['id']}/decide", json={"decision": "standby"}, headers=ORG)
    mine = client.get("/api/youth/applications", params={"youth_id": "y-er"}).json()
    assert mine[0]["expected_reply"] == {"state": "answered"}


# ---- seed hygiene -------------------------------------------------------------------------------------------------

TEST_WORDS = re.compile(r"\b(e2e|test|dummy|foo|zed)\b", re.I)


def test_response_sample_data_has_no_test_strings_and_is_labelled(client):
    rows = [resp.SAMPLE_NOTE, *resp.NUDGE_NOTE["red"], *resp.NUDGE_NOTE["amber"], *resp.SAMPLE_PROFILES]
    for s in resp.all_stats().values():
        rows += [s["org_id"], s["basis"], s["tier"], s["sample_note"] or ""]
    bad = [r for r in rows if TEST_WORDS.search(r)]
    assert not bad, bad
    assert all(s["basis"] == "sample history" and s["sample_note"] for oid, s in resp.all_stats().items() if oid in resp.SAMPLE_PROFILES)
