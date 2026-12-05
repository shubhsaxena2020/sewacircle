"""A cache hit on an answer this same server process produced live is still "saved" (never "live"), but is marked fresh."""
from app.llm import client, extract

BRIEF = "We need 2 volunteers for the water camp on Saturday."


def test_cache_hit_on_this_runs_own_live_answer_is_marked_fresh(monkeypatch, tmp_path):
    import httpx
    monkeypatch.setattr(client, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(client, "_WRITTEN_THIS_RUN", set())
    monkeypatch.setenv("SEWA_LLM_MODE", "record")
    monkeypatch.delenv("SEWA_DATA_DIR", raising=False)
    monkeypatch.delenv("LLM_PROVIDER", raising=False)

    class R:
        def raise_for_status(self): pass
        def json(self): return {"choices": [{"message": {"content": '{"a": 1}'}}]}
    calls = []
    monkeypatch.setattr(httpx, "post", lambda *a, **k: (calls.append(1), R())[1])
    _, m1 = client.complete_json("t", "sys", "usr")
    _, m2 = client.complete_json("t", "sys", "usr")
    assert m1["cached"] is False and client.answer_source(m1) == "live" and not m1.get("fresh")
    assert m2["cached"] is True and client.answer_source(m2) == "saved" and m2["fresh"] is True and len(calls) == 1
    monkeypatch.setattr(client, "_WRITTEN_THIS_RUN", set())   # simulate a restart: the entry is now "saved earlier"
    _, m3 = client.complete_json("t", "sys", "usr")
    assert m3["cached"] is True and m3["fresh"] is False


def test_extract_roles_reports_reused_this_run(monkeypatch):
    base = {"roles": [{"role": "Volunteer", "count": 2, "required_skills": [], "evidence_span": "", "confidence": "high", "reason": ""}], "language_detected": "en"}
    monkeypatch.setattr(extract.client, "complete_json", lambda *a, **k: (base, {"cached": True, "fresh": True, "model": "m", "ms": 0}))
    r = extract.extract_roles(BRIEF)
    assert r.ai_source == "saved" and r.reused_this_run is True
    monkeypatch.setattr(extract.client, "complete_json", lambda *a, **k: (base, {"cached": True, "model": "m", "ms": 0}))
    assert extract.extract_roles(BRIEF).reused_this_run is False
