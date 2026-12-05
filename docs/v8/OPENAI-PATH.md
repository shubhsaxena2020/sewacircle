# OpenAI provider path: measured on a GPT model (6 Dec 2026)

Everything here is synthetic data. Claude numbers are the ones already in `docs/EVAL_RESULTS.md`, `backend/eval/scam/BLIND*_RESULT.md` and `docs/extraction_claude_sonnet_5_5.json`.

## What was run
- Provider: the shipped `LLM_PROVIDER=openai` path in `backend/app/llm/client.py` (`max_completion_tokens`, no `temperature`, `stream:false`), pointed at the local 9Router gateway (`http://127.0.0.1:20128/v1`, OpenAI-style `/chat/completions`).
- Model: `cx/gpt-5.6-luna` (a GPT-5.6 "luna" tier model; 9Router also lists sol/terra/astra). The organisers' real model name is unknown, so this is a stand-in.
- Env (process only, nothing committed): `LLM_PROVIDER=openai OPENAI_API_KEY=<gateway key> OPENAI_BASE_URL=http://127.0.0.1:20128/v1 OPENAI_MODEL=cx/gpt-5.6-luna SEWA_LLM_MODE=live` (`record` for the tailor eval and the stage walk).
- Not run in this first pass: the browser walker `frontend/scripts/walk-stage.mjs` (no `frontend/node_modules` in this worktree; a later run on `bench/gpt-stage-walk` did walk it, see `docs/v8/TIMINGS-GPT.md`). Instead the API behind every AI beat was exercised with `ops/prewarm.ps1 -LiveProbe` against a backend on port 8011.

## Results: GPT vs Claude
| Eval | Claude Sonnet 5.5 | `cx/gpt-5.6-luna` |
|---|---|---|
| Hindi/English/Hinglish role extraction, 30 briefs (role recall / precision / count exact) | 1.0 / 1.0 / 1.0 (hi 12, en 10, hinglish 8, all 1.0) | 1.0 / 1.0 / 1.0, 0 failures, median 3.95 s per call |
| Scam shield, blind set 3 (30 cases): hybrid precision / recall | 0.938 / 1.0 (AI alone 1.0 / 1.0, rules recall 0.40) | 0.938 / 1.0 (AI alone 1.0 / 1.0, rules recall 0.467) |
| Scam shield, blind set 4 (30 cases): hybrid precision / recall | 1.0 / 1.0 (AI alone 1.0 / 1.0, rules recall 0.80) | 1.0 / 1.0 (AI alone 1.0 / 1.0, rules recall 0.80) |
| Truth gate, rules path A (no model) | 0/157 DEV, 0/80 BLIND fabricated lines | 0/162 DEV, 0/80 BLIND (a different DEV line count than 157; the rules path does not call a model, the app changed since 5 Dec) |
| LLM tailoring B (prompt only, before gate), 12+12 pairs | 0/54 DEV, 0/56 BLIND | 0/51 DEV, 0/50 BLIND |
| LLM tailoring C (after gate) | 0/52 DEV, 0/51 BLIND; gate rejected 2 and 5 lines | 0/51 DEV, 0/50 BLIND; gate rejected 0 lines, 0 resumes held |
| Unguarded naive prompt D (shows why the gate exists) | 32.0% DEV, 37.4% BLIND lines fabricated | 38.9% DEV, 43.9% BLIND, 100% of resumes |
| Stage API walk (`prewarm -LiveProbe`) | not re-run here | 20 calls, 0 failed, 0 without an AI answer; scam self-test `rules + AI check`, held; live probe `ai_source=live`; per-call 3-11 s (first call 23 s) |

Notes: scam sets are 30 cases each (15 scam, 15 legit); the one hybrid false positive on set 3 (`d01`, a legit notice with a fee) comes from the rules, as with Claude. The two models do not produce the same wording or the same number of body lines (GPT 51/50 lines vs Claude 54/56), so "0 fabricated" holds on these samples only; a zero over ~100 lines is an upper bound near 3%.

## What broke and how it was fixed
- The OpenAI request/response path needed no change: `max_completion_tokens`, no `temperature`, JSON parsing from plain content, usage tokens (`prompt_tokens`/`completion_tokens`) all worked on a reasoning-tier GPT model at the 3000-token cap, and no `response_format` is needed.
- One bug, not provider-specific: `backend/eval/portal/run_tailor_eval.py` crashed (`TypeError: unhashable type: 'list'`) on any live run, because `tailor._llm_body` now returns `(body, ai_source)` since commit 9484ff8 and the harness did not unpack it. It was hidden because the 5 Dec run was replayed from cache. Fixed (`body, _src = ...`), test `test_harness_unpacks_llm_body_pair` in `backend/tests/test_tailor_eval.py`. The app code (`client.py`) is untouched.

## Exact `.env` lines for the organisers' key on the day
```
SEWA_LLM_MODE=record
LLM_PROVIDER=openai
OPENAI_API_KEY=<key they give>
OPENAI_MODEL=<model name from their list>
OPENAI_BASE_URL=                 # empty = https://api.openai.com/v1 (set only for Azure/proxy)
OPENAI_FALLBACK_MODELS=          # optional second model
SEWA_PORTAL_LLM=1
```
Then follow `docs/v8/FIRST-LIVE-CALL.md`. Answers are cached per model, so the Claude saved answers stay valid when you switch back.

## Still differs or not measured
- Real `api.openai.com`: not measured (no key). 9Router is OpenAI-compatible but is not OpenAI: a stricter parameter check (e.g. an older model rejecting `max_completion_tokens`, or `developer`-role handling) would only show with the real key.
- The organisers' model name and whether it is a reasoning model: unknown. `cx/gpt-5.6-luna` finished within the 3000-token cap on every call here (0 empty-content errors); a heavier reasoning model could still hit the cap.
- Cost per journey in rupees on GPT: **estimated, not measured**: about Rs 1.4 to 1.6 on `gpt-5.6-luna` (Rs 0.6 to 38 across other listed models), from 2 flows with GPT token counts and 4 with Claude counts as a stand-in (`docs/v8/COST-GPT.md`). The organisers' model price is unknown. `docs/v8/COST.md` is the measured Claude figure.
- Hindi voice-chip quality, interview question quality and resume-refinement wording on GPT: only checked as "answered and parsed", not scored by a human or a rubric.
- Browser walk on GPT: one partial run only (instrumented copy of `walk-stage.mjs`, 58.5 s machine-paced, 0 problems; no Claude run beside it: `docs/v8/TIMINGS-GPT.md`). Phone/QR path on GPT: not run.
- Latency: 3-11 s per call through 9Router; a Claude comparison on the same machine was not re-timed.

## Reproduce (from `backend/`, venv at `..\.venv`)
```
$env:LLM_PROVIDER='openai'; $env:OPENAI_API_KEY=$env:NINEROUTER_API_KEY; $env:OPENAI_BASE_URL='http://127.0.0.1:20128/v1'; $env:OPENAI_MODEL='cx/gpt-5.6-luna'; $env:SEWA_LLM_MODE='record'
python -X utf8 -m eval.extraction.run --model cx/gpt-5.6-luna --out ../docs/extraction_gpt_5_6_luna.json
python -X utf8 eval/scam/score_blind3.py eval/scam/blind3_cases.jsonl     # and blind4_cases.jsonl
python -X utf8 -m eval.portal.run_tailor_eval --no-write
# stage API walk: start the backend on a free port, then
python -m uvicorn app.main:app --port 8011      # separate window
powershell -ExecutionPolicy Bypass -File ..\ops\prewarm.ps1 -Api http://127.0.0.1:8011 -LiveProbe
```
Raw outputs: `docs/v8/openai-eval/`, `docs/extraction_gpt_5_6_luna.json`.
