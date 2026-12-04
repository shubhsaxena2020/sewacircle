"""Stage-readiness fixes: phone-openable verify links, no test data in the demo seed, honest dates."""
from __future__ import annotations

import re
from datetime import datetime, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import applications, main
from app.portal import agent_api, passport as passport_mod, record as record_mod, resume, seed, state, wiring

ORG = {"X-Demo-Role": "organiser"}
DATA = Path(__file__).resolve().parents[1] / "app" / "portal" / "data"
SAMPLE_FELLOWSHIP = dict(type="fellowship", title="Sample: Community fellowship", summary="Civic work with a district team.",
                         org_name="Gomti Civic Trust (sample)", district="Lucknow", min_age=18, seats=5, deadline="2026-12-30",
                         start_date="2027-01-10", duration_weeks=20, keywords=["civic"],
                         pay={"kind": "stipend", "amount_min": 5000, "amount_max": 5000, "period": "month"})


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


# ---- fix 1: a link a phone can open ------------------------------------------------------------------------------

def test_public_config_reads_env(client, monkeypatch):
    monkeypatch.delenv("PUBLIC_BASE_URL", raising=False)
    assert client.get("/api/config/public").json() == {"public_base_url": None}
    monkeypatch.setenv("PUBLIC_BASE_URL", "http://192.168.1.20:5173/")
    assert client.get("/api/config/public").json() == {"public_base_url": "http://192.168.1.20:5173"}


def test_passport_lookup_and_verify_by_id(client):
    assert client.put("/api/portal/profile", json={"youth_id": "y-pp", "age": 19}).status_code == 200
    record_mod.add_entry("y-pp", "task-08", "Cleanliness drive", 6.0, "Cleaning volunteer", ["teamwork"])
    issued = client.post("/api/agent/passport/issue", json={"youth_id": "y-pp"}).json()
    got = client.get(f"/api/passport/{issued['passport_id']}")
    assert got.status_code == 200 and got.json() == issued
    # what a phone does on a cold open: fetch by id, then verify server-side
    assert client.post("/api/agent/passport/verify", json=got.json()).json()["valid"] is True
    tampered = got.json()
    tampered["claims"]["hours"] = 99
    assert client.post("/api/agent/passport/verify", json=tampered).json()["valid"] is False
    assert client.get("/api/passport/SP-NOSUCHID").status_code == 404
    client.post("/api/demo/reset", headers=ORG)
    assert client.get(f"/api/passport/{issued['passport_id']}").status_code == 404


# ---- fix 3: timestamps are timezone-aware UTC --------------------------------------------------------------------

def test_passport_issued_at_is_timezone_aware(client):
    client.put("/api/portal/profile", json={"youth_id": "y-tz", "age": 19})
    record_mod.add_entry("y-tz", "task-08", "Cleanliness drive", 4.0)
    p = client.post("/api/agent/passport/issue", json={"youth_id": "y-tz"}).json()
    issued = datetime.fromisoformat(p["issued_at"])
    assert issued.tzinfo is not None and issued.utcoffset() == timedelta(0)
    for e in p["claims"]["entries"]:
        assert datetime.fromisoformat(e["confirmed_at"]).utcoffset() == timedelta(0)


# ---- fix 2: no test data in the demo ---------------------------------------------------------------------------

def test_reset_removes_posted_opportunity_and_org(client):
    r = client.post("/api/portal/opportunities", json=SAMPLE_FELLOWSHIP, headers=ORG)
    assert r.status_code == 200, r.text
    opp = r.json()
    assert any(o["id"] == opp["id"] for o in client.get("/api/portal/opportunities").json())
    assert seed.get_org(opp["org_id"]) is not None
    assert client.post("/api/demo/reset", headers=ORG).json()["ok"] is True
    assert not any(o["id"] == opp["id"] for o in client.get("/api/portal/opportunities").json())
    assert seed.get_org(opp["org_id"]) is None
    assert client.get(f"/api/portal/opportunities/{opp['id']}").status_code == 404


TEST_WORDS = re.compile(r"\b(e2e|test|dummy|foo|zed)\b", re.I)
#: Legitimate rows whose text contains a flagged word as ordinary English. Keep this list short and justified.
ALLOWED = {
    "opp-intern-testing": "QA/software-testing internship: 'testing' is the job, not a leftover fixture",
}


def _seed_rows() -> list[tuple[str, str]]:
    """(where, text) for every string a judge can see from the demo seed."""
    rows: list[tuple[str, str]] = []
    d_orgs, d_opps = seed.drives_as_opportunities()
    for o in seed.list_orgs() + d_orgs:
        rows.append((f"org {o.id}", " | ".join([o.id, o.name, o.district or ""])))
    for o in seed.list_opportunities() + d_opps:
        rows.append((f"opp {o.id}", " | ".join([o.id, o.title, o.summary, o.org_id, " ".join(o.keywords), " ".join(o.skills_required)])))
    for f in sorted(DATA.glob("sample_resume_*")):
        text = resume.extract_text(f.name, f.read_bytes()) if f.suffix == ".pdf" else f.read_text(encoding="utf-8")
        rows.append((f"resume {f.name}", f.name + " | " + text))
    return rows


def test_demo_seed_has_no_test_strings(client):
    allowed_hits, bad = [], []
    for where, text in _seed_rows():
        m = TEST_WORDS.search(text)
        if not m:
            continue
        (allowed_hits if where.split(" ", 1)[1] in ALLOWED else bad).append(f"{where}: {m.group(0)!r}")
    print("allowlisted rows that matched the pattern (reviewed, legitimate):", allowed_hits)
    assert not bad, bad
