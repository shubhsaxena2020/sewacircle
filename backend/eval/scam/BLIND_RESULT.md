# Scam shield: blind test (scored once)

> **Superseded (5 Dec 2026):** 14 of 15 / 0 of 15 is the *pre-fix* blind result at dd161f9 (on main as ad2685b). The current blind number is in `BLIND2_RESULT.md`: P 0.846, R 0.733 at 02757da.

**Set:** `blind_cases.jsonl`, 30 synthetic postings (15 scam, 15 legit). They were written on 5 Dec 2026 by a separate agent that was instructed not to open any project file, so it never saw the detector or `cases.jsonl`. The scam patterns model common Indian fake-job and fake-internship tactics: fees, deposits, kit/ID charges, work from home at ₹40-60k, Telegram/WhatsApp-only contact, "selected without interview", fake schemes, urgency, task scams, and Hinglish or Devanagari text. The legit set includes hard negatives: "no registration fee" wording, an honestly disclosed course fee, a small disclosed workshop fee, an NGO WhatsApp group alongside an official email, and a ₹35k skilled job.

**Scored once** against `app/portal/scamshield.py` at commit dd161f9, with `python -X utf8 eval/scam/score_blind.py eval/scam/blind_cases.jsonl` (run from backend/):

| | |
|---|---|
| Precision | **1.0** (0 of 15 legit postings flagged, hard negatives included) |
| Recall | **0.933** (14 of 15 scams held) |
| Confusion | TP 14, FP 0, FN 1, TN 15 |
| Signals fired | fee 10, too_good 5, whatsapp_only 4, urgency_pressure 2 |

**Missed:** b09, "Marketing Internship with Guaranteed Placement": *"Candidates must buy the training kit and ID card for Rs 2,500, which is fully refundable after joining. Only 10 seats left, pay today…"*. Only urgency fired (score 20, below the hold threshold of 40). The fee patterns cover "kit charges" but not "buy the … kit … for Rs N".

**Limits:**
- 30 cases is small. The approximate 95% Wilson intervals are recall 0.70-0.99 and precision 0.80-1.0.
- All postings are synthetic.

**This set is now spent.** It was read after scoring, so any detector change made in response to b09 must be measured on a NEW blind set. Do not re-quote 0.933 as the score of a later version.

The earlier `cases.jsonl` result (P = R = 1.0) is NOT blind: that set was written alongside the detector, which was tuned on it twice.
