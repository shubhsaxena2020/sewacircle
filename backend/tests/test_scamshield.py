"""Scam shield: detector signals, negation, seed false positives, hold/match/apply/agent wiring, release, labelled set."""
import base64
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import main, trust
from app.portal import scamshield, seed, state
from eval.scam import run as scam_eval

DATA = Path(__file__).resolve().parents[1] / "app" / "portal" / "data"
HOST = {"X-Demo-Role": "host"}


def opp(summary="", title="Some opportunity", type_="internship", pay=None, kw=(), edu="none"):
    p = SimpleNamespace(**pay) if pay else None
    return SimpleNamespace(type=type_, title=title, summary=summary, keywords=list(kw), pay=p, duration_weeks=None, education_min=edu)


def codes(**kw):
    return {s["code"] for s in scamshield.scan(opp(**kw))["signals"]}


@pytest.mark.parametrize("text", [
    "Registration fee Rs 499 to confirm", "Pay a refundable deposit of Rs 1000", "Security deposit is required", "Kit charges Rs 300 apply",
    "Pay Rs 500 to confirm your seat", "Processing fee: ₹250", "Training fee Rs 2000", "panjikaran shulk 500 rupaye", "जमा राशि 500 रुपये",
    "Pay today to book your seat",
    # pay-for-the-kit and deposit phrasings (dev cases added after blind set 1; the spent blind set itself is not used here)
    "Selected interns must purchase the starter kit and ID card for Rs 1,800 before joining",
    "You have to buy the uniform and training material, cost Rs 950",
    "A security amount Rs 700 is collected, fully refundable after 3 months",
    "Deposit of Rs 1500 is required at the time of joining",
    "Rs 2000 joining amount which is 100% refundable",
    "Token money Rs 300 to hold your offer",
    # no amount stated, penalty / renewal money (dev cases written after blind set 2; the spent blind set is not used here)
    "Purchase the welcome kit and start earning from home",
    "Pay a nominal amount for login and software activation",
    "You must pay a one-time charge before joining",
    "Your account is blocked. Pay the penalty to keep getting work",
    "Licence renewal fee must be paid to restore your ID",
    "penalty bharo warna ID block ho jayega",
    "काम रिजेक्ट होने पर पेनल्टी देनी होगी",
    "आईडी चालू रखने के लिए पैसे जमा करें",
])
def test_fee_fires(text):
    assert "fee" in codes(summary=text, type_="job")


@pytest.mark.parametrize("text,type_", [
    ("किसी को भी पैसे जमा न करें, भर्ती पूरी तरह निःशुल्क है", "job"),
    ("We never ask you to pay a penalty or any fee", "job"),
    ("Buy your own kit from any local shop", "workshop"),
    ("Pay a nominal fee for the certificate course; receipt given", "program"),
])
def test_new_fee_wording_respects_negation_and_paid_programmes(text, type_):
    assert "fee" not in codes(summary=text, type_=type_)


@pytest.mark.parametrize("text", [
    "Like YouTube videos and earn Rs 50 per task",
    "Rate hotels on maps, send a screenshot, get paid the same day",
    "Subscribe to channels from your phone, Rs 30 per subscribe",
    "वीडियो लाइक करें, स्क्रीनशॉट भेजें, हर टास्क पर पैसे",
])
def test_task_scam_fires_and_holds(text):
    r = scamshield.scan(opp(summary=text, type_="job"))
    assert "task_scam" in {s["code"] for s in r["signals"]} and r["flagged"]


@pytest.mark.parametrize("text", [
    "Social media intern: write posts and review analytics. Stipend Rs 5000",
    "Restaurant review writer, paid per article, apply on the portal",
    "Do not like or share our posts for money: we never pay per task",
])
def test_task_scam_quiet_on_ordinary_work(text):
    assert "task_scam" not in codes(summary=text, type_="internship")


def test_too_good_quiet_on_pay_levels_and_real_selection():
    govt = {"kind": "salary", "amount_min": 35400, "amount_max": 112400, "period": "month"}
    assert "too_good" not in codes(type_="job", pay=govt, summary="Pay level 6. Selection by written exam and document check.")
    assert "too_good" not in codes(type_="job", pay=govt, summary="चयन लिखित परीक्षा और साक्षात्कार द्वारा होगा।")
    senior = {"kind": "salary", "amount_min": 90000, "amount_max": 90000, "period": "month"}
    assert "too_good" not in codes(type_="job", pay=senior, summary="Needs 3+ years of experience. Technical round and HR round.")
    # a claim of no selection, or earn-per-day, still fires
    assert "too_good" in codes(type_="job", pay=senior, summary="Selected without interview, 3 years experience not checked")
    assert "too_good" in codes(type_="job", pay=senior, summary="No interview. Salary from day one.")
    assert "too_good" in codes(type_="job", summary="Coding test first. Earn Rs 3,000 per day")


def test_telegram_channel_join_is_chat_only():
    assert "whatsapp_only" in codes(summary="Join our Telegram channel to get daily work")
    assert "whatsapp_only" in codes(summary="Get work at t.me/example_desk")


def test_fee_from_pay_kind_only_on_internship_job_fellowship():
    fee = {"kind": "fee", "amount_min": 1500, "amount_max": 1500, "period": "total"}
    assert "fee" in codes(type_="internship", pay=fee)
    assert "fee" in codes(type_="job", pay=fee) and "fee" in codes(type_="fellowship", pay=fee)
    assert "fee" not in codes(type_="program", pay=fee)


def test_whatsapp_only_fires():
    assert "whatsapp_only" in codes(summary="Call or WhatsApp 98765 43210 to apply")
    assert "whatsapp_only" in codes(summary="Contact only on WhatsApp")
    assert "whatsapp_only" in codes(summary="Apply via Telegram only")
    assert "whatsapp_only" not in codes(summary="WhatsApp 98765 43210 or email jobs@example.org")
    assert "whatsapp_only" not in codes(summary="Apply on the portal. Helpdesk on WhatsApp 98765 43210")


def test_too_good_fires_and_thresholds():
    assert "too_good" in codes(type_="internship", pay={"kind": "stipend", "amount_min": 60000, "amount_max": 60000, "period": "month"})
    assert "too_good" not in codes(type_="internship", pay={"kind": "stipend", "amount_min": 6000, "amount_max": 6000, "period": "month"})
    assert "too_good" in codes(type_="job", summary="Earn Rs 2,000 per day from home")
    assert "too_good" in codes(type_="internship", summary="Rs 75,000/month stipend")
    assert "too_good" not in codes(type_="job", pay={"kind": "salary", "amount_min": 20000, "amount_max": 20000, "period": "month"})


def test_urgency_fires():
    assert "urgency_pressure" in codes(summary="Offer valid for 24 hours")
    assert "urgency_pressure" in codes(summary="Limited seats, pay today")
    assert "urgency_pressure" not in codes(summary="Register today for the workshop. Limited seats, apply on the portal")


@pytest.mark.parametrize("text", [
    "No registration fee", "Registration is free", "There is no security deposit.", "Free of cost, no kit charges", "Fee: nil",
    "Training is free but bring a laptop", "कोई पंजीकरण शुल्क नहीं", "निःशुल्क पंजीकरण शुल्क", "We never ask for a refundable deposit",
    "Without any processing fee",
    "No need to buy any kit, all material is provided",
    "Take the free ID card from the reception on day one",
])
def test_negation_and_free_do_not_fire(text):
    assert "fee" not in codes(summary=text)


def test_negation_does_not_hide_a_real_fee_in_another_clause():
    assert "fee" in codes(summary="Free certificate. Registration fee Rs 499.")
    assert "fee" in codes(summary="Training is free but kit charges Rs 499 apply")


def test_zero_false_positives_over_the_whole_seed():
    # every seed row except the two labelled synthetic scam samples
    for o in seed.list_opportunities():
        if o.id.startswith("opp-scam-sample"):
            continue
        assert not scamshield.scan(o)["flagged"], (o.id, scamshield.scan(o)["signals"])
    assert len(seed.list_opportunities()) > 30


def test_seeded_scam_samples_are_labelled_synthetic_and_held_at_load():
    rows = [o for o in seed.stored_opportunities() if o.id.startswith("opp-scam-sample")]
    assert len(rows) == 2 and all("SYNTHETIC EXAMPLE" in o.summary and "90000 00000" in o.summary for o in rows)
    assert {o.id for o in rows} <= scamshield.held_ids() and {o.id for o in rows} <= trust.held_ids()


def test_labelled_set_precision_recall():
    r = scam_eval.evaluate()
    assert len(scam_eval.load()) == 30 and r["tp"] + r["fn"] == 15 and r["tn"] + r["fp"] == 15
    assert r["precision"] >= 0.9 and r["recall"] >= 0.9, r


# ---------------------------------------------------------------- API wiring

@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    main.S.cards, main.S.ledger = None, None
    state.reset_all()
    trust.reset()
    yield TestClient(main.app)
    state.reset_all()
    trust.reset()
    main.S.cards, main.S.ledger = None, None


SCAM = {"type": "internship", "title": "Sample: Typing internship, Rs 60,000/month", "org_name": "Fake Trust (sample)", "mode": "remote",
        "summary": "Earn Rs 60,000 per month. Rs 499 registration fee to confirm. WhatsApp 90000 00000 only.",
        "pay": {"kind": "stipend", "amount_min": 60000, "amount_max": 60000, "period": "month"}, "min_age": 16, "seats": 5}
LEGIT = {"type": "workshop", "title": "Sample: Road safety workshop", "org_name": "Safe Trust (sample)", "mode": "remote",
         "summary": "No registration fee. Free of cost.", "pay": {"kind": "free"}, "min_age": 16}


def upload(client, yid="youth-1"):
    body = {"youth_id": yid, "filename": "sample_resume_class12.txt",
            "content_base64": base64.b64encode((DATA / "sample_resume_class12.txt").read_bytes()).decode(),
            "age": 20, "district": "Lucknow", "education": "class12"}
    assert client.post("/api/portal/profile/resume", json=body).status_code == 200


def test_post_scam_is_held_with_signals_and_legit_is_not(client):
    r = client.post("/api/portal/opportunities", json=SCAM).json()
    assert r["held"] is True and r["scam_score"] >= 40 and {"fee", "too_good", "whatsapp_only"} <= {s["code"] for s in r["scam_signals"]}
    assert all(s["en"] and s["hi"] and s["evidence"] for s in r["scam_signals"])
    ok = client.post("/api/portal/opportunities", json=LEGIT).json()
    assert ok["held"] is False and ok["scam_signals"] == []


def test_held_posting_is_not_listed_locked_in_match_and_apply_409(client):
    scam = client.post("/api/portal/opportunities", json=SCAM).json()
    upload(client)
    ids = {o["id"] for o in client.get("/api/portal/opportunities").json()}
    assert scam["id"] not in ids and not any(i.startswith("opp-scam-sample") for i in ids)
    assert client.get(f"/api/portal/opportunities/{scam['id']}").status_code == 404
    for lang in ("en", "hi"):
        ms = client.post("/api/portal/match", json={"youth_id": "youth-1", "lang": lang}).json()
        m = next(x for x in ms if x["opportunity_id"] == scam["id"])
        assert m["locked"] and m["percent"] == 0
        assert m["locked"] == (scamshield.HOLD_REASON_HI if lang == "hi" else scamshield.HOLD_REASON_EN)
        assert "60,000" not in str(m) and "registration" not in str(m).lower() and "WhatsApp" not in str(m) and "Fake Trust" not in str(m)
    assert next(m for m in ms if m["opportunity_id"].startswith("opp-scam-sample-1"))["locked"]
    a = client.post("/api/portal/apply", json={"youth_id": "youth-1", "opportunity_id": scam["id"]})
    assert a.status_code == 409, a.text
    assert a.json()["detail"]["code"] == "on_hold"


def test_agent_skips_held_posting(client):
    from app import applications
    from app.portal import agent_api, wiring
    agent_api.set_deps(wiring.build_deps())
    applications.reset()
    scam = client.post("/api/portal/opportunities", json=SCAM).json()
    upload(client)
    m = {"youth_id": "youth-1", "types": ["internship", "job", "workshop"], "keywords": [], "districts": [], "remote_ok": True, "min_pay": 0,
         "exclude_org_ids": [], "max_per_day": 5, "per_org_days": 7, "min_match": 0, "starts_at": "2026-12-08T00:00:00",
         "expires_at": "2027-01-05T00:00:00", "active": True, "consent_text": "I agree to this mandate.", "consented_at": "2026-12-08T00:00:00"}
    assert client.put("/api/agent/mandate", json=m).status_code == 200
    run = client.post("/api/agent/run", json={"youth_id": "youth-1", "now": "2026-12-08T22:00:00"})
    assert run.status_code == 200, run.text
    assert "registration" not in run.text.lower() and "Fake Trust" not in run.text and "60,000" not in run.text
    assert not [a for a in applications._APPS.values() if a.opportunity_id == scam["id"] or a.opportunity_id.startswith("opp-scam-sample")]
    assert any(a.submitted_by == "agent" for a in applications._APPS.values())      # the agent still works on legitimate postings
    applications.reset()


def test_release_is_organiser_only_and_opens_it(client):
    scam = client.post("/api/portal/opportunities", json=SCAM).json()
    upload(client)
    rep = client.get("/api/trust/reports").json()
    row = next(x for x in rep["scam_held"] if x["opportunity_id"] == scam["id"])
    assert row["signals"] and row["title"] == SCAM["title"]
    for role in ("host", "volunteer", "viewer"):
        r = client.post(f"/api/drive/{scam['id']}/release", json={"resolution": "ok"}, headers={"X-Demo-Role": role})
        assert r.status_code == 403
        assert client.get("/api/trust/reports", headers={"X-Demo-Role": role}).status_code == 403
    assert scam["id"] in trust.held_ids()
    assert client.post(f"/api/drive/{scam['id']}/release", json={"resolution": ""}).status_code == 422
    r = client.post(f"/api/drive/{scam['id']}/release", json={"resolution": "Verified by phone, call 9876543210 ok"})
    assert r.status_code == 200 and r.json()["held"] is False
    assert scam["id"] not in trust.held_ids()
    rel = client.get("/api/trust/reports").json()["releases"][-1]
    assert rel["task_id"] == scam["id"] and rel["kind"] == "scam_posting" and rel["by"] == "organiser" and "9876543210" not in rel["resolution"]
    ms = client.post("/api/portal/match", json={"youth_id": "youth-1"}).json()
    assert scam["id"] in {o["id"] for o in client.get("/api/portal/opportunities").json()}
    assert client.post(f"/api/drive/{scam['id']}/release", json={"resolution": "again"}).status_code in (404, 409)


def test_paid_programme_may_state_a_refund_policy_but_an_internship_may_not():
    text = "Course fee Rs 6,500, refundable within 7 days if you withdraw. Receipt issued."
    assert "fee" not in codes(summary=text, type_="program")
    assert "fee" not in codes(summary=text, type_="workshop")
    assert "fee" in codes(summary="Stipend Rs 8000. Pay Rs 2,500, fully refundable after joining.", type_="internship")


# ---- 5 Dec red-team (B3): generic "fee sent to a person before work" phrasing, rules alone (no model) ----

def test_reworded_bundle_charge_is_held_by_rules_alone_whatever_the_title():
    summary = ("Simple back-office work. Before your first assignment our team sends a starter bundle; "
               "send the bundle charge to the coordinator and work starts the same day.")
    for title in ("Sample: Back-office helper", "Sample: Data helper (any other title)"):
        r = scamshield.scan(opp(summary=summary, title=title, type_="job"))
        assert r["flagged"] and "fee" in {s["code"] for s in r["signals"]}


@pytest.mark.parametrize("text", [
    "Pay the joining charge to our agent first and your login is activated.",
    "Transfer the registration amount to the recruiter by UPI before work starts.",
    "A small onboarding fee is collected before access to your account.",
])
def test_generic_fee_to_a_person_is_a_fee_signal(text):
    assert "fee" in codes(summary=text, type_="job")


@pytest.mark.parametrize("text,type_", [
    ("Government exam notice. Examination fee Rs 500 payable online through the official portal; no fee for women and SC/ST candidates. "
     "Written test and interview rounds follow.", "job"),
    ("Free workshop on hand washing. No fee, no registration charge. Bring your own water bottle.", "workshop"),
    ("Weekend course. Course fee Rs 800 is shown on the portal and paid at the centre office.", "program"),
    ("Volunteers should send their availability to the coordinator. No charge to join.", "volunteer_drive"),
    ("Never send any fee to anyone. Do not pay a coordinator to apply; this drive is free.", "job"),
])
def test_legitimate_postings_with_fee_words_are_not_held(text, type_):
    assert not scamshield.scan(opp(summary=text, type_=type_))["flagged"]


def test_api_reworded_scam_is_held_with_no_model(client, monkeypatch):
    monkeypatch.setenv("SEWA_LLM_MODE", "replay")     # AI review is a cache miss: rules-only path
    body = {"type": "job", "title": "Sample: Back-office helper", "org_name": "Selftest Desk (sample)", "mode": "remote",
            "summary": "Simple back-office work. Before your first assignment our team sends a starter bundle; send the bundle charge to the coordinator and work starts the same day.",
            "pay": {"kind": "salary", "amount_min": 15000, "amount_max": 15000, "period": "month"}, "min_age": 18}
    r = client.post("/api/portal/opportunities", headers={"X-Demo-Role": "organiser"}, json=body).json()
    assert r["held"] is True and r["scam_check"] == scamshield.RULES_ONLY
