"""OpenAI env switch (LLM_PROVIDER=openai). The HTTP layer (httpx.post) is mocked: no network, no real key."""
import json

import pytest

from app.llm import client, extract
from app.llm.client import LLMError

BRIEF = "गाँव में शनिवार को शिविर। २ लोग प्राथमिक उपचार के लिए। संपर्क 9876543210"
GOOD = {"roles": [{"role": "First aid", "count": 2, "required_skills": ["first_aid"],
                   "evidence_span": "२ लोग प्राथमिक उपचार", "confidence": "high"}], "needs_decision": [], "language_detected": "hi"}


class FakeResp:
    def __init__(self, content, status=200):
        self._content, self.status_code = content, status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")

    def json(self):
        return {"choices": [{"message": {"content": self._content}}]}


@pytest.fixture
def openai_env(monkeypatch, tmp_path):
    for k in ("SEWA_LLM_BASE_URL", "SEWA_LLM_API_KEY", "NINEROUTER_API_KEY", "SEWA_LLM_MODEL", "SEWA_LLM_FALLBACK_MODELS",
              "OPENAI_BASE_URL", "OPENAI_FALLBACK_MODELS"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("LLM_PROVIDER", "openai")
    monkeypatch.setenv("OPENAI_API_KEY", "sk-test-not-real")
    monkeypatch.setenv("OPENAI_MODEL", "test-model")
    monkeypatch.setenv("SEWA_LLM_MODE", "live")
    monkeypatch.setattr(client, "CACHE_DIR", tmp_path)
    monkeypatch.setattr(client.time, "sleep", lambda s: None)


def _mock_post(monkeypatch, responder):
    calls = []

    def post(url, json=None, timeout=None, headers=None):
        calls.append({"url": url, "body": json, "timeout": timeout, "headers": headers})
        return responder(len(calls))
    monkeypatch.setattr(client.httpx, "post", post)
    return calls


def test_default_provider_unchanged(monkeypatch):
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    monkeypatch.delenv("SEWA_LLM_MODEL", raising=False)
    c = client._cfg()
    assert c["provider"] == "gateway" and c["model"] == "cc/claude-sonnet-5-5" and "20128" in c["base"]
    body = client._request_body("gateway", "m", "s", "u", 3000)
    assert body["max_tokens"] == 3000 and body["temperature"] == 0


def test_openai_config_from_env(openai_env, monkeypatch):
    c = client._cfg()
    assert (c["provider"], c["base"], c["key"], c["model"], c["fallbacks"]) == (
        "openai", "https://api.openai.com/v1", "sk-test-not-real", "test-model", "")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://example.test/v1/")
    assert client._cfg()["base"] == "https://example.test/v1"
    assert client.active_model() == "test-model"


def test_openai_request_shape_and_timeout(openai_env, monkeypatch):
    monkeypatch.setenv("OPENAI_BASE_URL", "https://example.test/v1")
    calls = _mock_post(monkeypatch, lambda n: FakeResp("```json\n" + json.dumps(GOOD) + "\n```"))
    data, meta = client.complete_json("extract", "SYS", "USER", max_tokens=1234)
    assert data == GOOD and meta["model"] == "test-model" and meta["cached"] is False
    (call,) = calls
    assert call["url"] == "https://example.test/v1/chat/completions"
    assert call["headers"] == {"Authorization": "Bearer sk-test-not-real"}
    assert call["timeout"].read == 120 and call["timeout"].connect == 5   # read keeps 120 s; connect is bounded (offline drill)
    b = call["body"]
    assert b["model"] == "test-model" and b["max_completion_tokens"] == 1234 and b["stream"] is False
    assert "max_tokens" not in b and "temperature" not in b
    assert [m["role"] for m in b["messages"]] == ["system", "user"]


def test_openai_retries_then_succeeds(openai_env, monkeypatch):
    calls = _mock_post(monkeypatch, lambda n: FakeResp("", 503) if n < 3 else FakeResp(json.dumps(GOOD)))
    data, _ = client.complete_json("extract", "s", "u")
    assert data == GOOD and len(calls) == 3


def test_openai_fallback_model_chain(openai_env, monkeypatch):
    monkeypatch.setenv("OPENAI_FALLBACK_MODELS", "backup-model")
    calls = _mock_post(monkeypatch, lambda n: FakeResp("", 500) if n <= 3 else FakeResp(json.dumps(GOOD)))
    _, meta = client.complete_json("extract", "s", "u")
    assert meta["model"] == "backup-model"
    assert [c["body"]["model"] for c in calls] == ["test-model"] * 3 + ["backup-model"]


def test_openai_all_models_fail_raises(openai_env, monkeypatch):
    _mock_post(monkeypatch, lambda n: FakeResp("", 500))
    with pytest.raises(LLMError, match="every model"):
        client.complete_json("extract", "s", "u")


def test_openai_missing_key_or_model_fails_before_network(openai_env, monkeypatch):
    calls = _mock_post(monkeypatch, lambda n: FakeResp(json.dumps(GOOD)))
    monkeypatch.delenv("OPENAI_API_KEY")
    with pytest.raises(LLMError, match="OPENAI_API_KEY"):
        client.complete_json("extract", "s", "u")
    monkeypatch.setenv("OPENAI_API_KEY", "k")
    monkeypatch.delenv("OPENAI_MODEL")
    with pytest.raises(LLMError, match="OPENAI_MODEL"):
        client.complete_json("extract", "s", "u")
    assert calls == []


def test_openai_replay_mode_never_calls_network(openai_env, monkeypatch):
    calls = _mock_post(monkeypatch, lambda n: FakeResp(json.dumps(GOOD)))
    client.complete_json("extract", "s", "u")                       # live call fills the cache
    monkeypatch.setenv("SEWA_LLM_MODE", "replay")
    data, meta = client.complete_json("extract", "s", "u")
    assert data == GOOD and meta["cached"] is True and len(calls) == 1
    with pytest.raises(LLMError, match="cache miss"):
        client.complete_json("extract", "s", "other")


def test_pseudonymisation_still_precedes_openai_call(openai_env, monkeypatch):
    calls = _mock_post(monkeypatch, lambda n: FakeResp(json.dumps(GOOD)))
    extract.extract_roles(BRIEF)
    wire = json.dumps(calls[0]["body"], ensure_ascii=False)
    assert "9876543210" not in wire and len(calls) == 1
