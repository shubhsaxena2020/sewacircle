# Venue-failure drill: model unreachable, and no internet at all

Run 5 Dec 2026 on the main laptop (headless Chromium, real backend + real vite, no `?mock=1`), branch `ops/offline-drill`. Script: `frontend/scripts/e2e-offline-drill.mjs` (own ports API 8193 / web 5393, never 8010/5173). Raw numbers: `docs/v8/offline-drill-results.json`. Nothing outside the test processes was changed: no network settings, firewall, hosts file, adapters or proxies.

- **Scenario A, model unreachable.** Backend in `SEWA_LLM_MODE=record` with `SEWA_LLM_BASE_URL=http://127.0.0.1:9` (nothing listens there) and a dummy key, `SEWA_PORTAL_LLM=1` as `-Stage` sets it. Env of that one process only.
- **Scenario B, no internet.** Backend in `SEWA_LLM_MODE=replay` with the same dead model URL, and the browser aborts every request that is not to localhost/127.0.0.1 (`context.route`).
- The page reads its answers from the committed cache `backend/data/llm_cache` (204 files in this checkout). The timings include a busy laptop (CPU 40-75% from other jobs), so the solver beats (plan, gap, drop) took 2-8 s; they do not touch the model.

Result of the final run: **A 37 steps: 26 works, 11 degraded, 0 broken, slowest 8.1 s. B 37 steps: 26 works, 11 degraded, 0 broken, slowest 7.6 s. 0 external requests in either run** (B would have blocked and listed them). Every step finished inside the 20 s limit the script asserts. "degraded" means the step finished and said honestly that no model answered.

## What the page showed (AI label per step)

Seconds are A / B. A "NEW" input is one that is not in the cache.

| Beat (DEMO-SCRIPT) | A s | B s | Status | AI label shown |
|---|---|---|---|---|
| 0 Story page | 1.0 | 0.9 | works | none |
| 1a click a phrase in the Hindi brief | 0.4 | 0.5 | works | none |
| 1b Plan the crew | 1.0 | 0.7 | works | solver, no AI |
| 1c verdict | 2.6 | 2.3 | works | none |
| 1d NOT READY + recruit request | 5.2 | 4.4 | works | none |
| 1e drop a volunteer | 8.1 | 7.6 | works | none |
| 1f Hindi sample, Extract roles | 0.6 | 0.6 | works | "AI model answer (saved earlier)", `data-ai-source=saved` |
| 1f build crew | 0.9 | 0.4 | works | none |
| 1g Evidence, Draft contribution cards, the exact prepared notes | 3.3 | 0.8 | degraded | the UI shows no AI label on cards; the API says `drafted_by=human` (fixed-rules parser). The prepared notes are NOT in the committed cache (see Findings 3) |
| 1h host Confirm, 1i Verify hash chain | 0.2, 0.7 | 0.2, 0.6 | works | none |
| 1f NEW brief typed in the console | 4.3 | 1.4 | degraded | red box "AI unavailable: model endpoint unreachable (http://127.0.0.1:9)..." (A) or "AI unavailable: replay mode: cache miss for extract" (B). No roles are invented; the organiser enters roles by hand. Since the friendly-error change (main 90d4a23) the box reads "AI offline / AI is offline right now. Use a sample brief (saved answers) or enter roles manually.", raw error in a closed "Technical details" (B rerun on the rebased warm-cache branch, 5 Dec: 39 steps, 30 works, 9 degraded, 0 broken, slowest 8.3 s, 0 external requests) |
| 1g NEW host notes | 5.1 | 3.1 | degraded | `drafted_by=human`: the rules parser drafted the cards |
| 2a profile fields + upload sample resume (rules parser) | 0.9 + 3.0 | 0.8 + 0.2 | works | 11 facts, no AI label (resume parse is rules; in A the optional model refinement was tried and fell back, +2.8 s) |
| voice "Read my words" (prepared words) | 3.1 | 0.3 | degraded | "Read by simple rules, no AI model." (`data-source=rules`) |
| voice, NEW words | 2.7 | 0.4 | degraded | "Read by simple rules, no AI model." |
| 2b Pathway, locked row | 1.1 | 1.1 | works | none |
| join a drive, 2c what-if chip | 0.3, 0.6 | 0.3, 0.5 | works | none |
| interview: Practise, questions | 3.1 | 0.4 | degraded | "Questions made by fixed rules" |
| interview: score an answer | 0.1 | 0.2 | degraded | score 40 from the rules; no model comment shown |
| 2d host confirms 14 h, 2e fellowship unlocked | 1.1, 1.0 | 1.1, 1.0 | works | none |
| 3 post the scam self-test posting | 0.8 | 0.8 | degraded (still good) | answer: `scam_check="rules + AI check"`, held, `scam_ai_source=saved`; Trust badge "rules + AI check . Claude Sonnet 5.5 . saved AI answer . AI 93%" |
| 3 Trust page badges | 0.5 | 0.5 | degraded | the other held postings read "rules-only check" |
| 3 NEW obvious fee scam | 2.6 | 0.0 | degraded | "rules-only check", **held** (rules catch it), `scam_ai_source=rules` |
| 3 NEW subtle scam (the self-test wording plus a marker) | 2.5 | 0.0 | degraded | "rules-only check", **not held** (rules alone miss it; see Findings 4) |
| 4 Issue passport, verify link "Valid" | 1.1, 1.1 | 0.9, 1.1 | works | none (HMAC, no model) |
| 5 mandate, run overnight, Truth gate PASS, withdraw | 0.8, 0.3, 0.1, 0.3 | 0.6, 0.2, 0.1, 0.3 | works | rules tailoring; no AI claim |
| 6 close, /method | 0.6 | 0.6 | works | none |

No label ever read live, and no cached answer lacked "saved". Phone scan of the QR (beat 4b) is not covered: it needs a real phone.

## Hangs and crashes found, and the fixes

1. **A new input with an unreachable model took 33.5 s to fail (measured before the fix).** `POST /api/extract-roles` with a brief not in the cache, record mode, dead model URL: 33.5 s, then HTTP 502. Cause: `complete_json` retries 3 times with 1.5/3/4.5 s sleeps, then repeats that for the fallback model (same dead endpoint), and each refused connect on Windows itself takes about 2.5 s. The other AI steps (voice, scam, interview) use `retries=0`, so they were never as slow (not measured before the fix). Reading the code, the same path would also have let a Wi-Fi-up-but-no-internet network (packets dropped, not refused) hang for the whole 120 s timeout per attempt.
   **Fix, in `backend/app/llm/client.py` (a file only Shubh edits; minimal, please review):** (a) the httpx timeout is now `Timeout(120, connect=5)` (new env `SEWA_LLM_CONNECT_TIMEOUT`, default 5; reading the answer still gets 120 s); (b) a `ConnectError` or `ConnectTimeout` now raises `LLMError("model endpoint unreachable (<base>): ...")` immediately, with no retry and no fallback model, because every model shares the same endpoint. Slow or erroring servers (timeouts while reading, HTTP 5xx) keep the old retry and fallback behaviour. After the fix the same call fails in 2.5 to 4.3 s and the UI shows the honest "AI unavailable" box. Tests: `backend/tests/llm/test_offline_fast_fail.py` (one attempt, no sleep, no fallback; read errors still retry 2 x 2; connect timeout default and override; replay never calls the network) and the e2e (every step under 20 s). The existing assertion `timeout == 120` in `test_openai_provider.py` became `timeout.read == 120 and timeout.connect == 5`.
2. **`ops\start.ps1 -Stage` with a dead model went RED correctly but did not say what to do.** It exited 1 with no hang and no listener left (checked 8010/5173), but only said "fix the key, mode or network". It now adds one yellow line when the live-probe row is red: set `SEWA_LLM_MODE=replay` in `.env`, run `ops\start.ps1 -Lan` (not `-Stage`, which forces `record` and needs a live model), and say "saved answer", never "live".

No crash and no hang over 20 s remains in either scenario.

## Findings that are not code bugs

3. **(Fixed, see "Warm cache" below.) In the checkout this drill started from, the prepared stage inputs were only partly saved.** `ops\prewarm.py` against a replay backend: saved are the Hindi-sample role extraction and the scam self-test posting. NOT saved (rules fallback): the evidence draft for the prepared notes, the voice words, the interview questions and score. So the "offline stage" demo of beats 1g, voice and interview shows the rules versions unless the stage laptop was warmed with a live model first (`ops\prewarm.ps1`, or `-Stage`, while the internet works). The cache folder is gitignored apart from the 204 force-added files, so a warm-up on the stage laptop stays on that laptop. Not tested here: a warmed cache replayed offline (no live model was available), so the "saved earlier" wording for voice, interview and evidence rests on the existing unit tests, not on this drill.
4. **Rules alone miss the subtle scam.** With no model the self-test wording is posted, labelled "rules-only check" and is not held; an obvious fee/deposit scam is still held. This is the known rules-only recall (0.40 on set 3, 0.80 on set 4, `DEMO-SCRIPT.md` Beat 3). Say so; never show the hybrid number without a model.
5. **Error text (fixed after the drill, branch `ui/friendly-offline-error`).** At drill time the red box for a new brief showed the raw network error (`WinError 10061 ... actively refused it`) and the dead URL. Now it shows "AI is offline right now. Use a sample brief (saved answers) or enter roles manually." (EN/HI) and the raw text is only in a closed "Technical details" line. The 502 body carries `code` (`model_unreachable`, `replay_cache_miss`, `llm_unavailable`) and `technical`; `detail` is unchanged. Rules-drafted evidence cards show "The AI did not answer this time, so these are rule-based results." The tables above are the drill-time wording.
6. **Time cost in scenario A.** Every uncached AI call that falls back to rules still costs about 2.5 to 3 s (the refused connect itself). In replay (B) the same fallback is instant (0.0 to 0.4 s). That is why the advice is: if the model is down, switch to replay, do not wait it out call by call.

## External runtime dependencies

None found. Scenario B aborted every non-localhost request and nothing was requested (0 external requests; the page also logged no console or page errors and no unexpected HTTP errors). Source grep agrees: fonts come from `@fontsource` packages bundled by vite (`src/styles.css`), the 3D story model and media are under `public/`, and there are no CDN scripts, map tiles or analytics. The only `https://` strings in `frontend/src` are anchor links on the Method page (PIB, MY Bharat PDFs, a GitHub repo) and the `sourceUrl` strings of mock opportunities: they are clicked, never fetched at load. `/districts` plots points from latitude/longitude in code (no tile URL in `District.tsx`); that page is not on the stage path and was not opened in the drill.

## `ops\start.ps1 -Stage` with the dead model (scenario A), checklist output

Env for that command only: `SEWA_LLM_BASE_URL=http://127.0.0.1:9`, a dummy `SEWA_LLM_API_KEY`, a scratch `SEWA_DATA_DIR`. Finished in well under a minute, exit code 1, ports 8010 and 5173 free afterwards. The yellow guidance line was added after the first run; its output is in the final run section below.

```
=== STAGE CHECKLIST ===
[OK    ] Backend health  ok=True  model=cc/claude-sonnet-5-5
[OK    ] LLM mode  llm_mode=record (stage needs record; replay means saved answers only)
[OK    ] Model configured  provider gateway, model cc/claude-sonnet-5-5
[OK    ] Site up (vite proxy to backend)  http://127.0.0.1:5173/api/health
[OK    ] LAN URL answers on this laptop  Phone URL http://192.168.29.74:5173 ...
[OK    ] Scam-AI self-test  scam_check='rules + AI check' held=True model=cc/claude-sonnet-5-5 source=saved
[OK    ] Prewarm: load the task (Hindi sample brief)  0.0 s  no model
[FAIL  ] Prewarm: live model probe (uncached input)  2.6 s  HTTP 502 {"detail":"AI unavailable: model endpoint unreachable (http://127.0.0.1:9): [WinError 10061] ..."}
[OK    ] Prewarm: extract roles (Hindi sample)  0.0 s  ai_source=saved
[OK    ] Prewarm: build crew (solver, no model)  0.1 s  no model (solver)
[FAIL  ] Prewarm: evidence draft (host notes)  2.7 s  drafted_by=human ... NO AI ANSWER (rules fallback, not warmed)
[OK    ] Prewarm: profile: stage profile + sample resume  2.6 s
[OK    ] Prewarm: interview: opportunity id is unlocked  0.1 s
[FAIL  ] Prewarm: voice: Read my words  2.9 s  ai_source=rules  NO AI ANSWER
[FAIL  ] Prewarm: interview: questions  2.8 s  ai_source=rules  NO AI ANSWER
[FAIL  ] Prewarm: interview: score the demo answer  2.5 s  ai_source=rules  NO AI ANSWER
[OK    ] Prewarm: scam shield: self-test posting  0.0 s  scam_check='rules + AI check', ai_source=saved
[OK    ] Demo reset (clean state, cache kept)
[MANUAL] Phone reaches the QR URL ...
[MANUAL] Chrome hardware acceleration ...
5 automatic check(s) RED. Fix them and run again. Stopping.
```

Note the green "Scam-AI self-test" row in a dead-model run: it passes from a saved answer (`source=saved`), as HACKDAY already warns; only the live probe row proves a model.

## Reproduce

`mkdir C:/Users/shubh/Projects/_sewa_e2e.lock && (cd frontend && SEWA_PYTHON=<python> node scripts/e2e-offline-drill.mjs; rmdir C:/Users/shubh/Projects/_sewa_e2e.lock)`. `ONLY=A` or `ONLY=B` runs one scenario. Exit 0 only if every step is inside 20 s, no AI label claims a live answer (a cached answer must say "saved"), and no external request was made.

## Warm cache: offline from a fresh clone (5 Dec 2026, branch `ops/warm-cache`)

Finding 3 is fixed: `ops\prewarm.py` was run against the live model (9Router, `cc/claude-sonnet-5-5`, `SEWA_LLM_MODE=record`, `SEWA_PORTAL_LLM=1` as `-Stage` sets it) and the 9 new cache files were committed (213 files now). `prewarm.py` also warms the interview a second time after the host confirms 14 h (new `confirm` block in `ops/demo-inputs.json`), because the question text quotes the verified record. Proof: scenario B (replay, dead model URL, browser blocks non-localhost) run in a fresh `git clone` of the branch: 39 steps, 30 works, 9 degraded, 0 broken, slowest 7.5 s, 0 external requests. The drill now types the prepared voice words and interview answer from `ops/demo-inputs.json`, scores a separate NEW answer, and reopens the interview after the 14 h confirm.

| Beat | Before (cache of cce6369) | After (fresh clone) |
|---|---|---|
| 1f Hindi sample, Extract roles | saved earlier | saved earlier |
| 1g evidence draft, prepared notes | `drafted_by=human` (rules) | `drafted_by=ai` (saved) |
| voice, prepared Hinglish words | "Read by simple rules, no AI model" | "AI model answer (saved earlier), checked by simple rules", `data-source=llm` |
| interview questions (0 verified hours) | "Questions made by fixed rules" | "Questions polished by AI (saved earlier)" |
| interview score, prepared answer | rules score 40, no model comment | score 44 with the saved model comment |
| interview questions after 14 h confirm | rules | "Questions polished by AI (saved earlier)", "Using your verified record" |
| scam self-test posting | saved | saved |
| NEW brief / NEW notes / NEW words / NEW answer / NEW scam | rules or red "AI unavailable" box | unchanged (still rules, honest labels) |

Evidence notes (changed 5 Dec, same branch): the first prepared notes named nobody, so the model (and the rules parser) gave every volunteer 0 hours and the 8-vs-5 flag of DEMO-SCRIPT beat 1g never showed. The prepared notes now are "The team completed its water and hygiene setup. Heena P., Mohit Z. and Divya H. each worked 5 hours. Kabir Z. claimed 8 hours; the paper sheet shows 5." (`ops/demo-inputs.json`, `DEMO-SCRIPT` beat 1g, `record-demo.mjs`, `verify-v3/v4.mjs`, the drill, `docs/v8/dryrun/*.mjs`). Saved AI cards: Heena, Mohit, Divya 5.0 claimed / 5.0 recorded (draft); Kabir Z. 8.0 / 5.0, status FLAGGED by the rule `hours_exceed_recorded`. Two draft cards also carry the soft rule note "5 hours is a round number shared by at least 3 cards" (informational, status stays draft). `extract.py` now also turns a bare id like v-008 in a model summary into the name (it only handled [v-008]). Fresh-clone scenario B rerun: 39 steps, 30 works, 9 degraded, 0 broken, slowest 7.2 s, 0 external requests; `verify-v4.mjs` against the same clone in replay: exit 0. A second draft with different notes after a card was confirmed shows `ai,human` (the confirmed card keeps its drafter). The 14 h confirm is warmed for the second portal opportunity (what the drill picks) and for the first volunteer drive; another choice in the host form falls back to rules. Cards other than the first one are not warmed after the confirm (the background polish of the next top cards runs only against a live model). The resume upload with `SEWA_PORTAL_LLM=1` is also saved now (`portal_resume`), so `-Stage` no longer waits on it. Regression test: `backend/tests/test_warm_cache.py` (replay, no network; every stage AI step must be `cached`).
