"""Live model run of the voice reader on the dev utterances (eval only)."""
import json, os, sys
sys.path.insert(0, '.')   # run from backend/: SEWA_LLM_MODE=record python -X utf8 eval/voice/live_dev.py
os.environ['SEWA_VOICE_AI'] = 'on'
from tests.test_voice import DEV
from app.portal import voice
from app.llm import client
orig = client.complete_json
raw_rows = {}
def spy(purpose, system, user, **kw):
    data, meta = orig(purpose, system, user, **kw)
    raw_rows['last'] = (data, meta)
    return data, meta
client.complete_json = spy
out = []
for text, want, forbid in DEV:
    t = voice.nfc(text)
    try:
        kept, dropped, red = voice._llm_chips(t)
        data, meta = raw_rows['last']
    except Exception as e:
        out.append({'text': text, 'error': repr(e)[:200]}); continue
    held = [c for c in kept if not voice._not_held(t, c)]
    strict_ok = all(voice.check_chip(t, c.model_dump(), strict=True) is not None for c in held)
    got = {(c.kind, c.value) for c in held}
    raw = [(r.get('kind'), r.get('value'), r.get('span')) for r in (data.get('chips') or []) if isinstance(r, dict)]
    out.append({'text': text, 'model': meta.get('model'), 'raw': len(raw), 'span_gate_dropped': dropped, 'negation_dropped': len(kept) - len(held),
                'strict_confirm_ok': strict_ok, 'want_hit': sorted(want & got), 'want_miss': sorted(want - got),
                'forbidden_present': sorted(forbid & got), 'extra': sorted(got - want),
                'raw_dropped_rows': [r for r in raw if not any(c.span.lower() == voice.nfc(str(r[2] or '')).strip().lower() for c in kept)]})
print(json.dumps(out, ensure_ascii=False, indent=1))
