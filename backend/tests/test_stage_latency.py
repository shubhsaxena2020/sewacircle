"""Stage latency: precomputed interview questions, two-phase interview score, instant evidence preview. Never a live model: every call is a fake."""
import base64
import threading
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import applications, main, trust
from app.llm import client as llm_client, extract
from app.portal import interview, record as record_mod, seed, state

DATA = Path(__file__).resolve().parents[1] / "app" / "portal" / "data"
DATA_OPP = "opp-intern-data"
WEAK = "i like it"
TASK = {"id": "task-01", "title": "Camp", "slot": "sat_morning", "district": "Lucknow", "block": "Chinhat", "lat": 26.8,
        "lon": 80.9, "roles": [{"id": "role-01", "role": "First aid", "count": 1, "required_skills": ["first_aid"]}]}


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


def upload(client, yid="y1"):
    body = dict(youth_id=yid, filename="cv.txt", content_base64=base64.b64encode((DATA / "sample_resume_class12.txt").read_bytes()).decode(),
                age=19, district="Kanpur Dehat", education="class12", interests=["education"], slots=["sat_morning"])
    assert client.post("/api/portal/profile/resume", json=body).status_code == 200


def fake_model(monkeypatch, cached=False, fail=False, gate=None):
    """AI on, model faked. Polish rewords every question so the answer is visibly the model's."""
    calls = []
    monkeypatch.setenv("SEWA_INTERVIEW_AI", "on")

    def complete_json(purpose, system, user, max_tokens=3000, retries=2):
        calls.append(purpose)
        if gate is not None:
            gate.wait(10)
        if fail:
            raise llm_client.LLMError("gateway down")
        meta = {"cached": cached, "model": "fake/model", "ms": 1, "purpose": purpose}
        if purpose == "interview_questions":
            rows = []
            for line in user.split("<drafts>\n")[1].split("\n</drafts>")[0].split("\n"):
                qid, text = line.split(": ", 1)
                rows.append({"id": qid, "en": text + " Please be specific.", "hi": "कृपया बताइए। यह सवाल है।"})
            return {"questions": rows}, meta
        return {"tips": [{"en": "Name one sheet you built.", "hi": "एक शीट का नाम बताइए।"}], "comment": {"en": "Good start.", "hi": "अच्छी शुरुआत।"}}, meta
    monkeypatch.setattr(llm_client, "complete_json", complete_json)
    return calls


def match(client, yid="y1"):
    r = client.post("/api/portal/match", json={"youth_id": yid})
    assert r.status_code == 200, r.text
    return r.json()


def questions(client, opp=DATA_OPP):
    r = client.post("/api/portal/interview/questions", json={"youth_id": "y1", "opportunity_id": opp})
    assert r.status_code == 200, r.text
    return r.json()


# ---------------------------------------------------------------- precompute trigger

def test_match_precomputes_only_the_top_few_open_cards(client, monkeypatch):
    upload(client)
    calls = fake_model(monkeypatch)
    rows = match(client)                                         # the TestClient has run the background task by now
    assert sum(1 for r in rows if not r["locked"]) > interview.PRECOMPUTE_TOP        # more postings than we precompute
    assert 1 <= calls.count("interview_questions") <= interview.PRECOMPUTE_TOP
    assert set(calls) == {"interview_questions"}
    again = len(calls)
    match(client)
    assert len(calls) == again                                   # same input already stored: no second model call


def test_open_after_precompute_is_served_without_a_model_call(client, monkeypatch):
    upload(client)
    calls = fake_model(monkeypatch)
    top = next(r["opportunity_id"] for r in match(client) if not r["locked"])
    n = len(calls)
    body = questions(client, top)
    assert len(calls) == n                                        # served from the precomputed answer
    assert body["generated_by"] == "rules+ai" and body["ai_source"] == "live"        # a live answer, made ahead of time, stays "live"
    assert all("Please be specific." in q["text"]["en"] for q in body["questions"])


def test_label_follows_the_precomputed_answer_saved(client, monkeypatch):
    upload(client)
    fake_model(monkeypatch, cached=True)
    top = next(r["opportunity_id"] for r in match(client) if not r["locked"])
    assert questions(client, top)["ai_source"] == "saved"


def test_skipped_when_ai_is_off(client, monkeypatch):
    upload(client)
    calls = fake_model(monkeypatch)
    monkeypatch.setenv("SEWA_INTERVIEW_AI", "off")
    match(client)
    assert calls == []
    assert questions(client)["generated_by"] == "rules"


def test_changed_record_is_never_served_a_stale_precomputed_answer(client, monkeypatch):
    upload(client)
    calls = fake_model(monkeypatch)
    match(client)
    assert questions(client)["has_record"] is False
    n = len(calls)
    record_mod.add_entry("y1", "opp-ws-health", "First aid and community health basics", 6, "Desk volunteer", ["first_aid"])
    body = questions(client)                                      # the record changed: new question text, new key, so the model is asked again
    assert len(calls) == n + 1 and body["has_record"] is True
    assert any(q["source"]["kind"] == "record" for q in body["questions"])


def test_failed_precompute_falls_back_and_is_not_retried_in_a_loop(client, monkeypatch):
    upload(client)
    calls = fake_model(monkeypatch, fail=True)
    match(client)
    n = len(calls)
    assert n >= 1
    match(client)
    assert len(calls) == n                                        # recent failure for the same input: no repeat
    body = questions(client)                                      # the open itself still tries the model once, then gives rules questions
    assert body["generated_by"] == "rules" and body["ai_source"] == "rules"


def test_open_during_a_running_precompute_waits_for_it_instead_of_calling_twice(client, monkeypatch):
    upload(client)
    gate = threading.Event()
    calls = fake_model(monkeypatch, gate=gate)
    opp, rec = seed.get_opportunity(DATA_OPP), record_mod.get_record("y1")
    t = threading.Thread(target=interview.precompute_questions, args=(opp, rec))
    t.start()
    while not calls:
        pass
    box = {}
    u = threading.Thread(target=lambda: box.setdefault("b", questions(client)))
    u.start()
    gate.set()
    t.join(10), u.join(10)
    assert calls == ["interview_questions"] and box["b"]["ai_source"] == "live"


# ---------------------------------------------------------------- warm-up at profile save (beat 2a)

def test_resume_upload_starts_the_precompute_before_any_match(client, monkeypatch):
    calls = fake_model(monkeypatch)
    upload(client)                                               # no /match yet: the profile save itself starts the polish
    assert 1 <= calls.count("interview_questions") <= interview.PRECOMPUTE_TOP
    n = len(calls)
    top = next(r["opportunity_id"] for r in match(client) if not r["locked"])
    assert len(calls) == n                                       # the pathway's own precompute finds the same keys already stored
    body = questions(client, top)
    assert len(calls) == n and body["ai_source"] == "live"      # opening straight after the pathway is served from the warm-up


def test_warm_up_is_skipped_when_ai_is_off(client, monkeypatch):
    calls = fake_model(monkeypatch)
    monkeypatch.setenv("SEWA_INTERVIEW_AI", "off")
    upload(client)
    assert calls == []


def test_warm_up_is_for_the_zero_hour_record_and_hours_change_the_key(client, monkeypatch):
    calls = fake_model(monkeypatch)
    upload(client)
    n = len(calls)
    top = next(r["opportunity_id"] for r in match(client) if not r["locked"])
    assert questions(client, top)["has_record"] is False and len(calls) == n       # zero-hour record: served warm
    record_mod.add_entry("y1", "opp-ws-health", "First aid and community health basics", 6, "Desk volunteer", ["first_aid"])
    assert questions(client, top)["has_record"] is True and len(calls) == n + 1    # after hours are confirmed: new key, the warm-up is not reused


def test_two_concurrent_precomputes_of_the_same_input_call_the_model_once(client, monkeypatch):
    upload(client)
    gate = threading.Event()
    calls = fake_model(monkeypatch, gate=gate)
    opp, rec = seed.get_opportunity(DATA_OPP), record_mod.get_record("y1")
    results = []
    ts = [threading.Thread(target=lambda: results.append(interview.precompute_questions(opp, rec))) for _ in range(2)]
    ts[0].start()
    while not calls:
        pass
    ts[1].start()
    ts[1].join(10)                                               # the second sees the running key and returns at once
    gate.set()
    ts[0].join(10)
    assert calls == ["interview_questions"] and sorted(results) == [False, True]


# ---------------------------------------------------------------- two-phase score

def score(client, qid, answer, path="score", **kw):
    r = client.post(f"/api/portal/interview/{path}", json={"youth_id": "y1", "opportunity_id": DATA_OPP, "question_id": qid, "answer": answer, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def test_deferred_score_is_instant_rules_and_flags_the_pending_tip(client, monkeypatch):
    upload(client)
    calls = fake_model(monkeypatch)
    n = len(calls)
    fast = score(client, "q-motivation", WEAK, defer_ai=True)
    assert len(calls) == n                                       # phase 1 never calls the model
    assert fast["ai_pending"] is True and fast["feedback_by"] == "rules" and fast["ai_source"] == "rules"
    assert fast["rubric"] and fast["tips"] and "comment" not in fast


def test_phase_two_adds_the_coach_and_keeps_the_rules_score(client, monkeypatch):
    upload(client)
    fake_model(monkeypatch)
    fast = score(client, "q-motivation", WEAK, defer_ai=True)
    full = score(client, "q-motivation", WEAK, path="score/ai")
    assert full["score"] == fast["score"] and full["rubric"] == fast["rubric"]
    assert full["feedback_by"] == "rules+ai" and full["ai_source"] == "live" and full["tips"][0]["en"] == "Name one sheet you built."
    assert full["comment"]["en"] == "Good start." and full["ai_pending"] is False and full["rule_tips"] == fast["tips"]


def test_phase_two_label_saved_and_rules(client, monkeypatch):
    upload(client)
    fake_model(monkeypatch, cached=True)
    assert score(client, "q-motivation", WEAK, path="score/ai")["ai_source"] == "saved"
    fake_model(monkeypatch, fail=True)
    bad = score(client, "q-motivation", WEAK, path="score/ai")
    assert bad["feedback_by"] == "rules" and bad["ai_source"] == "rules" and "comment" not in bad


def test_deferred_score_with_ai_off_or_empty_answer_is_not_pending(client, monkeypatch):
    upload(client)
    assert score(client, "q-motivation", WEAK, defer_ai=True)["ai_pending"] is False        # AI is off by default in tests
    fake_model(monkeypatch)
    assert score(client, "q-motivation", "   ", defer_ai=True)["ai_pending"] is False


def test_default_score_still_returns_everything_in_one_call(client, monkeypatch):
    upload(client)
    fake_model(monkeypatch)
    one = score(client, "q-motivation", WEAK)
    assert one["feedback_by"] == "rules+ai" and "ai_pending" not in one


# ---------------------------------------------------------------- evidence preview (phase 1 of the draft)

def _body():
    return {"task": TASK, "host_notes": "Imran worked 5 hours at the first aid desk.",
            "attendance_rows": [{"volunteer_id": "v-068", "task_id": "task-01", "hours": 5}],
            "assignments": [{"role_id": "role-01", "volunteer_id": "v-068", "volunteer_name": "Imran B."}]}


def test_draft_preview_is_rules_only_and_stores_nothing(client, monkeypatch):
    calls = []
    monkeypatch.setattr(extract.client, "complete_json", lambda *a, **k: calls.append(1) or ({"cards": []}, {"cached": False, "model": "m"}))
    r = client.post("/api/evidence/draft/preview", json=_body())
    assert r.status_code == 200, r.text
    cards = r.json()
    assert calls == [] and len(cards) == 1 and cards[0]["drafted_by"] == "human" and cards[0]["claimed_hours"] == 5.0
    assert client.get("/api/evidence/cards").json() == [] and client.get("/api/ledger").json() == []        # nothing stored, nothing in the ledger


def test_real_draft_after_preview_is_the_model_and_is_stored(client, monkeypatch):
    client.post("/api/evidence/draft/preview", json=_body())
    monkeypatch.setattr(extract.client, "complete_json", lambda *a, **k: ({"cards": [
        {"volunteer_id": "v-068", "claimed_hours": 4.5, "evidence": "Imran worked 5 hours", "summary": "Imran staffed the first aid desk."}]},
        {"cached": False, "model": "m", "ms": 1}))
    cards = client.post("/api/evidence/draft", json=_body()).json()
    assert cards[0]["drafted_by"] == "ai" and cards[0]["claimed_hours"] == 4.5
    assert [c["id"] for c in client.get("/api/evidence/cards").json()] == [cards[0]["id"]]


def test_draft_preview_is_gated_like_the_draft(client):
    assert client.post("/api/evidence/draft/preview", json=_body(), headers={"X-Demo-Role": "viewer"}).status_code == 403
