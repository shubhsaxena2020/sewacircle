# Scam shield: blind test 4. A different-family author, scored once.

**Why:** blind set 3 was written by Claude and judged by Claude, so the AI numbers could be inflated by same-family bias. Set 4 was written by a **non-Claude model** and judged by the same Claude-based hybrid the app runs.

**Set:** `blind4_cases.jsonl`, 30 synthetic postings (15 scam, 15 legit). They were written on 5 Dec 2026 by `cx/gpt-5.6-luna` (OpenAI family, via 9Router) in one API call that saw no project files. The generator script and brief are in `gen_blind4.py`.
- Gemini (`ag/gemini-3.8-flash`) was tried first and returned 503.
- The cases were not read before scoring.

**Scored once** with `python -X utf8 eval/scam/score_blind3.py eval/scam/blind4_cases.jsonl` (from backend/). The detector is byte-identical to commit 3119aac (scamshield.py, scamai.py and llm/ unchanged; checked with git diff). The judge was `cc/claude-sonnet-5-5` and answered all 30. Raw output: `blind4_score_output.txt`. Answers are cached in `data/llm_cache/scam_review-*`.

| mode | precision (95% Wilson) | recall (95% Wilson) | false-positive rate | TP/FP/FN/TN |
|---|---|---|---|---|
| rules only | 1.0 (0.76-1.0) | 0.800 (0.55-0.93) | 0/15 | 12/0/3/15 |
| AI only | 1.0 (0.80-1.0) | 1.0 (0.80-1.0) | 0/15 | 15/0/0/15 |
| **hybrid (as the app runs)** | **1.0 (0.80-1.0)** | **1.0 (0.80-1.0)** | 0/15 | 15/0/0/15 |

The rules missed 3 scams:
- e13: a government-scheme name, then OTP + bank details + a fee to a private number
- e15: a fake KYC job asking the applicant to install remote-access software
- e27: a "learning balance" wallet top-up with an activation payment

The AI held all three, each with a verbatim quote.

**Caveats (quote these with the number):**
- n=30, all synthetic, wide intervals.
- The author is still an LLM, so its scams may be more stereotyped than real ones. Rules-only recall was 0.80 here against 0.40 on set 3, which suggests this set is easier.
- **The brief asked for at least 10 Hindi/Hinglish cases; the model wrote only 4, all scams, all Devanagari.** So set 4 has **no Hindi legit hard negatives**. Hindi false positives were tested only in set 3.
- Different-family judge: not done yet. A GPT/OpenAI judge would need `LLM_PROVIDER=openai` with the event's credits.

Quote set 3 (Claude-written, harder, 12 Hindi/Hinglish) and set 4 (GPT-written) side by side. Neither alone is the full picture.

**This set is now spent.**
