# SevaSetu judge cheat sheet (one page)

Team Strangers, AI Kaushal, 8-9 Dec 2026 (Tue-Wed). All data is synthetic. Every number below was checked against the file named next to it on 6 Dec 2026. Say "synthetic" and the sample size every time. Caveats and long answers: `docs/v8/JUDGE-QA.md`.

## The 12 numbers to know by heart

| # | Number | Say it as | Source file |
|---|---|---|---|
| 1 | READY on **7/10** drives; nearest-skill **1/10**; careful organiser 7/10 | "As ready as a careful organiser, automatically. Nearest-skill matching is ready on 1 of 10." (n = 10, range 0.4 to 0.9) | `docs/EVAL_RESULTS.md` |
| 2 | Dropout robustness **0.760** vs **0.153** | "When people drop out, we stay ready 76 percent of the time; nearest-skill 15." | `docs/EVAL_RESULTS.md` |
| 3 | precision@10 **0.6375** DEV / **0.6571** BLIND | "A proxy score on 24 synthetic profiles, ceiling about 0.70; not a user result." 0 ineligible shown as open | `docs/EVAL_RESULTS.md`, `backend/eval/portal/results/round-3.md` |
| 4 | Fabricated resume lines: **0/157** DEV (5 Dec; **0/162** on the 6 Dec re-run of the current app), **0/80** BLIND with the gate; naive LLM prompt **32.0%** (57/178) and **37.4%** (64/171) | "A naive rewrite invents something in about a third of lines; our gate path, none in the sample." Zero means none in this sample | `backend/eval/portal/results/tailor-2026-12-05.md`; 162: `docs/v8/OPENAI-PATH.md` row "Truth gate" |
| 5 | Scam shield hybrid **recall 1.0** on both blind sets of 30 | "Held every scam on both sets. n = 30, wide range, LLM-written." | `backend/eval/scam/BLIND3_RESULT.md`, `BLIND4_RESULT.md` |
| 6 | Scam hybrid precision **0.938** (set 3) / **1.0** (set 4) | "One false hold: a real government notice with a small exam fee. A person releases it." | same two files |
| 7 | Rules-only scam recall **0.40** (set 3) / **0.80** (set 4) | "With no model the rules alone catch 40 to 80 percent. The AI layer matters, and we say so." | same two files |
| 8 | **Rs 13.9** per demo journey (median of 3 live runs: 13.58, 13.89, 13.96; 12 model calls) | "About 14 rupees of model use for a full journey at list price. Not a deployment quote." | `docs/v8/COST.md` |
| 9 | **1532** tests run (1533 collected, 1 skipped) | "Backend tests run with no network." | measured 6 Dec with `pytest --collect-only` in `backend/`; see flag below |
| 10 | Fresh clone to green stage check about **4 min** (235 s) cold | "From a fresh clone to a green check in about four minutes on one laptop." | `docs/v8/REHEARSAL.md` |
| 11 | Role extraction from 30 briefs: recall **1.00**, precision **1.00** | "Perfect on an easy, team-written set. Not a claim about real briefs." | `PROJECT_REPORT.md` line 53, `docs/extraction_claude_sonnet_5_5.json` |
| 12 | Hindi brief to editable roles in **4.3 s** live | "A Hindi brief becomes roles in about four seconds, each tied to the words it came from." | `docs/v8/TIMINGS-LIVE.md` row 7 |

Also ready if asked: on a GPT model (`cx/gpt-5.6-luna`, 6 Dec) the same checks gave extraction 1.0/1.0, scam hybrid recall 1.0 on both sets, truth gate 0/162 DEV and 0/80 BLIND, naive prompt 38.9%/43.9% fabricated (`docs/v8/OPENAI-PATH.md`; the real api.openai.com key and GPT cost are not measured); nDCG@10 0.9632 / 0.9594 (`docs/EVAL_RESULTS.md`); Plan the crew 0.5 s live (`TIMINGS-LIVE.md` row 2); local 7B model recall 0.932, Hindi 0.87 (`docs/LOCAL_MODEL_RESULTS.md`).

## Flags: where a number needed care (6 Dec)

- **#9, 1532 tests:** no committed file states it. The last committed full run is **1403 passed, 1 skipped** (`docs/v8/REHEARSAL.md`, 5 Dec), and `docs/v8/ARCHITECTURE.md` still says "about 960". `pytest --collect-only` on this branch on 6 Dec collected 1533, so 1532 is that minus the 1 skipped, and was not a full run. Say "about 1,500 backend tests". Re-run the full suite and update REHEARSAL.md before quoting an exact number.
- **#8, Rs 13.9:** `docs/v8/COST.md` line 3 still says "about Rs 13.6 (n=1)". The same file's later table gives the median of 3 as 13.89 (13.58 is run 1). Use 13.89; line 3 is stale.
- **#7, rules-only recall 0.40:** after the 5 Dec red-team rule additions, rules alone re-scored 0.47 on set 3 (set 4 unchanged); those sets are no longer blind for that change. We quote 0.40 / 0.80 as the conservative figures (`JUDGE-QA.md` section N).
- No other number disagreed with its source file.

## The 5 must-say lines (from `docs/v8/DEMO-SCRIPT.md`)

1. "READY means every essential role is filled and every critical role has a standby." (Beat 1c)
2. "Only a host can confirm. Nothing is called verified without one." (Beat 1h)
3. "On two blind sets of 30 synthetic postings each, the rules plus AI hybrid held every scam. Rules alone caught 40 percent on the first set and 80 percent on the second. So the AI layer matters, and when no model is reachable we fall back to rules and say so." (Beat 3)
4. "AI reads and drafts. A solver decides. A person approves." (Beat 6)
5. "All data is synthetic and we are not affiliated with MY Bharat, the UP government or IIIT Lucknow." (Beat 6)

Never cut (DEMO-SCRIPT cut list): READY / NOT READY, drop a volunteer, "synthetic", the scam-shield caveat.

## If you do not know

Say "not measured". Not measured: real users, field impact, time saved for an organiser, real-world scam recall, a non-Claude judge, the OpenAI model's fabrication rate, anything at district scale (`JUDGE-QA.md` section E).
