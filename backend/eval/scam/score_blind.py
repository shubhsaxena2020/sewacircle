import json, sys
from collections import Counter
from types import SimpleNamespace
sys.path.insert(0, '.')
from app.portal import scamshield
rows = [json.loads(l) for l in open(sys.argv[1], encoding='utf8') if l.strip()]
tp = fp = fn = tn = 0; wrong = []; sig = Counter()
for c in rows:
    pay = SimpleNamespace(kind=c['pay_kind'], amount_min=c['pay_min'], amount_max=c['pay_max'], period='month')
    o = SimpleNamespace(type=c['type'], title=c['title'], summary=c['summary'], keywords=[], pay=pay, duration_weeks=None, education_min='none')
    r = scamshield.scan(o); f = r['flagged']; s = c['label'] == 'scam'
    for g in r['signals']: sig[g['code']] += 1
    tp += f and s; fp += f and not s; fn += (not f) and s; tn += (not f) and not s
    if f != s: wrong.append((c['id'], c['label'], c['pattern'], [g['code'] for g in r['signals']], r.get('score')))
p = tp/(tp+fp) if tp+fp else 1.0; rc = tp/(tp+fn) if tp+fn else 1.0
print(json.dumps({'n': len(rows), 'tp': tp, 'fp': fp, 'fn': fn, 'tn': tn, 'precision': round(p,3), 'recall': round(rc,3), 'signals_fired': dict(sig)}, ensure_ascii=False))
for w in wrong: print('WRONG', w)
