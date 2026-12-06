# SevaSetu

**SevaSetu tells a district organiser whether a volunteer drive can run: READY or NOT READY. If it cannot, it says exactly who to recruit.** Then it turns the hours a host confirms into a record a young person can show.

Demo video: link added on submission day.

Prepared for and demoed at AI Kaushal 2026, IIIT Lucknow (8-9 Dec)

Team Strangers, AI Kaushal Hackathon 2026 (InMobi, IIIT Lucknow). Use case **UC16: AI Youth Volunteer and Community Project Matcher**. The repo folder and some older docs still say "SewaCircle", the earlier working name.

> **All data is synthetic. No real users. Not deployed publicly.** SevaSetu is not affiliated with MY Bharat, the Uttar Pradesh government, InMobi or IIIT Lucknow, and it connects to no government system.

## The problem and the idea

Platforms such as MY Bharat already help young people find volunteering. A district organiser still has to turn a pool of willing people into a crew: every role filled, a backup for every critical role, a plan for dropouts. Today that is phone calls and a spreadsheet. Afterwards, the young person who did the work has no record an employer or programme can check.

SevaSetu does the crew step and the record step. **The AI reads and explains. A solver picks the crew. A human confirms the hours.** Nothing is called verified without a host.

## See it

| READY and NOT READY | Pathway: a locked internship | Seva Passport (QR) | Scam hold |
|---|---|---|---|
| ![READY crew, then NOT READY after a dropout, with the recruit request](docs/img/ready-not-ready.jpg) | ![Pathway page: an internship locked until 8 verified hours](docs/img/pathway-locked.jpg) | ![Seva Passport with QR, pseudonymous label, verified hours](docs/img/passport.jpg) | ![Scam shield: postings held with the reasons](docs/img/scam-hold.jpg) |
| A drive is READY only if every must-fill role is filled and every critical role has a standby. Drop a volunteer and it re-plans live. | "Locked" is shown with the reason, never hidden. Verified hours unlock it. | A signed summary of host-confirmed hours. A pseudonym, no name. | Fee-style postings are held for a person to check. A hold is a pause, not a verdict. |

Screenshots are from the synthetic demo. The two crew images come from the story page, which uses illustrated film layers (marked "Illustrative" on screen). Sources are listed in [docs/img/README.md](docs/img/README.md).

## How it works

```mermaid
flowchart LR
  B["Hindi / English brief"] --> M["Mask phone, email, ID, names"]
  M --> L["AI reads: roles, drafts"]
  L --> S["Solver (OR-Tools CP-SAT) picks the crew"]
  S --> V{"READY or NOT READY?"}
  V -->|"NOT READY"| R["Recruit request: who, which skill, which slot"]
  V -->|"READY"| H["Host confirms hours"]
  H --> P["Hash-chained log, Seva Passport, Pathway"]
```

- **The AI never picks the crew.** It turns a brief into roles, each tied to the words it came from, and drafts contribution cards. Every AI step has a rules fallback.
- **A deterministic solver decides.** Role coverage, availability, travel, minor-consent rules, a standby for every critical slot, rotation fairness. Each pick has a plain-English reason.
- **A host confirms.** Rule checks flag claims against the attendance sheet. Only a host can confirm hours.
- **The record unlocks the next step.** Confirmed hours feed one explained % match across drives, workshops, upskilling, internships, fellowships and jobs.

More: [Architecture](docs/v8/ARCHITECTURE.md), [one-page summary](docs/v8/ONE-PAGER.md).

## Results (synthetic data, small sets)

Every number comes from the file in the last column. Sample sizes are small and the intervals are wide. **Not measured:** real users, field impact, organiser time saved, real-world scam recall. See [JUDGE-QA.md](docs/v8/JUDGE-QA.md) section E.

| What | Result | Data | Source |
|---|---|---|---|
| Crew planner: drives that come out READY | **7/10**. A careful human organiser: 7/10. Nearest-skill matching: 1/10 | 10 synthetic drives, 80 volunteers | [docs/EVAL_RESULTS.md](docs/EVAL_RESULTS.md) |
| Still ready after one person drops out | **0.760** vs **0.153** for nearest-skill | same | [docs/EVAL_RESULTS.md](docs/EVAL_RESULTS.md) |
| Opportunity match, precision@10 | **0.6375** (dev) and **0.6571** (blind) against a ceiling of about 0.70. A proxy score, not a user result. 0 ineligible shown as open | 24 synthetic profiles x 34 opportunities | [docs/EVAL_RESULTS.md](docs/EVAL_RESULTS.md), [round-3.md](backend/eval/portal/results/round-3.md) |
| Resume lines the model invented | **0/157** and **0/80** with the truth gate (0/162 DEV on the 6 Dec re-run of the current app, [OPENAI-PATH.md](docs/v8/OPENAI-PATH.md)). A naive LLM prompt: **32.0%** (57/178) and **37.4%** (64/171). Zero means none in this sample | synthetic profiles | [tailor-2026-12-05.md](backend/eval/portal/results/tailor-2026-12-05.md) |
| Scam shield, rules + AI | **recall 1.0** on both blind sets. Precision 0.938 (set 3) and 1.0 (set 4). Wide interval, LLM-written sets | 2 sets of 30 postings | [BLIND3_RESULT.md](backend/eval/scam/BLIND3_RESULT.md), [BLIND4_RESULT.md](backend/eval/scam/BLIND4_RESULT.md) |
| Scam shield, rules only (no model) | recall **0.40** (set 3) and **0.80** (set 4). The AI layer matters | same | same two files |
| Role extraction from a brief | recall **1.00**, precision **1.00**. An easy set written by the team, not a claim about real briefs | 30 synthetic briefs | [PROJECT_REPORT.md](PROJECT_REPORT.md), [extraction results](docs/extraction_claude_sonnet_5_5.json) |
| Hindi brief to editable roles | **4.3 s** live on Claude Sonnet 5.5 through the gateway. A GPT stand-in: 3.95 s median in the extraction eval, 9.0 s for the first call on an empty cache | one live run, plus [OPENAI-PATH.md](docs/v8/OPENAI-PATH.md) and [TIMINGS-GPT.md](docs/v8/TIMINGS-GPT.md) | [TIMINGS-LIVE.md](docs/v8/TIMINGS-LIVE.md) |
| Model cost for a full demo journey | **Rs 13.89**, median of 3 live runs (12 model calls each). List price, not a deployment quote | demo path | [COST.md](docs/v8/COST.md) |
| Backend tests, no network | **1559 passed, 1 skipped** in the last full run (6 Dec, `main` d1b7db2) | | [REHEARSAL.md](docs/v8/REHEARSAL.md) |
| Fresh clone to green check | about **4 min** (235 s) cold, one laptop, a fast network. A clone over venue-speed internet did not finish, so at the venue we only `git pull` ([RUN_SHEET.md](docs/v8/RUN_SHEET.md)) | | [REHEARSAL.md](docs/v8/REHEARSAL.md) |

## Run it in 5 minutes

Windows, PowerShell, from the repo root. Needs Python 3.11+, Node 20+, git.

```powershell
git clone https://github.com/shubhsaxena2020/sewacircle; cd sewacircle
powershell -ExecutionPolicy Bypass -File ops\setup.ps1     # venv, backend + frontend deps, .env from .env.example
powershell -ExecutionPolicy Bypass -File ops\start.ps1 -Stage   # with internet and a model; ends with a green/red checklist
powershell -ExecutionPolicy Bypass -File ops\start.ps1 -Lan     # no internet: set SEWA_LLM_MODE=replay in .env first
curl.exe http://127.0.0.1:8010/api/health                           # "ok": true, model, llm_mode
```

Open http://localhost:5173. No backend at all: http://localhost:5173/?mock=1 (a few backend-only screens, such as the NOT READY gap, are not shown there).

- **Model:** copy your own key into `.env` (never commit it). Set `LLM_PROVIDER=openai` with `OPENAI_API_KEY` and `OPENAI_MODEL`, or leave it empty to use an OpenAI-compatible gateway (default model Claude Sonnet 5.5). See [FIRST-LIVE-CALL.md](docs/v8/FIRST-LIVE-CALL.md). The OpenAI path was tested on a GPT model through an OpenAI-compatible gateway (6 Dec, [OPENAI-PATH.md](docs/v8/OPENAI-PATH.md)); not yet on the organisers' key.
- **No internet or no model:** `SEWA_LLM_MODE=replay` runs from saved answers, and the page says "saved answers only". See [OFFLINE-DRILL.md](docs/v8/OFFLINE-DRILL.md).
- **Demo script:** [DEMO-SCRIPT.md](docs/v8/DEMO-SCRIPT.md). Full run sheet: [RUN_SHEET.md](docs/v8/RUN_SHEET.md).

## Responsible AI

- **PII masking before any model call.** Phone, email, Aadhaar, PAN, UPI and account numbers are masked by regex. Names are masked with a 61k-name gazetteer on the organiser-side brief and notes path. Masking is defence in depth, not a guarantee, and was measured only in unit tests. Details: [JUDGE-QA.md](docs/v8/JUDGE-QA.md) section F.
- **A truth gate for resumes.** Every tailored resume line must cite facts the person actually has. A line the gate cannot trace is shown red and the resume is held.
- **Safety-critical roles need a host.** First aid, disaster response and driving accept only host-checked skills, never self-declared ones.
- **Under 18.** The crew planner seats a minor only on a drive that allows minors and only with guardian consent recorded. The personal agent only suggests for under-18s and makes no model call without the consent flag. Hazardous work is hidden from them. The consent is a checkbox, not a verified parent, and we say so.
- **A person has the last word.** Scam holds are released by a person with a written note. The AI can add a hold but never clear a rules hold. The hash-chained log shows edits, not truth.
- **DPDP Act 2023.** [DPDP-MAPPING.md](docs/v8/DPDP-MAPPING.md) maps our guardian and consent design to section 9. It is a design mapping, **not a compliance claim**.

## Honestly not done

- No real users and no field pilot. All data is synthetic. No outcome measured.
- Not deployed publicly. It runs on one laptop; the data lives in memory and resets on restart. Load was measured on one laptop only (up to 50 concurrent users, up to 5,000 synthetic volunteers; [SCALE.md](docs/v8/SCALE.md)); nothing at district scale, no real database. See [PATH-TO-PRODUCTION.md](docs/v8/PATH-TO-PRODUCTION.md).
- No evidence yet that volunteering gets young people hired. Our claim is only that a host-verified record is something many of them lack. The outcome study is a protocol, not a result: [docs/v8/outcome-study](docs/v8/outcome-study/PROTOCOL.md).
- No real sign-in. A demo role switch and a browser-made id stand in for authentication.
- The passport is HMAC-signed, so only our server can verify it. The QR has not been scanned on a real phone yet.
- The scam sets were written and judged by LLMs, so the 1.0 recall is probably optimistic. With no model reachable the rules alone catch 40 to 80 percent.
- ATS keyword coverage did not improve on the synthetic set.

The longer list is in [JUDGE-QA.md](docs/v8/JUDGE-QA.md) section D.

## Docs

| Doc | What it is |
|---|---|
| [ONE-PAGER.md](docs/v8/ONE-PAGER.md) | The project on one page |
| [DEMO-SCRIPT.md](docs/v8/DEMO-SCRIPT.md) | The 3 to 5 minute demo, beat by beat |
| [ARCHITECTURE.md](docs/v8/ARCHITECTURE.md) | Components, LLM provider chain, state |
| [JUDGE-CHEATSHEET.md](docs/v8/JUDGE-CHEATSHEET.md) | One page: the 12 numbers to know, each with its source |
| [JUDGE-QA.md](docs/v8/JUDGE-QA.md) | Likely questions, with sources and limits |
| [PATH-TO-PRODUCTION.md](docs/v8/PATH-TO-PRODUCTION.md) | What a pilot would need; what is decided and what is not |
| [DPDP-MAPPING.md](docs/v8/DPDP-MAPPING.md) | Guardian design mapped to DPDP section 9 |
| [COST.md](docs/v8/COST.md), [COST-GPT.md](docs/v8/COST-GPT.md) | Model cost per journey (Claude measured; GPT estimated) |
| [SCALE.md](docs/v8/SCALE.md) | What one laptop handles: solver, matching, concurrent users |
| [OPENAI-PATH.md](docs/v8/OPENAI-PATH.md), [FIRST-LIVE-CALL.md](docs/v8/FIRST-LIVE-CALL.md) | The OpenAI path on a GPT stand-in; the 5-minute first call with the organisers' key |
| [OFFLINE-DRILL.md](docs/v8/OFFLINE-DRILL.md) | Venue-failure drill: no model, no internet |
| [AI-SOURCE-LABEL.md](docs/v8/AI-SOURCE-LABEL.md) | What the live / saved / made-a-moment-ago AI badges mean |
| [TIMINGS-LIVE.md](docs/v8/TIMINGS-LIVE.md), [TIMINGS-GPT.md](docs/v8/TIMINGS-GPT.md) | Measured step times, live (Claude; one partial GPT run) |
| [REHEARSAL.md](docs/v8/REHEARSAL.md) | Fresh-clone timings and test run |
| [RUN_SHEET.md](docs/v8/RUN_SHEET.md) | Setup and run commands |
| [EVAL_RESULTS.md](docs/EVAL_RESULTS.md) | Crew planner and match results |
| [MYBHARAT-COMPARISON.md](docs/MYBHARAT-COMPARISON.md) | How this differs from MY Bharat |
| [PROJECT_REPORT.md](PROJECT_REPORT.md), [PRD](PRD.md), [TRD](TRD.md), [ADR](ADR.md) | Original specs and report |

## Team

**Strangers:** Shubh Saxena (lead: AI, code, demo) and Sugandhi Agrawal (pitch, testing).

MIT licence, see [LICENSE](LICENSE). **All data is synthetic. SevaSetu is not affiliated with MY Bharat, the UP government or IIIT Lucknow.**
