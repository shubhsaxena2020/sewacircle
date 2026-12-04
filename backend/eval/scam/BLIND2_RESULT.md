# Scam shield: blind test 2 (scored once). Superseded by BLIND3_RESULT.md; history only.

**Set:** `blind2_cases.jsonl`, 30 synthetic postings (15 scam, 15 legit). They were written on 5 Dec 2026 by a fresh agent that was given no project files, so it never saw the detector, `cases.jsonl` or blind set 1.

The scam families are:
- Telegram like/subscribe task scams
- rejected-work penalty demands
- "data entry ₹25-35k/month, 2 hrs a day"
- fake Railway / India Post / ministry recruitment
- advance-fee placement agencies
- joining-kit packing jobs
- MLM token money
- fellowship acceptance fees
- crypto

The legit set includes hard negatives: an official recruitment notice that warns against touts, a well-paid tech job, and honestly disclosed fees.

**Scored once** against `app/portal/scamshield.py` at commit 02757da (branch fix/scam-kit, after the blind-set-1 b09 fix), with `python -X utf8 eval/scam/score_blind.py eval/scam/blind2_cases.jsonl` (run from backend/):

| | |
|---|---|
| Precision | **0.846** (11 of 13 flagged were scams; 95% Wilson 0.58-0.96) |
| Recall | **0.733** (11 of 15 scams held; 95% Wilson 0.48-0.89) |
| False-positive rate | 2 of 15 legit postings held (95% Wilson 0.04-0.38) |
| Confusion | TP 11, FP 2, FN 4, TN 13 |
| Signals fired | fee 7, too_good 6 |

**Misses (FN):**
- c01: Telegram like-video task scam. There is no fee and the Telegram contact is not phrased as "only".
- c05: data-entry job, "pay a small amount for ID card and software activation". No rupee figure is stated.
- c07: Devanagari rejected-work notice demanding licence-renewal and penalty money.
- c17: packing job, "material will be couriered after you purchase the joining kit". No amount is stated.

**False positives (FP):**
- c10: state recruitment notice, pay level 4 (Rs 25,500-81,100), with "no fee at any stage, beware of agents".
- c14: Go backend engineer, Rs 40-70k, with a 4-round interview process.

Both were held on `too_good` alone (score 40), meaning the pay ceiling crossed the threshold. The rule ignores the presence of a real selection process or an experience requirement.

**Limits:**
- n=30, and all postings are synthetic.
- The intervals are wide. Blind set 1's 0.933 / 1.0 and this set's 0.733 / 0.846 overlap, so neither number is precise.

**This set is now spent.** Any change made in response to the cases above must be measured on a NEW blind set (blind set 3). Do not re-quote these numbers for a later version.
