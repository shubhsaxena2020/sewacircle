import pytest


@pytest.fixture(autouse=True)
def _scam_ai_off_by_default(monkeypatch):
    """Posting an opportunity asks the LLM for a scam second opinion; tests must not reach a live model.
    Tests of the AI layer switch it back on and fake the model (see test_scam_ai.py)."""
    monkeypatch.setenv("SEWA_SCAM_AI", "off")
    monkeypatch.setenv("SEWA_INTERVIEW_AI", "off")   # mock-interview model layer; tests of it switch it on and fake the model


@pytest.fixture(autouse=True)
def _voice_ai_off_by_default(monkeypatch):
    """The voice profile builder asks the LLM to read an utterance; tests must not reach a live model (see test_voice.py for the fake)."""
    monkeypatch.setenv("SEWA_VOICE_AI", "off")
