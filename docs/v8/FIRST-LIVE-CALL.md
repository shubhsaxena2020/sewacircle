# First live call on Tue 8 Dec (5 minutes, Shubh, stage laptop)

Why: every live run so far used the local gateway (`cc/claude-sonnet-5-5`). The organisers' key has **never** been called
from this app. The organisers' 1 Dec email confirms OpenAI credits (models and limits shared 1 day before); the site's Logistics tab says "Credits for OpenAI will be provided" and another block on the same page mentions "Claude credits". Expect OpenAI; the app can also run on Claude, so be ready for either. The app needs **no code change** for either key: both go through the
`LLM_PROVIDER=openai` path (`backend/app/llm/client.py`), which posts `{model, stream:false, max_completion_tokens, messages}`
to `{OPENAI_BASE_URL}/chat/completions` with `Authorization: Bearer <key>` and sends no `temperature`.

## 0. Read what was handed out (30 s)
- Key prefix: `sk-proj-...` / `sk-...` = OpenAI; `sk-ant-...` = Claude. Note any base URL (Azure, proxy) and the model names.
- Never paste the key into chat, slides, a screenshot, a commit or a terminal that is on the projector. It goes only in `.env` (untracked).

## 1. Put it in `.env` (1 min), then restart
**A. OpenAI key**
```
SEWA_LLM_MODE=record
LLM_PROVIDER=openai
OPENAI_API_KEY=<key>
OPENAI_MODEL=<model name from the organisers>
OPENAI_BASE_URL=                     # leave empty unless they gave one (Azure/proxy)
OPENAI_FALLBACK_MODELS=<a second model from their list, optional>
```
**B. Claude key** (Anthropic's OpenAI-compatible endpoint; docs: platform.claude.com, "OpenAI SDK compatibility")
```
SEWA_LLM_MODE=record
LLM_PROVIDER=openai
OPENAI_API_KEY=<sk-ant-... key>
OPENAI_MODEL=claude-sonnet-5-5       # or the model they name; Claude 5 models think by default
OPENAI_BASE_URL=https://api.anthropic.com/v1
OPENAI_FALLBACK_MODELS=claude-haiku-5-5
```

Option for the day (Shubh decides, not a default): leave `OPENAI_FALLBACK_MODELS` empty on stage. With a fallback model a model that hangs or errors is tried twice, so the wait before the friendly box doubles (docs/v8/FLAKY-MODEL.md). Keep it if a second model really is the safer answer to a rate limit.
Do **not** use the gateway variables (`SEWA_LLM_BASE_URL`) for a Claude key: that path sends `temperature: 0`, and Claude
4.7+ models reject any temperature below 1 with a 400.

Restart: `powershell -ExecutionPolicy Bypass -File ops\start.ps1` (plain, not `-Stage` yet, so an error stays readable).

## 2. Health (10 s)
`curl.exe http://127.0.0.1:8010/api/health`
Expect: `"ok": true`, `"model": "<your OPENAI_MODEL>"`, `"llm_mode": "record"`. A different model name = `.env` not read: check the file and restart.

## 3. Extraction + interview + scam review, live (about 1 min)
In a second terminal, repo root: `.venv\Scripts\python ops\prewarm.py --live-probe`
A new model name misses every saved answer (the cache key includes the model), so every AI row below is a **real** call.
Expected lines (seconds vary; 2-9 s each with the gateway on 5 Dec):
```
Backend http://127.0.0.1:8010  model: <your model>  llm_mode: record
    x.x s  live model probe (uncached input)  ai_source=live  [model <your model>]
    x.x s  extract roles (Hindi sample)       ai_source=live  [N roles, model <your model>]
    x.x s  evidence draft (host notes)        drafted_by=ai ...; 1 new cache file(s)
    x.x s  voice: Read my words               ai_source=live  [N chips]
    x.x s  interview: questions               ai_source=live  [N questions]
    x.x s  interview: score the demo answer   ai_source=live  [score N]
    x.x s  scam shield: self-test posting     scam_check='rules + AI check', ai_source=live  [held=True]
```
Rows with "no model" (crew build, profile, opportunity check, confirm hours) are not AI calls. Pass = no row says `NO AI ANSWER` or `FAILED`, the last line says `0 failed, 0 without an AI answer`.
Run it **a second time without `--live-probe`**: every AI row must say `ai_source=saved` in well under a second (proves the cache is written). The live probe uses a fresh nonce, so it is always live by design; the pass criterion is "every row except the live probe is saved".

## 4. If a row fails (read the error text in the row or the server log)
| Error | Meaning | Do |
|---|---|---|
| `HTTP 401` / `invalid_api_key` / `authentication_error` | wrong or unpasted key | re-copy the key; restart |
| 401/403 mentioning a **workspace** (Claude key) | an org-scoped Claude key needs an `anthropic-workspace-id` header, which the app does not send | ask the organisers for a workspace API key; else a code change in `llm/client.py` (head only) |
| `404` / `model_not_found` | model name wrong or not in their quota | use a name from their list; set `OPENAI_FALLBACK_MODELS` |
| `400` mentioning `temperature` | you are on the gateway path | set `LLM_PROVIDER=openai` (section 1) |
| `400` mentioning `max_completion_tokens` | an older OpenAI model | adjust `_request_body` in `llm/client.py` to send `max_tokens` (head only; tests first) |
| `empty content (reasoning model out of tokens?)` or `no JSON found` | a reasoning/thinking model used the 3000-token cap on thinking | pick a non-reasoning or smaller model from their list (Claude: `claude-haiku-5-5`); a bigger cap is a code change |
| `429` / rate limit | quota per minute | wait 60 s and re-run; `record` keeps what already worked |
| `cannot reach` / connect timeout | venue network | try the phone hotspot; else go offline (`HACKDAY.md` "Offline stage") |

## 5. Then the stage run
First stop the plain run from section 1 with Ctrl+C; otherwise `-Stage` exits with "Port 8010 is already in use".
`ops\start.ps1 -Stage` must end all green (it repeats the scam self-test, the prewarm and a live probe, then resets).
Write the model name, the per-row seconds from step 3 and any error you hit into `docs/v8/ISSUES-DAY.md`.

Not tested before the event: a real OpenAI key and a real Claude key on this path (no key before 8 Dec). The Claude
endpoint facts above come from Anthropic's documentation, read 5 Dec; the OpenAI ones from `llm/client.py` and its tests.

**Update 6 Dec:** the OpenAI path was run on `cx/gpt-5.6-luna` through the local gateway (extraction, scam sets 3/4, truth gate and the stage API walk all matched Claude; no client change needed).
Numbers, the `.env` lines and what is still unmeasured (the real `api.openai.com` key, cost on GPT) are in `docs/v8/OPENAI-PATH.md`.
