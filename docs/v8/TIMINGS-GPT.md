# Stage-path timing on a GPT model (6 Dec 2026): PARTIAL, n=1 GPT, no Claude run, one machine

**Read this first.** The brief asked for 2 GPT + 2 Claude runs of `frontend/scripts/walk-stage.mjs`. Only **one GPT run completed**. **No Claude run was made**: the shared `_sewa_e2e.lock` was held by other sessions for long stretches, CPU was repeatedly above the 55% start gate, and the coordinator asked me to stop and report after run 1 so another session's phone-path gate could take the lock. So there is **no same-harness GPT-vs-Claude comparison and no median**. Every number below is one run on one laptop with other sessions loading the CPU (84% was reported during the run). Treat times as indicative, not as a benchmark.

## Setup
- Branch `bench/gpt-stage-walk`, rebased on `origin/main` a01e315 (Hindi copy pass; the walker runs the UI in English and asserts no Hindi text, so no script change was needed).
- Backend `uvicorn` on :8040, vite on :5195 (`--strictPort`), headless Chromium 1440x900 (walker unchanged in behaviour; the instrumented copy `docs/v8/gpt-walk/walk-timed.mjs` adds a per-step screenshot + page-text dump + offline-box check after each timed step, outside the timer).
- Env, process-only: `LLM_PROVIDER=openai OPENAI_BASE_URL=http://127.0.0.1:20128/v1 OPENAI_MODEL=cx/gpt-5.6-luna SEWA_LLM_MODE=record SEWA_PORTAL_LLM=1`, key from `NINEROUTER_API_KEY` (never written). `SEWA_DATA_DIR` = scratch dir (state + `llm_usage.jsonl`).
- Cache: `backend/data/llm_cache` was moved aside and replaced with an empty dir for the run (restored afterwards), so `record` mode had nothing to answer from at the start. In-run repeats of the same prompt still hit the cache, as on stage.
- Servers and node ran at BelowNormal, stopped by PID, lock released after the run.
- `cx/gpt-5.6-luna` is a stand-in; the organisers' model is unknown.

## Per-beat table (GPT run 1; seconds until the result is visible)
| Beat | GPT run 1 | GPT run 2 | Claude run 1 | Claude run 2 | Median | Notes |
|---|---|---|---|---|---|---|
| 0 notice bar | 1.3 | not run | not run | not run | n/a | reads "AI: live when the model answers" on every step |
| 1b Plan the crew | 0.4 | | | | | |
| 1c verdict | 0.1 | | | | | |
| 1d gap + recruit request | 6.7 | | | | | see note A |
| 1e dropout | 6.9 | | | | | see note A |
| 1f console extract (Hindi sample) | 1.9 | | | | | label "AI DRAFT gpt-5.6-luna, AI model answer (saved earlier)"; see note A |
| 1f2 Build crew | 0.4 | | | | | |
| 1g evidence: sample notes + draft | **9.9** | | | | | live; model call 8.7 s |
| 1h host confirms a card | 0.3 | | | | | |
| 1i ledger verify | 0.6 | | | | | |
| 2a profile + resume | **13.6** | | | | | live resume refinement call 12.5 s (SEWA_PORTAL_LLM=1) |
| 2b pathway: internship locked | 0.9 | | | | | |
| 2c what-if | 0.4 | | | | | |
| 2d host confirms 14 h | 1.0 | | | | | |
| 2e internship unlocked | 0.8 | | | | | |
| 3a /trust held postings | 0.2 | | | | | 2 badges, both "rules-only check" (seeded postings) |
| 4a issue passport | 0.6 | | | | | |
| 4b verify -> Valid | 0.2 | | | | | |
| 5a/5b mandate + Run overnight | 0.7 | | | | | |
| 5c tailored resume: truth gate | 0.1 | | | | | "Truth gate: PASS" |

Total 58.5 s machine-paced, 0 problems (no role banner, 404, raw "Failed to fetch", page error). Slowest beat: **2a profile + resume, 13.6 s**, then 1g (9.9 s).

Live model calls in the run (from `llm_usage.jsonl`, `docs/v8/gpt-walk/gpt-run1-llm_usage.jsonl`): `extract` 9.0 s (1360 in / 410 out tokens), `draft` 8.7 s (332 / 411), `portal_resume` 12.5 s (713 / 483). Only 3 live calls, because the other AI beats are cached or rules-only on this path.

**Note A (explained 6 Dec, see `docs/v8/AI-SOURCE-LABEL.md`).** The earlier call came from the story page `/`, which extracts the same Hindi sample brief on load (`frontend/src/Story.tsx`), not from beats 1d/1e; since that fix the badge on such a reuse reads "made a moment ago, reused". Original note, kept as written: The `extract` call (9.0 s) was logged before beat 1f's timer window, and 1f then showed "saved earlier" in 1.9 s. Beats 1d and 1e took 6.7 s and 6.9 s, far above the 0.5-1.6 s in `TIMINGS-LIVE.md`. My reading is that the first extract call was fired by an earlier step (1d/1e) and the 1f click hit that cached answer, but I did not trace the call chain, so treat this as a hypothesis. It does mean beats 1d/1e are slow on a cold cache, and that the "saved earlier" label can appear on a fresh run.

## Reference only: Claude numbers from an earlier, different harness
`docs/v8/TIMINGS-LIVE.md` (main e73810b, `cc/claude-sonnet-5-5`, `live.mjs`, GPU Chromium, quieter machine) measured: Hindi extract 4.3 s, evidence draft 5.1 s, interview questions 7.2 s, interview feedback 8.3 s, scam post 3.1 s. That is **not** a same-run comparison with the table above; step boundaries and load differ. The GPT per-call latency (8.7-12.5 s) looks roughly 2x those Claude figures, but this is one sample and I cannot claim it. `docs/v8/OPENAI-PATH.md` separately reports 3-11 s per call through 9Router on GPT.

## Beats that would feel slow on stage (over about 8 s), and mitigation
- **2a profile + resume (13.6 s)**: only because `SEWA_PORTAL_LLM=1` (set by `-Stage`) adds a live resume-refinement call. Mitigation: run `ops\prewarm.ps1` (cached answer, then it is near 0 s) and use the exact demo resume; talk-over line during the wait: what facts are read from the resume and that nothing is called verified without a host.
- **1g evidence draft (9.9 s)**: prewarmed by `prewarm.ps1` with the sample notes; if a judge changes the notes it is live, so talk over "the AI drafts, the host decides".
- **1d gap and 1e dropout (6.7/6.9 s)**: under 8 s but visibly slow; cause unconfirmed (note A).
- Not hit in this run (not in walk-stage): interview and voice beats (wave 2) were 7-8 s on Claude in TIMINGS-LIVE and would likely be longer on GPT.
- Prewarm only helps if the cache is warm for the **same model**: cache keys include the model name, so Claude's saved answers do not serve GPT.

## Output differences seen on screen (GPT, run 1)
- Beat 1f (Hindi sample, UI in English): roles extracted, source phrases kept in Hindi ("पोस्टर", "प्राथमिक उपचार"), questions for the organiser in English, confidence "Medium", most rows "Unresolved". No empty fields, no raw JSON, no offline box on any step.
- Beat 1g: cards are plain English sentences ("The notes say this person worked 5 hours as part of the team that completed its water and hygiene setup"), one card FLAGGED. Not scored against Claude wording.
- Beat 2a: facts list rendered normally (python, sql, communication, teamwork...).
- Judging wording quality needs a side-by-side with Claude, which I did not get.

## Bugs found
None in app code (nothing was changed). Observations only: (1) the "saved earlier" label on a first run with an empty cache (note A; since explained and relabelled, `docs/v8/AI-SOURCE-LABEL.md`); (2) `ops/start.ps1` loads `.env`, but my runs bypassed it, so I could not confirm `-Stage` behaviour on GPT.

## Not run
Second GPT run, both Claude runs, any median, wave-2 beats, `ops/start.ps1 -Stage`, phone/QR path, real `api.openai.com`.
