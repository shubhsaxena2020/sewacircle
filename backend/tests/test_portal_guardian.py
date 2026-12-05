"""Guardian view (feature 11): deterministic EN/HI summary for under-18 profiles, grant/revoke of consent, 18+ not applicable.

Synthetic data only. youth_id is a demo identity, not authentication.
"""
from __future__ import annotations

import json
import re
from datetime import date, datetime

import pytest
from fastapi.testclient import TestClient

from app import applications, main
from app.portal import agent as agent_mod, agent_api, guardian, state, wiring
from app.portal.agent import STORE
from app.portal.models import AgentAction, Opportunity, Pay, Profile
from test_portal_journey import NOW, mandate, upload

PHONE_OR_EMAIL = re.compile(r"(?<!\d)[6-9]\d{9}(?!\d)|@[\w.-]+\.\w+")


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


def _queued_minor(c, y="g-minor", consent=True, types=("workshop", "volunteer_drive", "job")):
    upload(c, y, age=17, guardian_consent=consent)
    c.put("/api/agent/mandate", json=mandate(y, list(types)))
    items = c.post("/api/agent/run", json={"youth_id": y, "now": NOW}).json()["digest"]["items"]
    return items


def _text(obj) -> str:
    return json.dumps(obj, ensure_ascii=False)


# ---------------------------------------------------------------- endpoint, with consent

def test_minor_with_consent_lists_queued_opportunities_in_en_and_hi(client):
    c, y = client, "g-minor"
    items = _queued_minor(c, y)
    queued = {i["opportunity_id"] for i in items if i["kind"] == "queued_for_approval"}
    assert queued
    r = c.get(f"/api/portal/guardian/{y}")
    assert r.status_code == 200, r.text
    g = r.json()
    assert g["consent"]["state"] == "granted" and g["consent"]["granted"] is True
    assert {o["opportunity_id"] for o in g["opportunities"]} == queued
    for o in g["opportunities"]:
        assert o["status"] == "queued"
        for key in ("where", "when", "hours", "what_you_do", "in_person_text", "status_text"):
            assert o[key]["en"] and o[key]["hi"], key
        assert o["money"]["en"] and o["money"]["hi"]
        assert o["scam_check"]["en"] and o["scam_check"]["hi"]
        assert o["run_by"] and o["in_person"] in ("yes", "partly", "no")
    # Hindi really is Devanagari, English really is not
    hi = _text([o["what_you_do"]["hi"] for o in g["opportunities"]] + g["mandate"]["hi"])
    assert re.search(r"[ऀ-ॿ]", hi)
    assert not re.search(r"[ऀ-ॿ]", _text(g["mandate"]["en"]))
    assert len(g["mandate"]["en"]) == len(g["mandate"]["hi"]) == 6


def test_money_line_is_always_present_and_honest(client):
    c, y = client, "g-minor"
    _queued_minor(c, y)
    g = c.get(f"/api/portal/guardian/{y}").json()
    assert g["opportunities"]
    for o in g["opportunities"]:
        opp = c.get(f"/api/portal/opportunities/{o['opportunity_id']}").json()
        pay = opp["pay"]
        if pay is None or pay["kind"] == "free":
            assert "no fee" in o["money"]["en"].lower() and o["money"]["code"] in ("free", "none_listed")
        elif pay["kind"] == "fee":
            assert "costs money" in o["money"]["en"].lower()
        assert o["scam_check"]["en"].startswith("Scam check")


def test_mandate_text_covers_every_rule(client):
    c, y = client, "g-minor"
    _queued_minor(c, y)
    en = " ".join(c.get(f"/api/portal/guardian/{y}").json()["mandate"]["en"]).lower()
    for phrase in ("only suggests", "never applies", "one tap", "consent", "hazardous", "withdrawn", "taken back"):
        assert phrase in en, phrase


def test_no_contact_details_or_other_youths_in_output(client):
    c = client
    _queued_minor(c, "g-minor")
    _queued_minor(c, "g-other")
    body = _text(c.get("/api/portal/guardian/g-minor").json())
    assert not PHONE_OR_EMAIL.search(body)
    assert "g-other" not in body


# ---------------------------------------------------------------- without consent, grant, revoke

def test_minor_without_consent_shows_waiting_status_and_grant_flow(client):
    c, y = client, "g-nocons"
    _queued_minor(c, y, consent=False, types=("workshop",))
    g = c.get(f"/api/portal/guardian/{y}").json()
    assert g["consent"]["state"] == "not_given" and g["consent"]["granted"] is False
    assert g["opportunities"] and {o["status"] for o in g["opportunities"]} == {"waiting_consent"}
    assert "not been given" in g["consent"]["text"]["en"]
    gr = c.post(f"/api/portal/guardian/{y}/consent/grant")
    assert gr.status_code == 200
    assert gr.json()["consent"]["state"] == "granted"
    datetime.fromisoformat(gr.json()["consent"]["at"])             # timestamp recorded and parseable
    assert c.get("/api/portal/profile", params={"youth_id": y}).json()["guardian_consent"] is True


def test_revoke_makes_approve_refuse_again_and_leaves_record_untouched(client):
    c, y = client, "g-revoke"
    items = _queued_minor(c, y, types=("workshop",))
    queued = [i for i in items if i["kind"] == "queued_for_approval"]
    assert queued
    record_before = c.get("/api/portal/record", params={"youth_id": y}).json()
    rv = c.post(f"/api/portal/guardian/{y}/consent/revoke")
    assert rv.status_code == 200
    g = rv.json()
    assert g["consent"]["state"] == "revoked" and g["consent"]["at"]
    assert {o["status"] for o in g["opportunities"]} == {"waiting_consent"}
    refused = c.post(f"/api/agent/actions/{queued[0]['action_id']}/approve", json={"youth_id": y})
    assert refused.status_code == 403 and "guardian consent" in refused.json()["detail"]
    assert not c.get("/api/youth/applications", params={"youth_id": y}).json()
    assert c.get("/api/portal/record", params={"youth_id": y}).json() == record_before
    # grant again: the same approve now goes through, and the view shows it as sent
    assert c.post(f"/api/portal/guardian/{y}/consent/grant").json()["consent"]["state"] == "granted"
    assert c.post(f"/api/agent/actions/{queued[0]['action_id']}/approve", json={"youth_id": y}).status_code == 200
    statuses = {o["opportunity_id"]: o["status"] for o in c.get(f"/api/portal/guardian/{y}").json()["opportunities"]}
    assert statuses[queued[0]["opportunity_id"]] == "sent"
    # revoke after a send: the sent line stays "sent", others wait
    g2 = c.post(f"/api/portal/guardian/{y}/consent/revoke").json()
    assert {o["status"] for o in g2["opportunities"]} <= {"sent", "waiting_consent"} and any(o["status"] == "sent" for o in g2["opportunities"])


def test_withdrawn_actions_are_not_listed(client):
    c, y = client, "g-withdrawn"
    items = _queued_minor(c, y, types=("workshop",))
    q = next(i for i in items if i["kind"] == "queued_for_approval")
    before = len(c.get(f"/api/portal/guardian/{y}").json()["opportunities"])
    assert c.post(f"/api/agent/actions/{q['action_id']}/withdraw").status_code == 200
    after = c.get(f"/api/portal/guardian/{y}").json()["opportunities"]
    assert len(after) == before - 1 and q["opportunity_id"] not in {o["opportunity_id"] for o in after}


# ---------------------------------------------------------------- 18+ and unknown

def test_adult_is_not_applicable_404_on_every_route(client):
    c = client
    upload(c, "g-adult", age=18)
    for method, path in (("get", "/api/portal/guardian/g-adult"), ("post", "/api/portal/guardian/g-adult/consent/grant"),
                         ("post", "/api/portal/guardian/g-adult/consent/revoke")):
        r = getattr(c, method)(path)
        assert r.status_code == 404 and "not applicable" in r.json()["detail"], path
    assert c.get("/api/portal/profile", params={"youth_id": "g-adult"}).json()["guardian_consent"] is None   # grant on 18+ changed nothing


def test_unknown_youth_is_404_without_leaking(client):
    r = client.get("/api/portal/guardian/nobody")
    assert r.status_code == 404 and "no profile" in r.json()["detail"]


# ---------------------------------------------------------------- pure builder

def _opp(id_, **kw) -> Opportunity:
    base = dict(id=id_, type="workshop", org_id="o1", title="Sample workshop", summary="Call 9876543210 or mail a@b.com", district="Kanpur Nagar",
                mode="onsite", pay=Pay(kind="free"), start_date=date(2026, 12, 20), slot="sat_morning", duration_weeks=2,
                skills_required=["excel"], posted_at=datetime(2026, 12, 1))
    base.update(kw)
    return Opportunity(**base)


def _action(i, opp_id, kind="queued_for_approval", reason="x", **kw) -> AgentAction:
    return AgentAction(id=f"a{i}", youth_id="y", at=datetime(2026, 12, 8), opportunity_id=opp_id, kind=kind, reason=reason, **kw)


def _build(opps, actions, consent=True, age=16, log=()):
    p = Profile(youth_id="y", label="Youth AAAA", age=age, guardian_consent=consent)
    by_id = {o.id: o for o in opps}
    return guardian.build_summary(p, actions, by_id.get, lambda oid: "Org " + oid, list(log))


def test_builder_hazardous_is_excluded_even_if_an_action_exists():
    g = _build([_opp("ok"), _opp("haz", hazardous=True)], [_action(1, "ok"), _action(2, "haz")])
    assert [o["opportunity_id"] for o in g["opportunities"]] == ["ok"]


def test_builder_fee_stipend_and_none_money_lines():
    opps = [_opp("fee", pay=Pay(kind="fee", amount_min=500, amount_max=500, period="total")),
            _opp("stip", type="internship", pay=Pay(kind="stipend", amount_min=3000, amount_max=4000, period="month")),
            _opp("none", pay=None), _opp("free")]
    g = _build(opps, [_action(i, o.id) for i, o in enumerate(opps)])
    m = {o["opportunity_id"]: o["money"] for o in g["opportunities"]}
    assert "Costs money: Rs 500 in total" in m["fee"]["en"] and "पैसे लगते हैं" in m["fee"]["hi"]
    assert m["stip"]["en"] == "No fee. It pays Rs 3,000 to Rs 4,000 a month." and "प्रति माह" in m["stip"]["hi"]
    assert m["none"]["en"] == "No fee is listed."
    assert m["free"]["en"].startswith("No fee.") and m["free"]["code"] == "free"


def test_builder_never_copies_free_text_summary_or_contacts():
    g = _build([_opp("a")], [_action(1, "a")])
    body = _text(g)
    assert "9876543210" not in body and "a@b.com" not in body and not PHONE_OR_EMAIL.search(body)


def test_builder_fields_when_where_hours_in_person():
    g = _build([_opp("a", mode="hybrid"), _opp("b", mode="remote", district=None, start_date=None, slot=None, duration_weeks=None)],
               [_action(1, "a"), _action(2, "b")])
    a, b = g["opportunities"]
    assert a["where"]["en"] == "District: Kanpur Nagar" and "Saturday morning" in a["when"]["en"] and "2026-12-20" in a["when"]["en"]
    assert a["hours"]["en"] == "Lasts 2 weeks" and a["in_person"] == "partly"
    assert "शनिवार सुबह" in a["when"]["hi"] and "ज़िला: Kanpur Nagar" == a["where"]["hi"]
    assert b["where"]["en"] == "District: not stated" and b["hours"]["en"].startswith("Hours: not stated") and b["in_person"] == "no"
    assert b["when"]["en"] == "Dates: not stated"


def test_builder_scam_flag_is_shown(monkeypatch):
    from app.portal import scamshield
    monkeypatch.setattr(scamshield, "verdict", lambda opp: {"flagged": True, "score": 90, "signals": [], "check": scamshield.RULES_ONLY, "ai": None})
    g = _build([_opp("a")], [_action(1, "a")])
    assert g["opportunities"][0]["scam_check"]["flagged"] is True and "Do not pay" in g["opportunities"][0]["scam_check"]["en"]


def test_builder_status_and_consent_states():
    sent = _action(1, "a", approved=True)
    skipped = _action(2, "b", kind="skipped", reason="guardian consent needed")
    other_skip = _action(3, "c", kind="skipped", reason="no match score available")
    opps = [_opp("a"), _opp("b"), _opp("c")]
    g = _build(opps, [sent, skipped, other_skip], consent=True)
    assert {o["opportunity_id"]: o["status"] for o in g["opportunities"]} == {"a": "sent", "b": "next_run"}
    g = _build(opps, [sent, skipped], consent=None)
    assert g["consent"]["state"] == "not_given" and {o["status"] for o in g["opportunities"] if o["opportunity_id"] == "b"} == {"waiting_consent"}
    g = _build(opps, [skipped], consent=False, log=[{"action": "revoked", "at": "2026-12-08T10:00:00+00:00"}])
    assert g["consent"]["state"] == "revoked" and g["consent"]["at"] == "2026-12-08T10:00:00+00:00"
    g = _build(opps, [skipped], consent=True, log=[{"action": "revoked", "at": "2026-12-08T10:00:00+00:00"}])
    assert g["consent"]["at"] is None                                       # stale log line is not shown for a state it did not set


def test_builder_refuses_adults():
    with pytest.raises(guardian.NotApplicable):
        _build([_opp("a")], [], age=18)


def test_builder_empty_has_message():
    g = _build([], [])
    assert g["opportunities"] == [] and g["empty_text"]["en"] and g["empty_text"]["hi"]


# ---------------------------------------------------------------- review fixes

def test_builder_withdrawn_submission_is_not_shown_as_sent():
    sent = _action(1, "a", approved=True)
    done = _action(2, "a", kind="enrolled", approves="a1", withdrawn=True)
    g = _build([_opp("a")], [sent, done])
    assert [o["status"] for o in g["opportunities"]] == ["withdrawn"]
    assert "Withdrawn" in g["opportunities"][0]["status_text"]["en"] and g["opportunities"][0]["status_text"]["hi"]


def test_builder_held_ids_are_skipped():
    g = _build_held([_opp("a"), _opp("h")], [_action(1, "a"), _action(2, "h")], {"h"})
    assert [o["opportunity_id"] for o in g["opportunities"]] == ["a"]


def _build_held(opps, actions, held):
    p = Profile(youth_id="y", label="Youth AAAA", age=16, guardian_consent=True)
    by_id = {o.id: o for o in opps}
    return guardian.build_summary(p, actions, by_id.get, lambda oid: "Org " + oid, [], held)


def test_real_scam_hold_after_queueing_hides_the_posting_from_the_guardian(client):
    from app.portal import scamshield
    c, y = client, "g-held"
    items = _queued_minor(c, y, types=("workshop",))
    queued = [i for i in items if i["kind"] == "queued_for_approval"]
    victim = queued[0]["opportunity_id"]
    before = {o["opportunity_id"] for o in c.get(f"/api/portal/guardian/{y}").json()["opportunities"]}
    assert victim in before
    scamshield.record_ai(victim, {"status": "checked", "holds": True, "quote": "pay first", "reason": "asks for a fee"})
    assert victim in scamshield.held_ids()
    after = c.get(f"/api/portal/guardian/{y}").json()
    assert victim not in {o["opportunity_id"] for o in after["opportunities"]}
    assert len(after["opportunities"]) == len(before) - 1


def test_builder_masks_contact_details_in_title_org_district_and_skills():
    o = _opp("a", title="Data entry, WhatsApp 9876543210 or mail hr@scam.example.com", district="Kanpur 98765 43210",
             skills_required=["call 9876543210", "visit www.quick-earn.in"])
    p = Profile(youth_id="y", label="Youth AAAA", age=16, guardian_consent=True)
    g = guardian.build_summary(p, [_action(1, "a")], {"a": o}.get, lambda oid: "Quick Earn https://wa.me/919876543210 or +91 98765 43210", [])
    body = _text(g)
    for leak in ("9876543210", "98765 43210", "hr@scam", "scam.example.com", "wa.me", "quick-earn.in"):
        assert leak not in body, leak
    assert "[contact removed]" in g["opportunities"][0]["title"] and "[contact removed]" in g["opportunities"][0]["run_by"]


def test_builder_flagged_posting_never_shows_reassuring_money_line(monkeypatch):
    from app.portal import scamshield
    monkeypatch.setattr(scamshield, "verdict", lambda opp: {"flagged": True, "score": 90, "signals": [], "check": scamshield.RULES_ONLY, "ai": None})
    g = _build([_opp("a", pay=Pay(kind="free"))], [_action(1, "a")])
    m = g["opportunities"][0]["money"]
    assert m["code"] == "distrust" and "Do not pay" in m["en"] and "No fee" not in m["en"] and m["hi"]


def test_stipend_and_salary_money_lines_through_the_endpoint(client):
    c, y = client, "g-pay"
    upload(c, y, age=17, guardian_consent=True)
    for title, typ, pay in (("Sample: paid helper intern", "internship", {"kind": "stipend", "amount_min": 3000, "amount_max": 4000, "period": "month"}),
                            ("Sample: shop assistant", "job", {"kind": "salary", "amount_min": 8000, "amount_max": 8000, "period": "month"})):
        r = c.post("/api/portal/opportunities", headers={"X-Demo-Role": "organiser"},
                   json={"type": typ, "title": title, "summary": "helping at a shop", "org_name": "Gomti Shop (sample)", "district": "Kanpur Dehat",
                         "min_age": 14, "mode": "onsite", "pay": pay, "deadline": "2026-12-30", "start_date": "2027-01-10", "keywords": ["helper"]})
        assert r.status_code == 200 and not r.json()["held"], r.text
    c.put("/api/agent/mandate", json=mandate(y, ["internship", "job"]))
    c.post("/api/agent/run", json={"youth_id": y, "now": NOW})
    g = c.get(f"/api/portal/guardian/{y}").json()
    money = {o["title"]: o["money"] for o in g["opportunities"]}
    assert money["Sample: paid helper intern"]["en"] == "No fee. It pays Rs 3,000 to Rs 4,000 a month."
    assert money["Sample: shop assistant"]["en"] == "No fee. It pays Rs 8,000 a month."
    assert "प्रति माह" in money["Sample: shop assistant"]["hi"]


def test_revoke_when_consent_was_never_given_is_a_no_op(client):
    c, y = client, "g-noop"
    _queued_minor(c, y, consent=False, types=("workshop",))
    g = c.post(f"/api/portal/guardian/{y}/consent/revoke").json()
    assert g["consent"]["state"] == "not_given" and g["consent"]["at"] is None and "taken back" not in g["consent"]["text"]["en"]
    c.post(f"/api/portal/guardian/{y}/consent/grant")
    c.post(f"/api/portal/guardian/{y}/consent/grant")                              # idempotent
    assert len(guardian._LOG[y]) == 1
    assert c.post(f"/api/portal/guardian/{y}/consent/revoke").json()["consent"]["state"] == "revoked"


# ---------------------------------------------------------------- bug 6: re-upload keeps a grant

def _raw_reupload(c, y, **kw):
    """A raw API upload that leaves guardian_consent out of the body (upload() always sends it when given)."""
    return upload(c, y, age=17, **kw)


def test_reupload_without_the_field_keeps_a_grant(client):
    c, y = client, "g-reup"
    upload(c, y, age=17, guardian_consent=True)
    assert _raw_reupload(c, y)["guardian_consent"] is True
    g = c.get(f"/api/portal/guardian/{y}").json()
    assert g["consent"]["state"] == "granted"
    assert len(guardian._LOG.get(y, [])) == 0                                      # nothing flipped, nothing logged


def test_reupload_with_explicit_false_revokes_and_logs(client):
    c, y = client, "g-reup-false"
    upload(c, y, age=17, guardian_consent=True)
    assert upload(c, y, age=17, guardian_consent=False)["guardian_consent"] is False
    g = c.get(f"/api/portal/guardian/{y}").json()
    assert g["consent"]["state"] == "revoked"                                      # log and profile agree
    assert upload(c, y, age=17, guardian_consent=True)["guardian_consent"] is True
    assert c.get(f"/api/portal/guardian/{y}").json()["consent"]["state"] == "granted"


def test_first_upload_without_the_field_has_no_consent_and_reupload_keeps_that(client):
    c, y = client, "g-reup-new"
    assert _raw_reupload(c, y)["guardian_consent"] is None
    assert _raw_reupload(c, y)["guardian_consent"] is None


# ---------------------------------------------------------------- bug 9: closed postings are not pending

NOW_DT = datetime(2026, 12, 8, 22, 0)


def _build_at(opps, actions, now=NOW_DT, consent=True):
    p = Profile(youth_id="y", label="Youth AAAA", age=16, guardian_consent=consent)
    by_id = {o.id: o for o in opps}
    return guardian.build_summary(p, actions, by_id.get, lambda oid: "Org " + oid, [], now=now)


def _status(g):
    return {o["opportunity_id"]: o["status"] for o in g["opportunities"]}


def test_past_deadline_and_full_postings_are_closed_not_pending():
    opps = [_opp("open", deadline=date(2026, 12, 8), seats=5, seats_taken=4), _opp("late", deadline=date(2026, 12, 7)),
            _opp("full", seats=3, seats_taken=3), _opp("late-skip", deadline=date(2026, 12, 1))]
    acts = [_action(1, "open"), _action(2, "late"), _action(3, "full"), _action(4, "late-skip", "skipped", reason="guardian consent needed")]
    g = _build_at(opps, acts)
    assert _status(g) == {"open": "queued", "late": "closed_deadline", "full": "closed_full", "late-skip": "closed_deadline"}
    late = next(o for o in g["opportunities"] if o["opportunity_id"] == "late")
    assert late["status_text"]["en"] == "Closed: the deadline has passed" and "अंतिम तारीख" in late["status_text"]["hi"]
    full = next(o for o in g["opportunities"] if o["opportunity_id"] == "full")
    assert full["status_text"]["en"] == "Closed: no seats left" and "सीट" in full["status_text"]["hi"]


def test_closed_applies_without_consent_too():
    g = _build_at([_opp("late", deadline=date(2026, 12, 1))], [_action(1, "late")], consent=False)
    assert _status(g) == {"late": "closed_deadline"}


def test_sent_and_withdrawn_lines_stay_as_they_were_when_closed():
    opps = [_opp("s", deadline=date(2026, 12, 1), seats=1, seats_taken=1), _opp("w", deadline=date(2026, 12, 1))]
    acts = [_action(1, "s", approved=True), _action(2, "w", approved=True), _action(3, "w", kind="applied", approves="a2", withdrawn=True)]
    assert _status(_build_at(opps, acts)) == {"s": "sent", "w": "withdrawn"}


def test_closed_uses_the_agent_clock_not_the_wall_clock():
    o = _opp("x", deadline=date(2026, 12, 20))
    assert _status(_build_at([o], [_action(1, "x")], now=datetime(2026, 12, 20, 23, 0))) == {"x": "queued"}      # the deadline day is still open
    assert _status(_build_at([o], [_action(1, "x")], now=datetime(2026, 12, 21, 0, 1))) == {"x": "closed_deadline"}
    # no explicit time: the youth's last simulated run time is used (agent_now), the wall clock never
    agent_mod.STORE.clock["y"] = datetime(2026, 12, 25)
    try:
        p = Profile(youth_id="y", label="Youth AAAA", age=16, guardian_consent=True)
        g = guardian.build_summary(p, [_action(1, "x")], {"x": o}.get, lambda oid: "Org", [])
        assert _status(g) == {"x": "closed_deadline"}
    finally:
        agent_mod.STORE.clock.pop("y", None)
