# SevaSetu Opportunity Portal + Agent - plan

Status: 2026-12-05. Variant chosen by the team lead: **V3, all-in-one youth opportunity portal**, built on UC16.
Branch: `feat/opportunity-portal`, cut from `feat/naukri-borrow` (B1-B5) once that is merged.

## 1. The idea in one paragraph
Volunteering is the way in. A young person uploads a resume once, or types a Hinglish profile. They join community drives
through SevaSetu's crew engine. Each drive a host confirms adds to a **verified experience record**, which is UC16's
"record of each volunteer's experience" put to work. That record then unlocks upskilling programmes, workshops, internships,
fellowships and jobs in the same portal. Every opportunity type uses the same explained % match.

A personal agent works under a standing mandate the user sets once:
- **Job 1** reads the resume and researches the user's target field and skill gaps. It never researches the person.
- **Job 2** writes a tailored, ATS-friendly application for each new matching opportunity and submits it overnight within
  the mandate's rules.

The user gets a morning digest and can withdraw any application with one tap. Every line of a tailored resume traces back to
a line in the source resume or the verified record, and a no-invented-facts check gates every submission.

## 1a. Devil's-advocate scores and the framing they force
Four persona reviews scored each variant on the 6 official criteria. These are judgement on the published criteria, not an
official rubric.

| Variant | Total /60 |
|---|---|
| V0: current SevaSetu (crew solver, READY verdict, verified contributions) | **44** |
| V3-thin: V0 core plus a thin pathway | 39 |
| V3 full: six types built out | ~32 |
| V2: youth opportunities portal | 31 |
| V1: pure job portal plus auto-apply | 16 |

**The pitch therefore leads with V0.** The crew solver, READY verdict, safety roles and host-verified contributions come
first: "verified records for a whole crew". V3 enters only as what the verified record unlocks next, through the Seva
Passport and the skill-gap closer. The non-drive types stay thin:
- at most 90 seconds of the demo;
- at most 20% of build hours;
- 3-5 labelled sample rows per type;
- the word is "pathway", never "portal".

**Honest evidence limits:**
- **No hard evidence that volunteering gets youth hired.** A UCL study of 824 UK youths found no employment link.
- **No Indian fellowship we read requires prior community work.** This covers Gandhi, Teach For India and the Young India
  Fellowship.
- **What does exist is formal credit for community engagement:**
  - UGC asks for a 2-credit community engagement course;
  - Vidyanjali gives 1 credit per 45 h, up to 3;
  - NSS requires 240 h.
- **So the claim is "a verified record is what a 17-year-old lacks".**
- **Equity:** access to volunteering is skewed by social class (UCL). The verified record is a matching **boost**, never a
  gate, unless an organiser sets a hard minimum.

## 2. Decisions and how each risk was settled
| Risk | Evidence | Decision |
|---|---|---|
| Theme fit: a jobs-only portal is off-brief | UC11 (Rojgar Sangam job matching), UC09 (Unified Internship Platform) and UC06 (interview coach) exist as separate use cases. Shortlisted entries are "screened against the published criteria for that use case". Judge-panel scores: V0 44/60, V2 31/60, V1 16/60 (`da_judges.md`) | Volunteering and community projects stay the core and the entry point. Other types are reached through the verified record (A4). The demo opens with a drive, not a job |
| Pre-built code | Team lead: the event is multi-round and building before it is allowed | **Resolved by the team lead.** No organiser email. Build fully now |
| "Exact Naukri clone" | Naukri's terms reportedly forbid scraping; brand risk | Borrow flows and features only. Own name (SevaSetu), own design (The Ring), no Naukri assets |
| Auto-apply without approval | DPDP Act s.9(1) requires verifiable parental consent for under-18s, and s.9(3) bans "tracking or behavioural monitoring" of children. LinkedIn §8.2 and Workday §2 ban bots. Recruiters complain of floods (`da_regulator_recruiter.md`) | **Approval-by-policy, 18+ only.** The mandate is specific, time-boxed (max 30 days) and capped (per day and per organisation); a truth gate holds flagged lines; a morning digest shows everything; withdraw is one tap. **Under 18:** the agent only suggests and queues, a person taps to apply, and guardian consent is recorded. Applies only inside SevaSetu, never to external sites |
| Fabrication | An unguarded LLM tailoring pipeline had an unsupported claim in 96.7% of outputs; prompt-only guardrails still left 50% (Takano, arXiv 2608.26171) | A deterministic truth gate blocks submission. Each line must cite fact ids, and every number, date, organisation and skill in the line must appear in the cited facts. The LLM may only reword. Failing lines are dropped and shown in the UI |
| Researching people | DPDP s.3(c) exempts only data the person made public themselves; profiling risk | Job 1 researches fields, roles and skill gaps only. No searches on the person's name. Results carry citations |
| "100% accuracy" | - | We promise end-to-end test coverage and measured numbers (fabrication rate, ATS coverage, match quality), not 100% |
| Deep research latency at the venue | OpenAI deep-research runs can take minutes and stall (`da_user_competitor_build.md`) | Research uses a fast web-search model call with a 60-second cap. A replay cache, filled before the demo, covers Wi-Fi failure. Every LLM step has a deterministic fallback |

## 3. Opportunity types and what the agent may do
| Type | Auto under mandate (18+) | Under 18 | Why |
|---|---|---|---|
| Volunteer drive / community project | Opt in automatically; the organiser's crew engine still decides | Suggest only; one tap plus guardian consent | An opt-in only adds the person to a pool; the human organiser decides |
| Workshop (free, short) | Auto-enrol | Suggest only | Low stakes; seats are released if the user withdraws |
| Upskilling programme | Auto-enrol if free; one tap if it has a fee | Suggest only | The agent never commits the user's money |
| Internship | Auto-apply within caps | Suggest only | Within the mandate's stipend, city and organisation filters |
| Fellowship | One tap: the agent drafts, the user approves | Suggest only | Statements need the person's own voice and intent |
| Job | Auto-apply within caps (max 5 per day, 1 per organisation per 7 days) | Not shown to under-14s; 14-17 see only flagged non-hazardous roles, suggest only | CALPRA; recruiter floods |

(Refined further once `da_v3.md` (b) lands.)

## 4. Architecture
```
frontend (React, The Ring)
  /opportunities   search + filters across all types, explained match cards (B3 badge, B5 meter)
  /profile         resume upload -> parsed facts with source lines; strength meter; verified record
  /agent           mandate, research report (citations), "run overnight" (simulated clock), digest + withdraw,
                   tailored resume viewer (line -> source trace, ATS coverage before/after, truth-gate result)
  /post            organiser posts an opportunity of any type
  /applicants      B1 list for any opportunity type; decisions; host confirm -> verified record
backend (FastAPI)
  app/portal/models.py      Opportunity, Org, Profile, Fact, VerifiedRecord, Mandate, AgentAction, TailoredResume
  app/portal/seed.py        sample organisations and opportunities modelled on real public Indian programmes (labelled)
  app/portal/match.py       eligibility per type -> explained % match (parts, reasons, improve tip)
  app/portal/resume.py      PDF (pypdf) / DOCX (stdlib zip) / TXT -> text -> facts with line numbers (LLM + rule fallback)
  app/portal/research.py    Job 1: target-role research with citations (live web search | replay cache | offline notes)
  app/portal/tailor.py      Job 2: tailored resume from facts + truth gate + ATS keyword coverage
  app/portal/agent.py       mandate checks, per-type permissions, run_cycle(now), digest, withdraw
  app/applications.py       B1/B2/B4 apply loop, generalised from drive ids to opportunity ids
  app/trust.py, strength.py B3, B5
  existing: youth.py, solver/, evidence/ (cards, ledger), llm/ (client with record/replay, redact)
```
**Volunteer drives are not duplicated.** An adapter shows each existing TaskSpec as an Opportunity of type
`volunteer_drive`, so the crew solver, evidence cards, ledger and the 2:27 demo path stay unchanged.

**The verified record** is built from applications marked `host_confirmed`, plus confirmed evidence cards. It records hours,
roles, host-confirmed skills, and which drives the hours came from. Some fellowships and programmes set a minimum number of
verified hours, which the match engine checks as an eligibility rule.

## 5. Data model (shared Opportunity schema)
```
Org          id, name, kind (govt|ngo|company|institute|college), district, verified_by|None, sample: bool, modelled_on_url|None
Opportunity  id, type (volunteer_drive|workshop|program|internship|fellowship|job), org_id, title, summary,
             district|None, lat|None, lon|None, mode (onsite|remote|hybrid),
             skills_required[], skills_nice[], interests[], keywords[] (ATS terms),
             min_age, max_age|None, education_min (none|class10|class12|ug_student|graduate),
             domicile_up_required: bool, min_verified_hours: int,
             pay: {amount_min, amount_max, period (month|total|hour), kind (stipend|salary|fee|free)}|None,
             duration_weeks|None, start_date|None, end_date|None, slot|None (drives), seats|None, seats_taken,
             deadline|None, hazardous: bool, sample: bool, modelled_on: {name, url}|None, posted_at
Fact         id ("F12"), kind (education|experience|project|skill|certificate|language|achievement|verified),
             text, skills[], numbers[], orgs[], dates[], source_lines[int], verified: bool
Profile      youth_id, age, district, lat, lon, education, skills[], interests[], slots[], target_roles[],
             facts[], resume_text_lines[], guardian_consent|None
Mandate      youth_id, types[], keywords[], districts[] | remote_ok, min_pay, exclude_org_ids[], max_per_day=5,
             per_org_days=7, min_match=60, starts_at, expires_at (<= 30 days), active, consent_text, consented_at
AgentAction  id, youth_id, at, opportunity_id, kind (applied|enrolled|queued_for_approval|skipped|held_by_truth_gate),
             reason, tailored_resume_id|None, application_id|None, withdrawn: bool
Tailored     id, opportunity_id, lines[{text, fact_ids[], ok, problems[]}], ats_before, ats_after, keywords_hit[],
             keywords_missing[], gate: pass|held, model|"rules"
```
**Eligibility by type**, applied before scoring and never traded off:
- age limits;
- education minimum;
- UP domicile when required;
- deadline not passed;
- seats free;
- minimum verified hours;
- `hazardous` hidden from under-18s;
- `allow_minors` for drives.

**Match parts** (each type documents its own weights; they always sum to 100):

| Part | Drives (existing) | Other types |
|---|---|---|
| Skills | 40 | 40 |
| Availability | 25 | - |
| Schedule / start-date fit | - | 15 |
| Distance | 20 | - |
| Location / remote | - | 15 |
| Interests | 15 | 10 |
| Verified record | - | 20: relevant verified hours or roles |

## 6. Tests and measured numbers
- Backend unit tests per type: eligibility, match, posting, apply.
- Agent tests: truth gate (fabricated skill / number / organisation / date injected → held), mandate filters (type, city,
  pay, excluded organisation, caps, expiry), minor → queued only, digest contents, withdraw frees the seat and updates the
  timeline.
- **Labelled evaluation set:** 10 synthetic resumes × the seeded opportunities. Relevance labels are written from rules fixed
  before running, and checked into the repo. Reported numbers:
  - ATS keyword coverage before and after tailoring, counting supported keywords only;
  - fabrication rate from an independent checker (deterministic plus a second-model judge), target 0;
  - match quality as precision@5 and nDCG@5 against the labels.
- **Playwright e2e of the full journey:** resume upload → volunteer drive → host confirms → verified record → internship
  unlocked → mandate → run overnight (simulated clock) → digest → withdraw. Run on both laptops.

**Measured so far (5 Dec 2026, synthetic, rubric-labelled; full log in backend/eval/portal/JOURNAL.md):**

| Match eval, 24 synthetic profiles × 34 opportunities | Baseline (R0) | Final (R3) |
|---|---|---|
| DEV (16 profiles) precision@10 / nDCG@10 | 0.5625 / 0.8407 | 0.6375 / 0.9632 |
| BLIND (8 profiles, read once per round, never tuned on) precision@10 / nDCG@10 | 0.6143 / 0.8319 | 0.6571 / 0.9594 |
| Ineligible opportunity ranked as open | 0 | 0 |
| Volunteer-drive score parity with the original engine | 0/160 mismatches | 0/160 |
| Match latency, median / p95 | 15.5 / 18.7 ms | 14.9 / 21.9 ms |

Honest limits: the 816 labels come from a written rubric (rubric.md, fixed before any engine run, 20 labels hand-checked,
4 corrected by two rule amendments made before the first run), so this measures agreement with stated rules, not real
user outcomes. Most of the nDCG gain is round 3, which moved the engine toward the rubric's "open entry-level counts as
plausible" assumption. With 8 BLIND profiles, differences near 0.01 are noise. The precision@10 ceiling is about 0.70
because most profiles have fewer than 10 relevant rows.

## 7. Demo script (3-5 min) - outline
1. A 19-year-old in Kanpur Dehat uploads a resume. The parsed facts appear, each with its source line; the strength meter
   shows "add Sunday morning → 3 more projects".
2. Opportunities: a community drive tops the list with an explained 82%. A fellowship shows **"locked: needs 12 verified
   hours"**.
3. They apply to the drive. The organiser sees the B1 breakdown and seats them in a crew, which reaches READY. A host confirms
   the work, and the verified record now shows 14 h.
4. The fellowship unlocks. The user sets a mandate (internships and workshops, Kanpur or remote, stipend ≥ Rs 5,000, exclude
   one organisation, 30 days).
5. "Run overnight": the agent applies to 3 internships and enrols in 1 workshop, holds 1 tailored resume at the truth gate
   (shown in red), and queues the fellowship for one tap. The morning digest shows it all; one application is withdrawn with
   one tap.
6. Trust and responsible AI: never-pay strip, verified badges, under-18 path, the numbers from §6. Closing line: "AI reads and
   drafts, rules check, people decide, and nothing is called verified without a host."

## 8. Judge Q&A (additions to NAUKRI-COMPARISON.md)
1. **"Isn't this UC11 or UC09?"** No. Volunteering is the way in. The thing that unlocks the other types is UC16's verified
   experience record, which neither UC11 nor UC09 asks for.
2. **"Naukri's Neo already auto-applies."** Neo acts on self-declared profiles, for paying users, on one site. Our agent works
   from host-verified facts, and every line is traceable. A truth gate blocks invented claims, under-18s never get automatic
   applications, and every action appears in a digest with one-tap withdraw.
3. **"Overnight auto-apply is risky."** It is approval-by-policy: a time-boxed, capped mandate, 18+ only, inside our platform
   only, fully logged, and reversible with one tap.
4. **"Do you research people?"** No. We research roles and fields, with citations. Nothing searches a person's name.

## Backend integration notes (2026-12-05)
- One apply flow (`applications.py`) serves every type. Status wording for non-drive types: in_crew = "Selected / Enrolled", standby = "Waitlisted", not_needed = "Not selected this time" (`status_label` on the application).
- Guards for non-drive types: duplicate 409, seats full 409 (workshops/programmes hold a seat from application, other types from in_crew), locked 422 with the reason, overlapping workshop/programme/drive dates 409 `slot_conflict`. MAX_ACTIVE=3 is a drive cap for the youth's own applications; the agent is governed by the mandate caps.
- host_confirm feeds the verified record: hours default 4 (drive), 3 (workshop), 0 otherwise (an explicit `hours` always wins).
- Approving a queued action keeps it (`approved=true`) and adds a new applied/enrolled/opted_in entry (`approves` = the queued id); approvals do not count toward the agent's daily cap.
- Internship, fellowship and job applications get a Seva Passport when the youth has verified hours; the organiser view shows the server-side verify result.
