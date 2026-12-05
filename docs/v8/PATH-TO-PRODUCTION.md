# Path to production (judging criterion 5: scalability and path to production)

This page says what SevaSetu is today, what a pilot would need, and **which of those choices we have made and which we
have not**. Every "today" line points to the file or document it comes from. Nothing below is built for this event
unless it says "done"; there is no database or authentication code in the repository, on purpose.

Labels: **Decided** = we have made the choice and the code already follows it. **Not decided** = we know it is needed and
have not chosen; we say what the choice depends on. **Not measured** = no number exists yet; we do not estimate one.

## 1. What runs today
| Area | Today | Source |
|---|---|---|
| Process and state | One FastAPI process; applications, agent history, passports and trust holds live in memory and are lost on restart. The ledger journal and the model cache survive. | `docs/v8/ARCHITECTURE.md` "Data and state"; `JUDGE-QA.md` I |
| Identity | A demo role switch (`X-Demo-Role`), not authentication; a youth id stored in the browser. With `SEWA_PUBLIC_DEMO` on, an operator token guards the mutating routes (off locally). | `backend/app/capabilities.py`; `ARCHITECTURE.md` "Not in this architecture" |
| AI | One OpenAI-compatible client, three modes (record, live, replay), a per-prompt answer cache, a fallback model list, and a rules fallback for every AI step. | `backend/app/llm/client.py`; `ARCHITECTURE.md` "LLM provider chain" |
| Crew decisions | A CP-SAT solver with a time budget picks the crew; the AI never does. | `backend/app/solver/`; `JUDGE-QA.md` I |
| Trust records | Hash-chained ledger for confirmed hours; HMAC-signed passports. No asymmetric signing. | `backend/app/evidence/ledger.py`; `backend/app/portal/passport.py` |
| Data | All synthetic: 80 volunteers, 10 drives, 24 profiles, 34 opportunities. | `docs/EVAL_RESULTS.md` |
| Cost | Rs 13.89 per full journey, median of 3 live runs (range 13.58 to 13.96), 12 model calls each. | `docs/v8/COST.md` |
| Scale | Measured on one laptop only: crew plan from 1,000 volunteers in about 0.6 s (10 roles), 6 to 100 s at 5,000; 50 concurrent users, one process. Nothing at district scale, no database, no second machine. | `docs/v8/SCALE.md`; `JUDGE-QA.md` I |

## 2. Product rules that stay in production (Decided)
- **The solver, not the AI, picks the crew.** The AI proposes roles from a brief; a person confirms them.
- **Nothing is called verified without a host.** AI drafts contribution cards; only a host confirms hours.
- **Every AI step has a rules fallback**, and the page says which one answered (live, saved, rules).
- **Under 18, the agent only suggests**; no model call for an under-18 without the consent flag.
- **A scam hold is a pause, not a verdict**; a person releases it with a written reason.
- **The model provider can change without a code change**, as long as it speaks the OpenAI chat API (`FIRST-LIVE-CALL.md`).

## 3. What a pilot needs, in order
| # | Step | Status | What the choice depends on |
|---|---|---|---|
| 1 | **Durable storage** for profiles, applications, holds, passports and the consent log (the first thing a pilot needs: `JUDGE-QA.md` I) | **Not decided** which database or host | where the partner is allowed to keep children's data; who runs it |
| 2 | **Guardian account with verified identity and age**, linked to the child (DPDP Rule 10(1) routes) | **Not decided** which verification route | the partner's existing records; legal advice (`DPDP-MAPPING.md` 4.1, 4.6) |
| 3 | **Consent before any processing**: no profile stored until a verified guardian consents | Half done: the model-call half is enforced on an unverified flag | step 2 (`DPDP-MAPPING.md` 4.2) |
| 4 | **Real authentication for every role** (organiser, host, volunteer, guardian) replacing the demo role switch | **Not decided** | step 1 and the partner's login system |
| 5 | **Retention and erasure** behind verified identity; how the append-only ledger coexists with erasure | Erase and export exist as a demo; the rule is **not decided** | legal advice (`DPDP-MAPPING.md` 4.4) |
| 6 | **Plain-language notice** in English and Hindi, native-reviewed | **Not decided** wording; not written | step 5 |
| 7 | **Hosting and model-provider location**, documented, plus a breach procedure | **Not decided** | the partner's requirements; cost per journey at their volume |
| 8 | **Load test** of the solver and match engine on a district-sized pool with concurrent users | **Not measured** at district scale (one-laptop numbers are in `SCALE.md`) | step 1 (multi-worker needs shared state) |
| 9 | **Real opportunity feed** in place of the seeded samples (a partner's own postings first; no scraping) | **Not decided** which source | a partner agreement |

## 4. What we will not claim
- No number for users, districts, latency at scale or savings that we have not measured. If asked: "Not measured."
- No affiliation with MY Bharat, the UP government or IIIT Lucknow.
- Rs 13.89 is our measured cost on our test journeys with our model and prices (`COST.md` method), not a quote for a deployment.
