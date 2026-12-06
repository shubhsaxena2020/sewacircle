# SevaSetu architecture (current, as of main d50c6d9)

Built from `backend/app`, `frontend/src` and the existing docs. All data is synthetic. Backend tests run with no network (1559 passed, 1 skipped in the 6 Dec combo-5 full run, `docs/v8/REHEARSAL.md`).

## Overview

```mermaid
flowchart LR
  subgraph UI["React UI (Vite, react-router, English + Hindi)"]
    Story["Story / Youth / Applicants"]
    Console["Console: roles, crew, evidence, ledger, eval"]
    PW["Pathway, Profile, Agent, Post, Trust, Passport verify"]
    Mock["mock.ts / mockPortal.ts (?mock=1, no backend)"]
  end
  subgraph API["FastAPI (backend/app/main.py)"]
    Core["Core routes: tasks, extract-roles, roster, evidence, ledger, eval, demo reset"]
    Apply["applications.py apply loop"]
    Trust["trust.py report and hold"]
    Portal["portal/api.py /api/portal"]
    AgentAPI["portal/agent_api.py /api/agent"]
    Public["public_links.py phone verify"]
    Caps["capabilities.py demo roles"]
  end
  subgraph Engines["Deterministic engines"]
    Solver["solver: CP-SAT, ready.py verdict, baselines, metrics"]
    Rules["evidence/rules.py + ledger.py hash chain"]
    Match["portal/match.py explained % match"]
    WhatIf["portal/whatif.py re-runs match on a copy"]
    Gate["portal/tailor.py truth gate"]
    Scam["portal/scamshield.py rules"]
    Pass["portal/passport.py HMAC"]
  end
  subgraph LLM["LLM layer (llm/client.py)"]
    Redact["redact.py + names.py mask PII first"]
    Client["complete_json: record / replay / live, cache on disk"]
    Prov["gateway chain with fallbacks OR OpenAI switch"]
  end
  UI -->|"/api proxy"| API
  Mock -.->|"replaces API when MOCK"| UI
  Core --> Solver
  Core --> Rules
  Portal --> Match
  Portal --> WhatIf
  Portal --> Scam
  AgentAPI --> Gate
  AgentAPI --> Pass
  Core -->|"extract, draft"| Redact --> Client --> Prov
  Portal -->|"resume parse, scam review"| Redact
  AgentAPI -->|"tailor, research"| Redact
```

## Backend components (`backend/app`)

| Component | Files | What it does |
|---|---|---|
| App and routes | `main.py` | FastAPI app: `/api/health`, `/api/meta`, `/api/capabilities`, `/api/tasks`, `/api/volunteers`, `/api/youth/recommend`, `/api/extract-roles`, `/api/roster` (+ `why-not`, `dropout`), `/api/evidence/*`, `/api/ledger` (+ `verify`), `/api/eval`, `/api/drive/*` share links, `/api/demo/reset`. Includes the routers below. |
| Routers | `applications.py`, `trust.py`, `public_links.py`, `portal/api.py` (`/api/portal`), `portal/agent_api.py` (`/api/agent`) | Apply loop for every opportunity type; report-and-hold for drives; read-only passport lookup for a phone; the portal; the agent. |
| Crew solver | `solver/cp_sat.py`, `solver/ready.py`, `solver/baselines.py`, `solver/metrics.py` | OR-Tools CP-SAT with tiered objectives (must slots, then should slots, then quality and fairness); standby chosen so a single dropout leaves coverage; READY verdict and recruit requests from solver facts only. Baselines: nearest-skill, manual-greedy, random-feasible. |
| Evidence | `evidence/rules.py`, `evidence/ledger.py`, `evidence/transitions.py`, `evidence/badges.py` | Pure rule checks (for example claimed hours above recorded hours); contribution-card status machine; append-only hash-chained ledger with `verify()`. |
| Matching | `youth.py`, `portal/match.py`, `strength.py`, `portal/skilllex.py`, `taxonomy.py` | Eligibility first, then a weighted explained score. Drives use `youth.recommend` unchanged (skills 40, availability 25, distance 20, interests 15); other types: skills 40, schedule 5, location 25, interests 20, verified 10. |
| Portal modules | `portal/models.py`, `seed.py`, `resume.py`, `profiles.py`, `record.py`, `state.py`, `config.py`, `responsiveness.py` | Shared Opportunity schema for 6 types; labelled sample opportunities; resume (PDF/DOCX/TXT) to facts with source lines; host-verified record; demo clock (`DEMO_TODAY` 8 Dec 2026); organiser response score. |
| What-if | `portal/whatif.py` | Calls `match_all` twice on a copy (as-is vs with an added skill or verified hours); no scoring of its own; nothing stored is mutated. |
| Agent | `portal/agent.py`, `wiring.py`, `research.py` | Mandate checks, per-type permissions, `run_cycle(now)`, digest, withdraw/approve/undo. Submits through the same apply flow as a person. Research takes only roles, skills and district; providers: live OpenAI web search, disk cache, offline notes. |
| Truth gate | `portal/tailor.py` | Tailored resume lines must cite fact ids; the gate checks every number, date, organisation and skill against the cited facts. Failing lines are kept and shown red; a resume with any failing line is held. Rules path by default; the LLM path may only reword and falls back to rules on error. |
| Scam shield | `portal/scamshield.py`, `portal/scamai.py` | Rules layer: deterministic regex signals with weights, flagged at score 40. AI layer: a model reviews each new posting and returns likelihood, reason and a quote; it holds only if the quote is a verbatim span of the posting. The AI can add a hold, never clear a rules hold. Verdict merges both and reports "rules + AI check" or "rules-only check". |
| Seva Passport | `portal/passport.py`, `public_links.py` | HMAC-SHA256 over canonical JSON with `SEWA_PASSPORT_KEY` (demo key by default). Claims carry a pseudonymous label and verified entries, no name. Verify route re-checks the signature on the server. |
| Trust and demo boundary | `trust.py`, `demo_mode.py`, `capabilities.py` | Synthetic verification statuses; report-and-hold; optional operator token for a public demo; `X-Demo-Role` capability switch (not authentication). |
| i18n | `i18n.py` | Hindi display text built from structured facts for verdicts, reasons and recruit requests. |

## LLM provider chain (`llm/client.py`)

- One function, `complete_json(purpose, system, user)`. Callers redact first (`redact.py`, 61k-name gazetteer in `names.py`).
- **Modes** (`SEWA_LLM_MODE`): `record` (default: cache hit, else live call and store), `live` (always call), `replay` (cache only; a miss is an error).
- **Cache:** one JSON file per (model, prompts, max tokens) hash under `backend/data/llm_cache`, so a demo can run from cached answers with the network off.
- **Provider chain:** default gateway (OpenAI-compatible, `cc/claude-sonnet-5-5`), then each model in `SEWA_LLM_FALLBACK_MODELS` in order; `meta["model"]` names the model that answered.
- **OpenAI switch** (env only, no code change): `LLM_PROVIDER=openai`, `OPENAI_API_KEY`, `OPENAI_MODEL`, optional `OPENAI_BASE_URL` and `OPENAI_FALLBACK_MODELS`. Sends `max_completion_tokens` and no temperature. A missing key or model fails before any network call. Not tested live before the event.
- Every LLM step has a deterministic fallback (rules parser, rules tailoring, rules-only scam check, offline research notes).

## Frontend (`frontend/src`)

- React with `react-router`; pages are lazy-loaded: `Story` (scroll story with the 3D ring), `Youth`, `Applicants`, `Console` (roles, crew, evidence, ledger, evaluation), `Volunteer`, `District`, `Method`, `Trust`, `Pathway`, `Profile`, `Agent`, `PostOpportunity`, `PassportVerify`, share page.
- English and Hindi (`i18n.ts`), projector mode, a demo role switch (organiser, host, volunteer, viewer) that reads the capability list from the backend.
- Pure logic modules with unit tests: `applyLogic`, `pathwayLogic`, `scamLogic`, `trustLogic`, `whatifLogic`, `responseLogic`, `logic`.
- **Mock mode:** `?mock=1` (or `VITE_MOCK`) swaps the API for `mock.ts` / `mockApply.ts` / `mockPortal.ts`: no backend, no model. Used as an emergency fallback and for the timed dry run. Known gaps: the gap drive (task-05) and the "rules + AI check" badge are not shown.
- Playwright E2E scripts in `frontend/scripts` cover the pathway (mock and real), scam shield, what-if, apply, trust and response score.

## Data and state

All state is in memory in one process (cleared by `POST /api/demo/reset`): applications, record, agent actions, issued passports, trust holds. The ledger is a journal file with a head sidecar. Synthetic volunteers and drives come from `data/synth.py`; sample opportunities from `portal/seed.py`, each labelled as modelled on a public programme.

## Not in this architecture
No authentication or user table; no database; no asymmetric signing; no real external integrations (MY Bharat, government systems, job boards). These are stated limits, not omissions we hide (see `JUDGE-QA.md` section D).
