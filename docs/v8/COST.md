# Model cost per demo journey

**Answer:** about **₹13.9** for one run of the demo path with every AI step live (median of 3 runs, range ₹13.58 to ₹13.96; table below). Anthropic list price for Claude Sonnet 5.5 as of 5 Dec 2026, USD/INR 93.0431 (RBI reference rate, 4 Dec 2026).

The usage log holds no personal data, so erase has nothing to delete there.

## Per-flow table (measured)

| Flow (`purpose`) | Live calls | Input tokens | Output tokens | ₹ |
|---|---|---|---|---|
| extract (roles from a brief) | 2 | 6,042 | 894 | 1.96 |
| draft (contribution cards) | 1 | 2,509 | 483 | 0.92 |
| voice_profile | 1 | 2,455 | 203 | 0.65 |
| interview_questions | 6 | 15,616 | 5,819 | 8.32 |
| interview_feedback | 1 | 2,370 | 729 | 1.12 |
| scam_review | 1 | 2,419 | 180 | 0.62 |
| **Total** | **12** | **31,411** | **8,308** | **13.58** |

Flows with no model call: resume parse, pathway match, schemes, team-up, passport, agent tailoring (rules only). The stage-path flows (extract, draft, scam_review) are ₹3.49 of the total; voice profile and mock interview are the wave-2 steps the demo script does not mention.

## Method

- Run: `docs/v8/dryrun/live.mjs` (same harness as `TIMINGS-LIVE.md`), real FastAPI backend (port 8213) and vite dev server (5413), headless Chromium, `SEWA_LLM_MODE=live` so no answer came from cache, scratch `SEWA_DATA_DIR`, 9Router at 127.0.0.1:20128, model `cc/claude-sonnet-5-5` (health endpoint confirmed). 37 of 38 steps passed; the one failure is the known "held fabricated resume" step, which has no model call.
- Tokens come from the `usage` field of each provider response (`backend/app/llm/client.py`, OpenAI-style `prompt_tokens`/`completion_tokens` or Anthropic-style `input_tokens`/`output_tokens`). One JSON line per live call goes to `$SEWA_DATA_DIR/llm_usage.jsonl` with only: timestamp, flow, model, input_tokens, output_tokens, cached, latency_ms. Cache hits are not logged (they cost nothing); their `meta` reports 0 tokens. Nothing is logged if `SEWA_DATA_DIR` is unset. Note `POST /api/demo/reset` archives every file in the data dir, the usage log included.
- Report: `python ops/cost_report.py <llm_usage.jsonl> --in-usd-per-mtok 2 --out-usd-per-mtok 10 --usd-inr 93.0431`.
- Price: Claude Sonnet 5.5 base input $2 / MTok, output $10 / MTok, read 5 Dec 2026 from https://platform.claude.com/docs/en/about-claude/pricing (docs.claude.com redirects there). Exchange rate: RBI reference rate 93.0431 INR per USD, 1:00 pm 4 Dec 2026, read from https://www.rbi.org.in/ home page (FBIL source).
- Cost = (input tokens x 2 + output tokens x 10) / 1,000,000 x 93.0431. Total: $0.0628 + $0.0831 = $0.1459 = ₹13.58.

## Caveats

- The per-flow table above is one run (n=1, ₹13.58). The n=3 re-measure at the bottom gives a median of ₹13.89 (range 13.58 to 13.96), which is the headline figure.
- List price, not what we pay. 9Router fronts a subscription and has no per-token price; no cache-read or batch discount applied.
- Cached answers cost nothing. In record mode (the stage setting) repeated prompts are free.
- Verified cause of the repeats (replayed offline in `backend/tests/test_interview_precompute_dedupe.py`, no model): the 6 `interview_questions` calls are 3 polished at resume upload (zero-hour record) + 1 more when the voice chips reorder the top 3 + up to 3 re-polished after the host confirms 14 hours (2 in these runs, so 3 + 1 + 2 = 6; the test allows at most 3) (the verified record is part of the question text, so the cache key changes by design). No card is polished twice for the same record. They are not StrictMode repeats. The 2 `extract` calls are the Story page, which extracts the task-01 brief on load, and the Console 'Extract roles' click on the same brief; live mode bypasses the cache, so both reach the model (in record/replay the second is a cache hit). No code change: the precompute after hours is what keeps the first interview open fast for the new record. If the 3 calls after hours were dropped for this script (the demo never opens an interview after beat 2d) the interview_questions line (₹8.32) would drop by roughly the share of those calls (about half, estimated from the 6-call average, not measured), at the price of a 6 s wait if someone does. Not measured live (n=1 stays ₹13.6).
- Decision (5 Dec): keep it. The after-hours precompute is a tunable trade-off; dropping it saves ~half the interview cost (estimate) at the price of a ~6 s first open. Fast interviews are worth more than about ₹4 per demo journey.
- Decision (5 Dec): the double extract stays too. Live mode skipping the saved cache is intentional (it proves the model answers now); in record/replay the second read costs nothing.
- A real user's journey will differ (longer resume, more answers, more postings). Failed and retried calls that returned no usage are not counted.
- The 4 expected page problems and the 1 failed step in the run are the same as in `TIMINGS-LIVE.md`.

## Re-measure, 5 Dec 2026 (later, branch `feat/interview-fast`): n=3 live journeys

Same method as above (live.mjs, `SEWA_LLM_MODE=live`, scratch `SEWA_DATA_DIR` per journey, `ops/cost_report.py`, $2 / $10 per MTok, 93.0431), run on the code that stages the interview open (phase 1 rules, phase 2 polish). Four journeys were run; the first is excluded because a failed first launch left a stale run in its data directory (25 calls, 3 failed steps), so it does not describe one journey. Valid: journeys 2, 3, 4.

| Journey | Live calls | Input tokens | Output tokens | interview_questions calls | ₹ total |
|---|---|---|---|---|---|
| 2 | 12 | 31,433 | 8,714 | 6 | 13.96 |
| 3 | 12 | 31,429 | 8,643 | 6 | 13.89 |
| 4 | 12 | 31,433 | 8,313 | 6 | 13.58 |
| **Median (n=3)** | 12 | 31,433 | 8,643 | 6 | **13.89** (range 13.58 to 13.96) |

The previous n=1 figure (₹13.58) sits inside this range. Staging the open does not change the cost: phase 1 never calls the model, phase 2 is the same single `interview_questions` call as before (still 6 per journey: 3 at resume upload, 1 reorder, after-hours re-polish; see the verdict above). Each journey had 1 failed step (the known held-fabricated-resume step, no model call).

Precompute duplicate re-check (5 Dec): `backend/tests/test_interview_precompute_dedupe.py` passes and the code agrees: `_pre_key` is the hash of the exact model input (model, posting text, every draft question text), `precompute_questions` skips a key that is stored, running or recently failed, and `polish_questions` (the open and phase 2) waits for a running precompute of the same key instead of calling the model. Nothing is polished twice for the same (youth, posting, record state); the 6 calls are 6 distinct inputs. The staged open adds no model call (phase 1 only peeks at the in-memory store).
