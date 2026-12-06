# What the audience sees when the model is SLOW or FLAKY (not just dead)

Rehearsal of 6 Dec 2026, branch `test/flaky-model`. **Read this first: only two of the planned runs finished** (healthy and +2 s latency). The shared e2e lock was held by other sessions for most of the evening, and the coordinator asked for a push before the remaining runs could take it. Every other row below is **derived from the code (`backend/app/llm/client.py` settings and the route's retry count), not measured**, and is marked "code". Run the missing modes before relying on them (command at the end). Nothing in the system network, firewall, hosts file, adapters or Tailscale was touched: the fault proxy is a user-space listener on 127.0.0.1:20199.

## Tool
`ops/chaos/fault_proxy.py` (stdlib only) listens on 127.0.0.1:20199 and forwards to the gateway at 127.0.0.1:20128. Modes: `--latency S`, `--fail-pct X` (instant 502), `--hang-pct X` (accept, never answer), `--outage` (accept then reset). The mode can be changed while it runs (`POST /__chaos`). The backend under test ran with `LLM_PROVIDER=openai`, `OPENAI_MODEL=cx/gpt-5.6-luna`, `OPENAI_BASE_URL=http://127.0.0.1:20199/v1`, `SEWA_LLM_MODE=record`, `SEWA_PORTAL_LLM=1`, ports 8050/5199. Driver: `frontend/scripts/e2e-flaky-model.mjs` (one mode per run; `ops/chaos/run-all.ps1` runs a batch under one hold of the lock). Raw numbers: `docs/v8/flaky-model-results/*.json`. The first healthy run (live, below) was overwritten by the second healthy run (all "saved"); the live numbers are copied from the console log.

## What the code does with a slow or bad model (read from client.py, main.py, the pages)
- connect timeout 5 s (`SEWA_LLM_CONNECT_TIMEOUT`); **read timeout 120 s, hard-coded**, per attempt.
- A refused/unreachable connect fails at once (no retry, no fallback). Everything else (read timeout, HTTP 5xx, a reset after connect, unparsable answer) is retried: extract, evidence draft and resume `retries=2` (3 attempts, sleeps 1.5+3+4.5 s); scam check, voice, interview questions and score `retries=0`. On the gateway provider a second model (the fallback) repeats the whole thing; with `LLM_PROVIDER=openai` there is none unless `OPENAI_FALLBACK_MODELS` is set.
- **The browser has no timeout.** `api.ts`/`portalApi.ts` call `fetch()` with no AbortController, and neither does the vite proxy. A request the model never answers is a spinner until the server answers.
- Error shape: 502 with `code` (`model_unreachable`, `replay_cache_miss`, `llm_unavailable`); only the Console shows the friendly "AI is offline right now" box (`aiError.ts`). Voice, scam, interview, resume fall back to the rules and say so (drill, `OFFLINE-DRILL.md`), they do not show the box.
- The notice bar ("AI: live when the model answers") reflects `llm_mode` from `/api/health` only. **It cannot tell that the model is slow or down: it stayed "AI: LIVE WHEN THE MODEL ANSWERS" in every run and will in every failure.** The per-answer label is the truthful one ("saved", "live", "rules").

## Fault table
Seconds are the time from the click to the result or the error UI. M = measured this session (headless Chromium, real backend, luna through the proxy). Code = worst case from the settings above, openai provider, no fallback; add the same again per extra fallback model on the gateway path. Hang = accepts and never answers.

| Beat (route, retries) | healthy M (live) | +2 s M | +5 / +10 / +30 s (code) | 50% 502 (code) | 100% 502 (code) | hang (code) | outage: reset (code) |
|---|---|---|---|---|---|---|---|
| 1 Hindi brief, Extract roles, new text (retries 2) | 10.9 live | 12.5 live | 15 / 20 / 40 s, still correct | most runs +1.5 to +9 s; 1 in 8 fails after 9 s: friendly box | **9 s**, then the friendly "No AI roles" box (code `llm_unavailable`) | **~6 min spinner**, then the box. Gateway with fallback: ~12 min | ~9 s, then the box |
| 2 Evidence, Draft contribution cards (retries 2) | 10.5 live | 11.4 live | +5 / +10 / +30 s | as row 1; falls back to rules cards labelled "The AI did not answer" | 9 s, then rules cards with that label | **~6 min spinner**, then rules cards | ~9 s, rules cards |
| 3 Resume upload (retries 2, `SEWA_PORTAL_LLM=1`) | 11.9 live | saved (0.7) | +5 / +10 / +30 s | +1.5..9 s | 9 s then rules facts | **~6 min spinner**, then rules facts | ~9 s |
| 4 Voice "Read my words" (retries 0) | 5.1 live | 6.4 live | +5 / +10 / +30 s | instant rules chips ("Read by simple rules") half the time | instant rules chips | **120 s spinner**, then rules chips | instant rules chips |
| 5 Scam check on posting (retries 0) | 2.7 live | 4.6 live | +5 / +10 / +30 s | instant: "rules-only check" half the time | instant: "rules-only check" (an obvious fee scam is still held; the subtle self-test is not) | **120 s hang** (a `curl.exe` with no `--max-time` sits there too), then rules-only | instant rules-only |
| 6a Interview rules questions | 0 | 0 | 0 (never calls the model) | 0 | 0 | 0 | 0 |
| 6b Interview AI polish (retries 0, background) | 11.3 live | saved | +5 / +10 / +30 s | page keeps the rules questions | same | 120 s later "AI did not answer"; the rules questions stay usable | same |
| 6c Interview coach comment (retries 0, background) | 5.2 live | 7.9 live | +5 / +10 / +30 s | rules score shown, no comment | same | rules score at once; comment missing after 120 s | same |
| 7 Same exact Hindi brief (prepared, in cache) | 0.9 saved | 1.0 saved | **0.9 saved** (cache hit comes before any network call) | 0.9 saved | 0.9 saved | 0.9 saved | 0.9 saved |
| Truth gate, agent, passport, solver, ledger | rules, no model: unaffected | | | | | | |

Worst case on stage: **rows 1, 2, 3 under a hang: 6 minutes (12 on the gateway) of an empty spinner**. Same under 100% latency over 120 s per attempt (a model that is "very slow": 130 s per call is a hang). A model that is merely slow (up to ~30 s) is harmless: it waits and gives a correct, live answer.

## Fix made (frontend only) and browser proof
`aiError.ts` gets `AI_TIMEOUT_MS = 45000`, `aiTimeoutMs(method, path)` and `withTimeout()`; `api.ts` and `portalApi.ts` wrap their `fetch` with it. Timed routes (POST only): extract-roles, evidence/draft, profile resume, voice/extract, interview questions/ai and score/ai. **Not** `/portal/opportunities`: the posting is stored before the scam review, so an abort would invite a second posting on retry; the server already falls back to the rules-only check (RUN_SHEET 15 s rule covers the stage). After 45 s of silence the call becomes `ApiError(502, ..., 'model_unreachable')`. Pages that show it as the friendly "AI is offline right now" text (en/hi): Console extract and evidence draft (box with closed Technical details), Profile resume, VoicePanel (`aiErrorMessage()`). Interview AI parts swallow the error and keep the rules version. Tests: `frontend/src/aiError.test.ts`, 9 pass; `tsc -p tsconfig.app.json` clean.

**hang100 in a real browser (6 Dec 02:03, QUICK mode, lock held, servers by PID):** the model accepts every request and never answers. Beat 1 (new Hindi brief, Extract roles): the friendly box "AI offline / AI is offline right now. Use a sample brief (saved answers) or enter roles manually." appeared at **46.4 s** (earlier identical run: 46.5 s), no raw text visible, raw error only in the closed Technical details. The page stays usable: it lands on the manual Roles step; clicking the **Task** step, **Hindi sample**, **Extract roles** gave a **saved** answer in **0.9 s**. Screenshots: `docs/v8/flaky-model-results/hang100-1-error-box.png`, `hang100-1b-saved-after-timeout.png`; numbers `hang100.json`. Presenter: after the box, click **Task** (left list), then **Hindi sample**.

## Post-event; not applied before the hackathon: `backend/app/llm/client.py` (owned by another session)
**Status: post-event. Not applied before the hackathon; the 45 s browser timeout below is the stage protection.**
Exact diff, so a hang costs 30 s per attempt, not 120 s, and a hung stage call frees the server too:
```diff
+def _read_timeout() -> float:
+    """Seconds to wait for the model's answer (SEWA_LLM_READ_TIMEOUT, default 120). Stage: set 30."""
+    try:
+        return max(1.0, float(os.environ.get("SEWA_LLM_READ_TIMEOUT", "120")))
+    except ValueError:
+        return 120.0
@@ in complete_json
-                r = httpx.post(f"{c['base']}/chat/completions", json=body, timeout=httpx.Timeout(120, connect=_connect_timeout()),
+                r = httpx.post(f"{c['base']}/chat/completions", json=body, timeout=httpx.Timeout(_read_timeout(), connect=_connect_timeout()),
```
The existing test `timeout.read == 120` still holds by default. With 30 s: extract hang = 3 x 30 + 9 = ~100 s on the backend, but the page gives up at 45 s anyway. Stage `.env`: `SEWA_LLM_READ_TIMEOUT=30`. `OPENAI_FALLBACK_MODELS` empty on stage is an option Shubh may choose on the day (FIRST-LIVE-CALL.md), not a default.

## Recommended values
| Setting | Value | Why |
|---|---|---|
| Browser AI timeout | 45 s (made) | longest healthy live call measured is 12.5 s; 30 s covers a slow model |
| `SEWA_LLM_READ_TIMEOUT` (proposed) | 30 s | 3x the slowest healthy call |
| `SEWA_LLM_CONNECT_TIMEOUT` | 5 s (default) | as is |
| `curl.exe` for the scam self-test | add `--max-time 40` | no timeout by default |

## When to give up and switch to replay (one rule for the presenter)
Count from the click. **One action (same as RUN_SHEET): box, or spinner past 15 s: box = click Task (left list); spinner = F5 (Extract is disabled while busy, checked in `Console.tsx`). Then Hindi sample, Extract roles; say "saved earlier". Never wait for the 45 s box.** (After F5 on a Draft cards spinner the console state is gone: Plan the crew again, the solver needs no AI.) A second AI beat that takes over 15 s, or any red box, = stop using the live model: `-Lan` with `SEWA_LLM_MODE=replay` (RUN_SHEET), do not wait it out, and say "saved answer". Before that: the green `-Stage` live probe is the only thing that proves a model; the notice bar does not.

## Presenter script per case
| What you see | Click | Say |
|---|---|---|
| Result in 3 to 15 s with "live" tag | nothing | "This one is live, it can take a few seconds." (5 to 12 s is normal: measured 11-12 s for roles) |
| Spinner past 15 s on Extract roles / Draft cards | **F5** (Extract is disabled while busy), then **Hindi sample**, Extract roles (saved: 1 s) | "The venue network is slow, so here is the answer we saved earlier." Never call it live |
| Friendly "AI is offline right now" box | Click **Task** (left list), then **Hindi sample**, Extract roles; or enter roles by hand | "Saved earlier. The crew builder and the solver need no AI." |
| Voice or scam shows "simple rules" / "rules-only check" | nothing | "No model answered, so these are the fixed rules; the AI check adds recall (0.40 rules-only on set 3)" |
| Interview shows rules questions, no coach comment | nothing | "Questions come from the posting; the AI coach comment is optional" |
| Box after 45 s (the fix; never wait for it, use the 15 s action above) | click **Task** (left list), then **Hindi sample**, Extract roles (saved, 1 s) | "The venue network is slow, so here is the answer we saved earlier." Scam posting is not timed: it falls back to rules by itself |

## To finish the measurement (needs the shared lock)
Start the proxy (`python ops\chaos\fault_proxy.py`), then `powershell -File ops\chaos\run-all.ps1 -Modes latency5,latency30,fail50,fail100,hang100,outage -CapMs 60000`. It waits for the lock (and 90 s of it free so queued gates go first), checks CPU under 55% before each run, and kills its servers by PID. Compare with the code column above and fix this page.
