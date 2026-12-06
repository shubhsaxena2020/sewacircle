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
| 8 | **Rs 13.9** per demo journey on Claude Sonnet 5.5 (median of 3 live runs: 13.58, 13.89, 13.96; 12 model calls) | "About 14 rupees of model use (Claude Sonnet 5.5) for a full journey at list price. Not a deployment quote." | `docs/v8/COST.md` |
| 9 | **1559** backend tests passed, 1 skipped (full run, combo-5 gate) | "About fifteen hundred backend tests, run with no network." | `docs/v8/REHEARSAL.md`, "Full test run, 6 Dec" |
| 10 | Fresh clone to green stage check about **4 min** (235 s) cold | "From a fresh clone to a green check in about four minutes on one laptop." | `docs/v8/REHEARSAL.md` |
| 11 | Role extraction from 30 briefs: recall **1.00**, precision **1.00** | "Perfect on an easy, team-written set. Not a claim about real briefs." | `PROJECT_REPORT.md` line 53, `docs/extraction_claude_sonnet_5_5.json` |
| 12 | Hindi brief to editable roles in **4.3 s** live | "A Hindi brief becomes roles in about four seconds, each tied to the words it came from. No native Hindi review yet." | `docs/v8/TIMINGS-LIVE.md` row 7 (Claude). GPT stand-in: 3.95 s median per call, 9.0 s on a cold stage walk (`OPENAI-PATH.md`, `TIMINGS-GPT.md`) |

Also ready if asked: on a GPT model (`cx/gpt-5.6-luna`, 6 Dec) the same checks gave extraction 1.0/1.0, scam hybrid recall 1.0 on both sets, truth gate 0/162 DEV and 0/80 BLIND, naive prompt 38.9%/43.9% fabricated (`docs/v8/OPENAI-PATH.md`; the real api.openai.com key is not tested; GPT cost is an estimate only, about Rs 1.4 to 1.6 per journey on `gpt-5.6-luna`, an ESTIMATE, `docs/v8/COST-GPT.md`, not a measured journey); nDCG@10 0.9632 / 0.9594 (`docs/EVAL_RESULTS.md`); Plan the crew 0.5 s live (`TIMINGS-LIVE.md` row 2); local 7B model recall 0.932, Hindi 0.87 (`docs/LOCAL_MODEL_RESULTS.md`).

## Flags: where a number needed care (6 Dec)

- **#9, test count:** fixed 6 Dec. The latest full run (combo-5 gate, `main` d1b7db2) gave 1559 passed, 1 skipped, recorded in `docs/v8/REHEARSAL.md`; `docs/HACKDAY.md` and `README.md` quote the same. The count will rise when more tests merge; re-run before quoting a new number.
- **#8, Rs 13.9:** `docs/v8/COST.md` now says 13.9 (median of 3, 13.89) in its first line; its first per-flow table is run 1 (13.58, 31,411 / 8,308 tokens). Use 13.89.
- **#7, rules-only recall 0.40:** after the 5 Dec red-team rule additions, rules alone re-scored 0.47 on set 3 (set 4 unchanged); those sets are no longer blind for that change. We quote 0.40 / 0.80 as the conservative figures (`JUDGE-QA.md` section N).
- No other number disagreed with its source file.

## The 5 must-say lines (from `docs/v8/DEMO-SCRIPT.md`)

1. "READY means every essential role is filled and every critical role has a standby." (Beat 1c)
2. "Only a host can confirm. Nothing is called verified without one." (Beat 1h)
3. "On two blind sets of 30 synthetic postings each, the rules plus AI hybrid held every scam. Rules alone caught 40 percent on the first set and 80 percent on the second. So the AI layer matters, and when no model is reachable we fall back to rules and say so." (Beat 3)
4. "AI reads and drafts. A solver decides. A person approves." (Beat 6)
5. "All data is synthetic and we are not affiliated with MY Bharat, the UP government or IIIT Lucknow." (Beat 6)

Never cut (DEMO-SCRIPT cut list): READY / NOT READY, drop a volunteer, "synthetic", the scam-shield caveat.

## Say plainly

- DPDP: not yet; a tick box, no verified parent.
- Who pays: not decided.
- MY Bharat: no integration, not affiliated.
- Hindi: no native review yet.
- Offline: needs our server; rules fallback when the model is down.
- Bias: not measured by group (gender, caste, district, language).
- What is real: the code, solver, ledger, evals and live model calls. The data is synthetic.

## If you do not know

Say "not measured". Not measured: real users, field impact, time saved for an organiser, real-world scam recall, a non-Claude judge, the fabrication rate on the organisers' actual OpenAI model (only the stand-in `gpt-5.6-luna` was run), anything at district scale (`JUDGE-QA.md` section E).

Not built: real login, a verified guardian, a durable database, a real phone QR scan (`README.md:96-99`, `docs/v8/ONE-PAGER.md:37`).
