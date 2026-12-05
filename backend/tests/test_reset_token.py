"""Red-team 77 (B5): POST /api/demo/reset must not be open to anyone on the venue Wi-Fi.

Outside public-demo mode the operator check is a no-op and X-Demo-Role is only a header. ops/start.ps1 -Lan / -Stage
now set a per-run SEWA_OPERATOR_TOKEN, and whenever one is configured reset needs it. With no token (local dev, the
rest of the tests) reset behaves exactly as before.
"""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app import demo_mode, main

TOKEN = "per-run-reset-token-for-tests"
ORG = {"X-Demo-Role": "organiser"}


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    monkeypatch.delenv("SEWA_LEDGER_PATH", raising=False)
    monkeypatch.delenv(demo_mode.PUBLIC_DEMO_ENV, raising=False)
    monkeypatch.delenv(demo_mode.OPERATOR_TOKEN_ENV, raising=False)
    main.S.cards, main.S.ledger = None, None
    yield TestClient(main.app)
    main.S.cards, main.S.ledger = None, None


def test_no_token_configured_keeps_reset_open_for_local_dev(client):
    assert client.post("/api/demo/reset", headers=ORG).status_code == 200


def test_configured_token_locks_reset_even_without_public_demo(client, monkeypatch):
    monkeypatch.setenv(demo_mode.OPERATOR_TOKEN_ENV, TOKEN)
    r = client.post("/api/demo/reset", headers=ORG)
    assert r.status_code == 403 and "X-Operator-Token" in r.json()["detail"]
    assert client.post("/api/demo/reset", headers={**ORG, "X-Operator-Token": "wrong"}).status_code == 403
    assert client.post("/api/demo/reset", headers={**ORG, "X-Operator-Token": TOKEN}).status_code == 200


def test_role_header_never_stands_in_for_the_token(client, monkeypatch):
    monkeypatch.setenv(demo_mode.OPERATOR_TOKEN_ENV, TOKEN)
    for role in ("organiser", "host", "volunteer"):
        assert client.post("/api/demo/reset", headers={"X-Demo-Role": role}).status_code == 403


def test_duplicate_token_headers_are_refused(client, monkeypatch):
    monkeypatch.setenv(demo_mode.OPERATOR_TOKEN_ENV, TOKEN)
    r = client.post("/api/demo/reset", headers=[("X-Demo-Role", "organiser"), ("X-Operator-Token", TOKEN), ("X-Operator-Token", TOKEN)])
    assert r.status_code == 403


def test_other_routes_stay_open_on_a_lan_run(client, monkeypatch):
    """The per-run token only locks reset; the stage path (reads, planning) needs no header outside public-demo mode."""
    monkeypatch.setenv(demo_mode.OPERATOR_TOKEN_ENV, TOKEN)
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/tasks").status_code == 200


def test_start_ps1_sets_a_per_run_token_on_lan_runs():
    from pathlib import Path
    ps = (Path(__file__).resolve().parents[2] / "ops" / "start.ps1").read_text(encoding="utf-8")
    lan = ps[ps.index("if ($Lan) {"):]
    assert "if (-not $env:SEWA_OPERATOR_TOKEN) { $env:SEWA_OPERATOR_TOKEN = [guid]::NewGuid()" in lan[:1500]
    assert "$hdr['X-Operator-Token'] = $env:SEWA_OPERATOR_TOKEN" in ps


def test_three_resets_in_the_same_second_all_succeed_and_archive_every_file(client, tmp_path, monkeypatch):
    """Found 5 Dec by the prewarm --reset run: a second reset within one second renamed onto the first reset's archive
    name, which Windows refuses, so the API answered 500. -Stage resets last, so a reset by hand right after it hit this."""
    import time
    monkeypatch.setattr(time, "strftime", lambda *_a, **_k: "20261205-180000")   # freeze the stamp: same second
    for i in range(3):
        (tmp_path / "cards.json").write_text("{}", encoding="utf-8")
        r = client.post("/api/demo/reset", headers=ORG)
        assert r.status_code == 200, (i, r.text)
        assert "cards.json" in r.json()["archived"]
    archives = sorted(p.name for p in tmp_path.glob("archive-20261205-180000-*cards.json"))
    assert len(archives) == 3, archives
