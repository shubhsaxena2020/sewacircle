"""Staged interview open: the rules questions at once (phase 1, defer_ai), the AI-polished set in a second request (phase 2). Never a live model."""
import base64

from test_stage_latency import client, fake_model, upload, match, interview, DATA, DATA_OPP  # noqa: F401

OPEN = "/api/portal/interview/questions"


def post(client, path=OPEN, **kw):
    r = client.post(path, json={"youth_id": "y1", "opportunity_id": DATA_OPP, **kw})
    assert r.status_code == 200, r.text
    return r.json()


def test_miss_phase1_is_rules_and_never_calls_the_model_then_phase2_polishes(client, monkeypatch):
    upload(client)
    calls = fake_model(monkeypatch)                                       # no match() yet: nothing precomputed for DATA_OPP
    p1 = post(client, defer_ai=True)
    assert calls == []                                                    # phase 1 never waits for or calls the model
    assert p1["generated_by"] == "rules" and p1["ai_source"] == "rules" and p1["ai_pending"] is True
    assert not any("Please be specific." in q["text"]["en"] for q in p1["questions"])
    p2 = post(client, OPEN + "/ai")
    assert calls == ["interview_questions"]
    assert p2["generated_by"] == "rules+ai" and p2["ai_source"] == "live" and p2["ai_pending"] is False
    assert [q["id"] for q in p2["questions"]] == [q["id"] for q in p1["questions"]]          # same ids, only the text is reworded
    assert all("Please be specific." in q["text"]["en"] for q in p2["questions"])


def test_hit_is_polished_in_one_request(client, monkeypatch):
    upload(client)
    calls = fake_model(monkeypatch)
    top = next(r["opportunity_id"] for r in match(client) if not r["locked"])
    n = len(calls)
    p1 = post(client, opportunity_id=top, defer_ai=True)
    assert len(calls) == n
    assert p1["generated_by"] == "rules+ai" and p1["ai_source"] == "live" and p1["ai_pending"] is False


def test_hit_keeps_the_saved_label(client, monkeypatch):
    upload(client)
    fake_model(monkeypatch, cached=True)
    top = next(r["opportunity_id"] for r in match(client) if not r["locked"])
    assert post(client, opportunity_id=top, defer_ai=True)["ai_source"] == "saved"


def test_model_failure_keeps_the_rules_questions_with_the_rules_label(client, monkeypatch):
    upload(client)
    fake_model(monkeypatch, fail=True)
    p1 = post(client, defer_ai=True)
    p2 = post(client, OPEN + "/ai")
    assert p1["ai_pending"] is True and p2["ai_pending"] is False
    assert p2["generated_by"] == "rules" and p2["ai_source"] == "rules"
    assert p2["questions"] == p1["questions"]


def test_ai_off_is_not_pending(client, monkeypatch):
    upload(client)
    fake_model(monkeypatch)
    monkeypatch.setenv("SEWA_INTERVIEW_AI", "off")
    p1 = post(client, defer_ai=True)
    assert p1["ai_pending"] is False and p1["ai_source"] == "rules"


def test_minor_without_consent_is_never_pending_and_phase2_never_calls_the_model(client, monkeypatch):
    body = dict(youth_id="y1", filename="cv.txt", content_base64=base64.b64encode((DATA / "sample_resume_class12.txt").read_bytes()).decode(),
                age=16, district="Kanpur Dehat", education="class12", interests=["education"], slots=["sat_morning"])
    assert client.post("/api/portal/profile/resume", json=body).status_code == 200
    calls = fake_model(monkeypatch)
    p1 = post(client, defer_ai=True)
    p2 = post(client, OPEN + "/ai")
    assert calls == []
    assert p1["ai_pending"] is False and p2["ai_pending"] is False and p1["ai_blocked"] and p2["ai_blocked"]
    assert p2["generated_by"] == "rules"


def test_plain_open_still_polishes_in_one_request(client, monkeypatch):
    upload(client)
    fake_model(monkeypatch)
    p = post(client)
    assert p["generated_by"] == "rules+ai" and p["ai_pending"] is False
