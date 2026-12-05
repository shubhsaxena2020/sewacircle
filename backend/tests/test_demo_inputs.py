"""ops/demo-inputs.json: the interview posting id the pre-stage script warms must be an unlocked card of the stage profile.
Same profile and same check as ops/prewarm.py (DEMO-SCRIPT beat 2a). Fails if the seed data or the profile changes under the id."""
import base64
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import applications, main, trust
from app.portal import state

ROOT = Path(__file__).resolve().parents[2]
INPUTS = json.loads((ROOT / "ops" / "demo-inputs.json").read_text(encoding="utf-8"))


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(main, "CARDS_PATH", tmp_path / "cards.json")
    main.S.cards, main.S.ledger = None, None
    state.reset_all()
    trust.reset()
    applications.reset()
    yield TestClient(main.app)
    state.reset_all()
    trust.reset()
    applications.reset()
    main.S.cards, main.S.ledger = None, None


def test_interview_opportunity_is_the_first_unlocked_card_of_the_stage_profile(client):
    p = INPUTS["profile"]
    content = base64.b64encode((ROOT / p["resume_file"]).read_bytes()).decode()
    r = client.post("/api/portal/profile/resume", json={"youth_id": INPUTS["youth_id"], "filename": Path(p["resume_file"]).name, "content_base64": content,
                                                         "age": p["age"], "district": p["district"], "education": p["education"],
                                                         "interests": p["interests"], "slots": p["slots"]})
    assert r.status_code == 200
    matches = client.post("/api/portal/match", json={"youth_id": INPUTS["youth_id"], "lang": "en"}).json()
    unlocked = [m["opportunity_id"] for m in matches if not m["locked"]]
    assert INPUTS["interview"]["opportunity_id"] in unlocked
    assert unlocked[0] == INPUTS["interview"]["opportunity_id"]    # the first card with a "Practise" button
