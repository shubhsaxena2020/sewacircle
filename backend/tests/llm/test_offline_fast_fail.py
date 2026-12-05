"""Offline drill (docs/v8/OFFLINE-DRILL.md): an unreachable model endpoint must fail fast with an LLMError, not after ~30 s of
retries across every fallback model. No network: httpx.post is mocked. The same behaviour was measured against a real dead
address (127.0.0.1:9) in the drill: 33.5 s before, a couple of seconds after."""
import httpx
import pytest

from app.llm import client
from app.llm.client import LLMError


@pytest.fixture
def gateway_env(monkeypatch, tmp_path):
    monkeypatch.delenv("LLM_PROVIDER", raising=False)
    monkeypatch.setenv("SEWA_LLM_BASE_URL", "http://127.0.0.1:9")
    monkeypatch.setenv("SEWA_LLM_API_KEY", "dummy")
    monkeypatch.setenv("SEWA_LLM_MODE", "record")
    monkeypatch.setenv("SEWA_LLM_FALLBACK_MODELS", "second-model")
    monkeypatch.setattr(client, "CACHE_DIR", tmp_path)
    sleeps = []
    monkeypatch.setattr(client.time, "sleep", lambda s: sleeps.append(s))
    return sleeps


@pytest.mark.parametrize("exc", [httpx.ConnectError("refused"), httpx.ConnectTimeout("blackhole")])
def test_unreachable_endpoint_fails_after_one_attempt(gateway_env, monkeypatch, exc):
    calls = []

    def post(url, **kw):
        calls.append(url)
        raise exc
    monkeypatch.setattr(client.httpx, "post", post)
    with pytest.raises(LLMError, match="unreachable"):
        client.complete_json("extract", "s", "u-offline")
    assert len(calls) == 1          # no retries, and the fallback model (same endpoint) is not tried
    assert gateway_env == []        # and no back-off sleep


def test_server_errors_still_retry_and_fall_back(gateway_env, monkeypatch):
    calls = []

    def post(url, json=None, **kw):
        calls.append(json["model"])
        raise httpx.ReadTimeout("slow")
    monkeypatch.setattr(client.httpx, "post", post)
    with pytest.raises(LLMError, match="every model"):
        client.complete_json("extract", "s", "u-slow", retries=1)
    assert len(calls) == 4          # 2 attempts x 2 models: only a failed connect short-circuits


def test_connect_timeout_is_bounded_and_configurable(monkeypatch):
    monkeypatch.delenv("SEWA_LLM_CONNECT_TIMEOUT", raising=False)
    assert client._connect_timeout() == 5
    monkeypatch.setenv("SEWA_LLM_CONNECT_TIMEOUT", "2")
    assert client._connect_timeout() == 2
    monkeypatch.setenv("SEWA_LLM_CONNECT_TIMEOUT", "junk")
    assert client._connect_timeout() == 5


def test_replay_mode_never_touches_the_network(gateway_env, monkeypatch):
    monkeypatch.setenv("SEWA_LLM_MODE", "replay")
    monkeypatch.setattr(client.httpx, "post", lambda *a, **k: pytest.fail("replay must not call the network"))
    with pytest.raises(LLMError, match="replay mode"):
        client.complete_json("extract", "s", "u-not-cached")
