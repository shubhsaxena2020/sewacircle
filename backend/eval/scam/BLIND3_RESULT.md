# Scam shield: blind test 3 (scored once, three ways). This is the CURRENT number.

**Set:** `blind3_cases.jsonl`, 30 synthetic postings (15 scam, 15 legit). They were written on 5 Dec 2026 by a fresh agent with no access to project files. 12 of the 30 are in Hindi (Devanagari) or Hinglish.

The scam families are new:
- reselling onboarding charges
- airport/hospital hiring with "medical + uniform charges"
- UPI collect-request / OTP fraud
- volunteer certificate + T-shirt fees
- casting portfolio charges
- task-wallet top-ups
- guaranteed placement against a "refundable bond"
- scholarship release charges
- fake schemes
- and others

The legit set includes hard negatives:
- a government notice with a pay level, a written exam and an exam fee paid on the official portal
- a high-paid job with interview rounds
- a disclosed course fee with a refund policy
- an NGO WhatsApp group alongside an official email
- an anti-fraud warning
- an apprenticeship, a gig job paid per order, and a Hindi internship

**Scored once** at commit 3119aac (branch fix/scam-kit), with `python -X utf8 eval/scam/score_blind3.py eval/scam/blind3_cases.jsonl` run from backend/. The raw output is in `blind3_score_output.txt`. All 30 cases got a model answer, from `cc/claude-sonnet-5-5` via 9Router. The answers are cached in `data/llm_cache/scam_review-*`, so a re-run replays them.

| mode | precision (95% Wilson) | recall (95% Wilson) | false-positive rate | TP/FP/FN/TN |
|---|---|---|---|---|
| rules only | 0.857 (0.49-0.97) | 0.400 (0.20-0.64) | 1/15 | 6/1/9/14 |
| AI only | 1.0 (0.80-1.0) | 1.0 (0.80-1.0) | 0/15 | 15/0/0/15 |
| **hybrid (as the app runs)** | **0.938 (0.72-0.99)** | **1.0 (0.80-1.0)** | 1/15 | 15/1/0/14 |

**What happened:**
- The rules missed 9 of the 15 scams. All 9 were paraphrases without the fee/deposit wording the rules know: UPI collect/OTP, "onboarding charge", "medical and uniform charges into the agent's account", portfolio shoot, task wallet, bond.
- The AI held all 9, each with a reason and a quote found verbatim in the posting.
- The hybrid's one false positive is d01, a government recruitment notice with a nominal exam fee paid on the official portal. The rules' `fee` signal fired and held it. The AI rated it 0.07, but by design the AI cannot release a rules hold, so an organiser must release it. That is the cost of the "AI only adds holds" rule.

**Caveats (quote these with the number):**
- n=30, all synthetic. The intervals are wide; recall 1.0 means "at least about 0.80" at 95%.
- **Same model family.** The set was written by a Claude model (Sonnet subagent), and the classifier is also Claude Sonnet. LLM-written scams are likely easier for an LLM to recognise than real-world posts, so the AI-only and hybrid numbers are probably optimistic. A set written by people, or by a different model family, would be a fairer test.
- The AI layer needs a live model. When none is available the app falls back to rules only, and the rules-only row above is the honest number for that case.
- Blind sets 1 (P 1.0 / R 0.933, at dd161f9) and 2 (P 0.846 / R 0.733, at 02757da) are history only, both rules-only.

**This set is now spent.** Do not tune on it or re-quote these numbers for a later version.
