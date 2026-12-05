"""Under 18 without guardian consent: no model call on the youth side (interview questions, interview score and coach, the background
warm-up from /match and from a resume upload, the optional AI resume read). Rules-only previews stay. Every model call is a spy; never a live model."""
import base64
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import applications, main, trust
from app.llm import client as llm_client
from app.portal import interview, state

DATA = Path(__file__).resolve().parents[1] / "app" / "portal" / "data"
OPP = "opp-intern-data"
Y = "kid1"
WAITING_EN = "waiting for guardian consent"


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    monkeypatch.delenv("SEWA_LEDGER_PATH", raising=False)
    main.S.cards, main.S.ledger = None, None
    state.reset_all()
    trust.reset()
    applications.reset()
    interview.reset_precomputed()
    yield TestClient(main.app)
    interview.reset_precomputed()
    state.reset_all()
    trust.reset()
    applications.reset()
    main.S.cards, main.S.ledger = None, None


@pytest.fixture()
def spy(monkeypatch):
    """AI on everywhere, model faked: every call is recorded by purpose."""
    calls = []
    monkeypatch.setenv("SEWA_INTERVIEW_AI", "on")
    monkeypatch.setenv("SEWA_PORTAL_LLM", "1")

    def complete_json(purpose, system, user, max_tokens=3000, retries=2):
        calls.append(purpose)
        meta = {"cached": False, "model": "fake/model", "ms": 1, "purpose": purpose}
        if purpose == "interview_questions":
            rows = []
            for line in user.split("<drafts>\n")[1].split("\n</drafts>")[0].split("\n"):
                qid, text = line.split(": ", 1)
                rows.append({"id": qid, "en": text + " Please be specific.", "hi": "कृपया बताइए। यह सवाल है।"})
            return {"questions": rows}, meta
        if purpose == "interview_feedback":
            return {"tips": [{"en": "Name one sheet you built.", "hi": "एक शीट का नाम बताइए।"}], "comment": {"en": "Good start.", "hi": "अच्छी शुरुआत।"}}, meta
        return {}, meta
    monkeypatch.setattr(llm_client, "complete_json", complete_json)
    return calls


def upload(client, yid=Y, age=16, **kw):
    body = dict(youth_id=yid, filename="cv.txt", content_base64=base64.b64encode((DATA / "sample_resume_class12.txt").read_bytes()).decode(),
                age=age, district="Kanpur Dehat", education="class12", interests=["education"], slots=["sat_morning"])
    body.update(kw)
    r = client.post("/api/portal/profile/resume", json=body)
    assert r.status_code == 200, r.text


def questions(client, yid=Y):
    r = client.post("/api/portal/interview/questions", json={"youth_id": yid, "opportunity_id": OPP})
    assert r.status_code == 200, r.text
    return r.json()


def score(client, path="score", yid=Y, **kw):
    body = {"youth_id": yid, "opportunity_id": OPP, "question_id": "q-motivation", "answer": "I once built a sheet for 40 people and learned a lot."}
    body.update(kw)
    r = client.post(f"/api/portal/interview/{path}", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def match(client, yid=Y):
    assert client.post("/api/portal/match", json={"youth_id": yid}).status_code == 200


def set_consent(client, on, yid=Y):
    assert client.put("/api/portal/profile", json={"youth_id": yid, "guardian_consent": on}).status_code == 200


def test_minor_without_consent_triggers_no_model_call_anywhere(client, spy):
    upload(client)                                   # resume upload: the AI resume read and the warm-up both skipped
    match(client)                                    # /match: the interview warm-up skipped
    q = questions(client)
    assert q["generated_by"] == "rules" and q["ai_source"] == "rules" and q["questions"]
    assert q["ai_blocked"]["en"] == WAITING_EN and q["ai_blocked"]["hi"] and q["ai_blocked"]["code"] == "guardian_consent"
    for path in ("score", "score/ai"):
        s = score(client, path)
        assert s["feedback_by"] == "rules" and s["ai_source"] == "rules" and s["ai_pending"] is False and s["ai_blocked"]["en"] == WAITING_EN
        assert s["score"] > 0 and s["rubric"]                                    # the rules score is still given
    s = score(client, defer_ai=True)
    assert s["ai_pending"] is False and s["ai_blocked"] is not None              # no "coach tip coming" for a blocked profile
    assert spy == []                                                             # zero complete_json calls


def test_consent_granted_later_lifts_the_gate_on_the_next_request_and_revoke_brings_it_back(client, spy):
    upload(client)
    match(client)
    assert spy == [] and questions(client)["ai_blocked"] is not None
    set_consent(client, True)                                                    # profile checkbox (the guardian page writes the same field)
    match(client)
    assert "interview_questions" in spy                                          # warm-up runs now
    q = questions(client)
    assert q["generated_by"] == "rules+ai" and q["ai_source"] == "live" and q["ai_blocked"] is None
    assert score(client, "score/ai")["feedback_by"] == "rules+ai"
    set_consent(client, False)                                                   # revoke: blocked again, even though an answer is stored
    n = len(spy)
    q = questions(client)
    assert q["generated_by"] == "rules" and q["ai_blocked"] is not None and all("Please be specific." not in x["text"]["en"] for x in q["questions"])
    assert score(client, "score/ai")["ai_blocked"] is not None
    match(client)
    assert len(spy) == n


def test_guardian_page_grant_and_revoke_flip_the_gate(client, spy):
    upload(client)
    assert questions(client)["ai_blocked"] is not None
    assert client.post(f"/api/portal/guardian/{Y}/consent/grant").status_code == 200
    assert questions(client)["ai_blocked"] is None and "interview_questions" in spy
    n = len(spy)
    assert client.post(f"/api/portal/guardian/{Y}/consent/revoke").status_code == 200
    assert questions(client)["ai_blocked"] is not None and len(spy) == n


def test_resume_upload_with_consent_may_use_the_ai_read_and_without_may_not(client, spy):
    upload(client, yid="a", age=16, guardian_consent=False)
    assert "portal_resume" not in spy
    upload(client, yid="b", age=16, guardian_consent=True)
    assert "portal_resume" in spy


def test_resume_upload_keeps_a_stored_grant(client, spy):
    upload(client, age=16, guardian_consent=True)
    spy.clear()
    upload(client, age=16)                                                       # consent omitted: the stored grant still counts
    assert "portal_resume" in spy


def test_adult_is_unchanged(client, spy):
    upload(client, yid="adult", age=19)
    assert "portal_resume" in spy
    match(client, "adult")
    assert "interview_questions" in spy
    q = questions(client, "adult")
    assert q["generated_by"] == "rules+ai" and q["ai_blocked"] is None
    s = score(client, "score/ai", yid="adult")
    assert s["feedback_by"] == "rules+ai" and "ai_blocked" not in s     # the score body is byte-for-byte as before


def test_the_label_is_never_live_or_saved(client, spy):
    upload(client)
    assert questions(client)["ai_source"] == "rules" and score(client, "score/ai")["ai_source"] == "rules"
