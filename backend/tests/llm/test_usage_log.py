"""Token usage logging in llm.client. No network: httpx.post is monkeypatched."""
import json

import httpx
import pytest

from app.llm import client


def _setup(monkeypatch, tmp_path, mode="live"):
    monkeypatch.setattr(client, "CACHE_DIR", tmp_path / "cache")
    monkeypatch.setattr(client.time, "sleep", lambda s: None)
    monkeypatch.setenv("SEWA_LLM_MODE", mode)
    monkeypatch.setenv("SEWA_LLM_MODEL", "m/one")
    monkeypatch.setenv("SEWA_LLM_FALLBACK_MODELS", "")
    monkeypatch.setenv("SEWA_DATA_DIR", str(tmp_path / "data"))
    return tmp_path / "data" / "llm_usage.jsonl"


def _post_with(usage):
    def post(url, json, timeout, headers):
        body = {"choices": [{"message": {"content": '{"ok": 1}'}}]}
        if usage is not None:
            body["usage"] = usage
        return httpx.Response(200, request=httpx.Request("POST", url), json=body)
    return post


@pytest.mark.parametrize("usage,exp", [
    ({"prompt_tokens": 120, "completion_tokens": 30, "total_tokens": 150}, (120, 30)),
    ({"input_tokens": 80, "output_tokens": 12}, (80, 12)),
    (None, (None, None)),
    ({}, (None, None)),
])
def test_tokens_in_meta_and_log_both_shapes(monkeypatch, tmp_path, usage, exp):
    log = _setup(monkeypatch, tmp_path)
    monkeypatch.setattr(client.httpx, "post", _post_with(usage))
    data, meta = client.complete_json("flowx", "s", "u")
    assert data == {"ok": 1} and meta["cached"] is False
    assert (meta["input_tokens"], meta["output_tokens"]) == exp
    rows = [json.loads(x) for x in log.read_text(encoding="utf-8").splitlines()]
    assert len(rows) == 1
    r = rows[0]
    assert r["flow"] == "flowx" and r["model"] == "m/one" and r["cached"] is False
    assert (r["input_tokens"], r["output_tokens"]) == exp


def test_cached_call_costs_zero_and_is_not_logged(monkeypatch, tmp_path):
    log = _setup(monkeypatch, tmp_path, mode="record")
    monkeypatch.setattr(client.httpx, "post", _post_with({"prompt_tokens": 5, "completion_tokens": 2}))
    client.complete_json("flowx", "s", "u")                     # live miss, stored
    _, meta = client.complete_json("flowx", "s", "u")           # cache hit
    assert meta["cached"] is True and meta["input_tokens"] == 0 and meta["output_tokens"] == 0
    assert len(log.read_text(encoding="utf-8").splitlines()) == 1


def test_no_log_without_data_dir_and_log_failure_is_harmless(monkeypatch, tmp_path):
    log = _setup(monkeypatch, tmp_path)
    monkeypatch.setattr(client.httpx, "post", _post_with({"prompt_tokens": 1, "completion_tokens": 1}))
    monkeypatch.delenv("SEWA_DATA_DIR")
    client.complete_json("flowx", "s", "u")
    assert not log.exists()
    blocker = tmp_path / "file"
    blocker.write_text("x")
    monkeypatch.setenv("SEWA_DATA_DIR", str(blocker))          # a file, not a dir: logging fails silently
    data, _ = client.complete_json("flowy", "s", "u")
    assert data == {"ok": 1}


def test_cache_key_and_cache_file_unchanged(monkeypatch, tmp_path):
    _setup(monkeypatch, tmp_path)
    monkeypatch.setattr(client.httpx, "post", _post_with({"prompt_tokens": 9, "completion_tokens": 3}))
    client.complete_json("flowx", "sys", "usr", max_tokens=3000)
    import hashlib
    key = hashlib.sha256(json.dumps(["m/one", "sys", "usr", 3000], ensure_ascii=False).encode()).hexdigest()[:24]
    f = tmp_path / "cache" / f"flowx-{key}.json"
    assert f.exists()
    assert json.loads(f.read_text(encoding="utf-8")) == {"json": {"ok": 1}, "model": "m/one", "purpose": "flowx"}


def test_usage_log_holds_no_personal_data(monkeypatch, tmp_path):
    log = _setup(monkeypatch, tmp_path)
    monkeypatch.setattr(client.httpx, "post", _post_with({"prompt_tokens": 40, "completion_tokens": 7}))
    secrets = ["Ramesh Kumar Yadav", "9876543210", "youth-id-7f3a91"]
    user = f"Name: {secrets[0]}. Phone: {secrets[1]}. youth_id={secrets[2]}. Resume: worked at a clinic."
    client.complete_json("flowx", "system " + secrets[0], user)
    client.complete_json("flowx", "system", user + " again")
    text = log.read_text(encoding="utf-8")
    lines = [json.loads(x) for x in text.splitlines()]
    assert len(lines) == 2
    allowed = {"timestamp", "flow", "model", "input_tokens", "output_tokens", "cached", "latency_ms"}
    for row in lines:
        assert set(row) == allowed
    for s in secrets + ["clinic", "Resume"]:
        assert s not in text
