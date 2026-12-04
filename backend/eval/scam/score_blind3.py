"""Score a blind scam set three ways: rules-only, AI-only, hybrid (rules OR AI hold, as the app does).

Run from backend/: python -X utf8 eval/scam/score_blind3.py <cases.jsonl>
The AI layer needs a live model (SEWA_LLM_MODE=record, the default); answers are cached in data/llm_cache (purpose
scam_review), so a re-run replays them. A case where the model did not answer counts as "not held by AI" and is listed.
"""
import json, os, sys
from math import sqrt
from types import SimpleNamespace
sys.path.insert(0, '.')
os.environ.setdefault('SEWA_SCAM_AI', 'on')
from app.portal import scamai, scamshield


def wilson(k, n, z=1.96):
    if not n:
        return None
    p = k / n; d = 1 + z * z / n; c = (p + z * z / (2 * n)) / d; h = z * sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(c - h, 3), round(c + h, 3)]


def summary(name, pairs):
    tp = sum(f and s for f, s in pairs); fp = sum(f and not s for f, s in pairs)
    fn = sum((not f) and s for f, s in pairs); tn = sum((not f) and not s for f, s in pairs)
    return {'mode': name, 'n': len(pairs), 'tp': tp, 'fp': fp, 'fn': fn, 'tn': tn,
            'precision': round(tp / (tp + fp), 3) if tp + fp else None, 'precision_ci95': wilson(tp, tp + fp),
            'recall': round(tp / (tp + fn), 3) if tp + fn else None, 'recall_ci95': wilson(tp, tp + fn),
            'fpr': round(fp / (fp + tn), 3) if fp + tn else None, 'fpr_ci95': wilson(fp, fp + tn)}


rows = [json.loads(l) for l in open(sys.argv[1], encoding='utf8') if l.strip()]
out = {'rules': [], 'ai': [], 'hybrid': []}; detail = []
for c in rows:
    pay = SimpleNamespace(kind=c['pay_kind'], amount_min=c['pay_min'], amount_max=c['pay_max'], period='month')
    o = SimpleNamespace(id=c['id'], type=c['type'], title=c['title'], summary=c['summary'], keywords=[], pay=pay,
                        duration_weeks=None, education_min=c.get('education_min', 'none'))
    r = scamshield.scan(o); ai = scamai.review(o); s = c['label'] == 'scam'
    rf, af = r['flagged'], bool(ai.get('holds'))
    out['rules'].append((rf, s)); out['ai'].append((af, s)); out['hybrid'].append((rf or af, s))
    detail.append({'id': c['id'], 'label': c['label'], 'rules': [g['code'] for g in r['signals']], 'rules_held': rf,
                   'ai_status': ai.get('status'), 'ai_likelihood': ai.get('scam_likelihood'), 'ai_quote_found': ai.get('quote_found'),
                   'ai_held': af, 'ai_reason': ai.get('reason'), 'ai_model': ai.get('model')})
for k in ('rules', 'ai', 'hybrid'):
    print(json.dumps(summary(k, out[k]), ensure_ascii=False))
print(json.dumps({'ai_not_answered': [d['id'] for d in detail if d['ai_status'] != 'checked'],
                  'models': sorted({d['ai_model'] for d in detail if d['ai_model']})}))
for d in detail:
    if (d['rules_held'] or d['ai_held']) != (d['label'] == 'scam') or d['rules_held'] != d['ai_held']:
        print('CASE', json.dumps(d, ensure_ascii=False))
