# Judge Q&A - SevaSetu (UC16)

Short honest answers. Every number comes from a committed file named next to it. If a number is not in a committed file the answer says "not measured". All data is synthetic; nothing here is field impact.

## A. The scam shield

**Q: How accurate is the scam shield?**
On two blind sets of 30 synthetic postings each (15 scam, 15 legit), the hybrid (rules plus AI review, as the app runs) held every scam on both sets. Side by side, scored once each:

| | Set 3 (Claude-written, 12 of 30 Hindi/Hinglish) | Set 4 (GPT-written, `cx/gpt-5.6-luna`, 4 Hindi cases all scams) |
|---|---|---|
| **Hybrid** precision (95% Wilson) | 0.938 (0.72-0.99) | 1.0 (0.80-1.0) |
| **Hybrid** recall (95% Wilson) | 1.0 (0.80-1.0) | 1.0 (0.80-1.0) |
| Hybrid TP/FP/FN/TN | 15/1/0/14 | 15/0/0/15 |
| **Rules only** precision | 0.857 (0.49-0.97) | 1.0 (0.76-1.0) |
| **Rules only** recall | **0.400** (0.20-0.64) | **0.800** (0.55-0.93) |
| Rules only TP/FP/FN/TN | 6/1/9/14 | 12/0/3/15 |
| AI only precision / recall | 1.0 / 1.0 | 1.0 / 1.0 |

Sources: `backend/eval/scam/BLIND3_RESULT.md`, `backend/eval/scam/BLIND4_RESULT.md`. Blind sets 1 and 2 (`BLIND_RESULT.md`, `BLIND2_RESULT.md`) are history only and rules-only; we do not quote them as current.

**Q: Why should we trust a perfect score?**
We would not either. Caveats, quoted from the result files:
- "n=30, all synthetic. The intervals are wide; recall 1.0 means 'at least about 0.80' at 95%."
- Set 3: "**Same model family.** The set was written by a Claude model (Sonnet subagent), and the classifier is also Claude Sonnet. LLM-written scams are likely easier for an LLM to recognise than real-world posts, so the AI-only and hybrid numbers are probably optimistic."
- Set 4: "The author is still an LLM, so its scams may be more stereotyped than real ones. Rules-only recall was 0.80 here against 0.40 on set 3, which suggests this set is easier."
- Set 4: "The brief asked for at least 10 Hindi/Hinglish cases; the model wrote only 4, all scams, all Devanagari. So set 4 has **no Hindi legit hard negatives**. Hindi false positives were tested only in set 3."
- Set 4: "Different-family judge: not done yet." The judge on both sets was `cc/claude-sonnet-5-5`.
- Both sets are spent. We do not tune on them.

**Q: What happens with no internet or no model?**
The app falls back to rules only and the Trust page badge says "rules-only check". Honest numbers for that case: recall 0.40 on set 3 and 0.80 on set 4. In `replay` mode every new posting is rules-only because a new posting is never in the cache. Source: `docs/HACKDAY.md`, BLIND3_RESULT.md.

**Q: What did it get wrong?**
Set 3: one false positive (d01), a government recruitment notice with a nominal exam fee paid on the official portal. The rules' fee signal held it; the AI rated it 0.07, but by design "the AI cannot release a rules hold", so an organiser must release it. Set 4: none. The rules missed 9 of 15 scams on set 3 and 3 of 15 on set 4.

**Q: Does a hold punish the organiser?**
A hold is a pause for a person to look, not a verdict. An organiser can release it with a written resolution on the Trust page. The AI only adds holds; it needs a quote that is a verbatim span of the posting.

## B. Match, resumes, fabrication

**Q: How good is the opportunity matching?**
24 synthetic profiles (DEV 16, BLIND 8) x 34 opportunities across 6 types, graded 0/1/2 by a written rubric. Source: `docs/EVAL_RESULTS.md`, `backend/eval/portal/results/round-3.md` and `round-4.md`.

| metric | Baseline R0 DEV / BLIND | Round 3 DEV / BLIND | Round 4 (latest file) DEV / BLIND |
|---|---|---|---|
| precision@10 | 0.5625 / 0.6143 | 0.6375 / 0.6571 | 0.6375 / 0.6571 |
| nDCG@10 | 0.8407 / 0.8319 | 0.9632 / 0.9594 | 0.9628 / 0.9594 |
| ineligible ranked as open | 0 / 0 | 0 / 0 | 0 / 0 |
| volunteer-drive parity with original engine | 0/160, 0/80 | 0/160, 0/80 | 0/160, 0/80 |
| latency median / p95 (ms) | 15.5 / 18.7 (DEV) | 14.9 / 21.9 (DEV) | 18.0 / 25.6 (DEV) |

Round 4 is the organiser-response nudge, not a relevance round (`JOURNAL.md`). Caveats, quoted: "the labels share assumptions with the engine (the rubric is not independent ground truth), the set is small (BLIND is 8 profiles, so a 0.01 move is one item), and round 3 moved the engine toward the rubric's 'open entry-level opportunity' assumption." "The precision@10 ceiling is about 0.70 because most profiles have fewer than 10 relevant rows." "These are proxy numbers on synthetic data, not measured user outcomes."

**Q: What is the fabrication rate of tailored resumes?**
Source: `backend/eval/portal/results/tailor-2026-12-05.md`.

| condition | DEV lines fabricated | BLIND lines fabricated |
|---|---|---|
| Rules path with the truth gate (shipped default) | 0.0% (0/157) | 0.0% (0/80) |
| LLM, prompt-only, after the gate | 0.0% (0/52) | 0.0% (0/51) |
| LLM, prompt-only, before the gate | 0.0% (0/54) | 0.0% (0/56) |
| LLM unguarded, naive prompt | 32.0% (57/178) | 37.4% (64/171) |

Caveats, quoted or close to: "A zero in B means none in 110 lines, not zero in general (95% upper bound near 3% by the rule of three)." One model (Claude Sonnet 5.5), 12 + 12 pairs, temperature 0. The checker is rule-based and shares the notion of "claim" (number, date, name, skill) with the gate, though the code is separate; it does not see number words or skills outside its lexicon. The naive-prompt rate is "mostly embellishment with generic terms, only a few invented numbers or names" (30 of the 57 DEV flagged lines carry "community"). The gate "rejected 7 lines the checker finds traceable (false holds)". Takano et al. 2026 (arXiv 2608.26171) report 96.7 percent and 50 percent on their task; "our rows B and D are our own measurement on a different task, model and checker, and do not reproduce theirs."

**Q: Does tailoring improve ATS keyword coverage?**
Not on our synthetic set: "all" is 0.139 before and 0.139 after on DEV (48 pairs) and 0.127 to 0.127 on BLIND (21 pairs). Reason in the file: synthetic resume wording already matches the opportunity vocabulary, so "the synthetic set shows no ATS gain from tailoring". A hand-written supplement (3 prose resumes x 12 opportunities, 36 pairs) went 0.28 to 0.37. Coverage counts only keywords the person has a true fact for, so it cannot be raised by an invented skill. We do not claim an ATS gain.

**Q: Does the crew planner actually work?**
10 synthetic drives, 80 synthetic volunteers. Source: `docs/EVAL_RESULTS.md`, `docs/eval_report.json`.
- Ready drives: SewaCircle 7/10 (95% paired bootstrap [0.4, 0.9]), careful-organiser baseline 7/10, nearest-skill 1/10, random 1.5/10.
- Dropout robustness: 0.760 vs 0.153 for nearest-skill (delta +0.607, [0.323, 0.867]); ties the careful organiser.
- Fairness vs the careful organiser: repeat-pick share -0.197 [-0.310, -0.093], exposure Gini -0.040. Role coverage is tied across all methods.
- Honest reading, quoted: "as ready as a careful organiser, automatically, and fairer." The harness itself lists 7 misses, including tasks where a random roster was marginally fairer and three not-ready drives that fail for every method.
- Caveat: n = 10 tasks, intervals are paired task-bootstrap ranges, descriptive only.

**Q: How accurate is role extraction from the brief?**
30 synthetic briefs (12 Hindi, 10 English, 8 Hinglish): Claude Sonnet 5.5 role recall 1.00, precision 1.00, exact counts 1.00, 0 failures (`docs/extraction_claude_sonnet_5_5.json`, `PROJECT_REPORT.md`). Caveat from the report: "the briefs were written by the same team that wrote the prompt and state counts explicitly, so this is an easy test; a harder, independently written set is needed before claiming extraction accuracy." A local 7B model got recall 0.932 and Hindi 0.87 (`docs/LOCAL_MODEL_RESULTS.md`).

**Q: Do the organiser response scores measure real behaviour?**
Not measured. The organisation reply histories are invented sample data, labelled as such in the app (`responsiveness.py`), so there is no accuracy number to quote.

## C. Design and responsibility

**Q: Is the AI deciding who gets chosen?**
No. AI reads messy text (briefs, resumes, host notes) and drafts. A CP-SAT solver decides rosters. A host confirms contributions. In plain words the solver first fills every must slot, then the should slots, then prefers giving newcomers a turn and avoiding people picked 3 or more times in the last 90 days; a standby keeps coverage if one person drops out (`backend/app/solver/cp_sat.py:8-14`, weights at `:35-46`, fairness window `:33`). Safety-critical roles (first aid, disaster response, driving) accept only host-checked skills. Source: `README.md`.

**Q: What does the AI add over a careful organiser?**
Not better crews. On 10 synthetic drives the planner is READY on 7, and so is a careful-organiser baseline that keeps one backup per role (7/10); nearest-skill gets 1/10 (`docs/EVAL_RESULTS.md`). Against the careful organiser it picks fewer heavily-used volunteers (repeat-pick share -0.20, interval -0.31 to -0.09) and has slightly lower exposure inequality (Gini -0.04); the harness also lists 7 misses, including drives where a random roster was marginally fairer. And the planner is a solver, not the AI. What the AI adds is the reading: a Hindi or Hinglish brief becomes editable roles, each tied to the phrase it came from, in about 4 s live (`docs/v8/TIMINGS-LIVE.md`, row 7: 4.3 s), with names and phone numbers masked first. The rest is automation a careful organiser does by hand: a reason for every pick, a standby for every critical role, the recruit request when a drive cannot run, and a re-plan when someone drops out. Time saved for a real organiser is **not measured**.

**Q: What stops the agent applying to everything in the user's name?**
A mandate the user sets: types, pay, excluded organisations, up to 30 days, capped per day (default 5) and per organisation (default window 7 days). 18 and over only; under 18 the agent only queues suggestions and guardian consent is recorded. It acts only inside SevaSetu. Everything is in a digest with one-tap withdraw. Source: `docs/AGENT-PORTAL-PLAN.md` sections 2-3.

**Q: Do you research people?**
No. The research step takes only target roles, skills and district; no name, phone, email or resume text. Source: `app/portal/research.py`.

**Q: How is this different from MY Bharat, Naukri, UC11, UC09?**
We position as a complement, not a replacement (ADR-002): an organiser-side crew planner and a host-verified record. We found no organiser-side team formation on MY Bharat's official pages, "not found, not proof of absence". Volunteering is the way in; the verified record is what unlocks the other types. Source: `ADR.md`, `docs/AGENT-PORTAL-PLAN.md`.

**Q: Does volunteering get young people hired?**
We have no evidence that it does. The plan file says: a UCL study of 824 UK youths found no employment link; no Indian fellowship we read requires prior community work. What exists is formal credit for community engagement (UGC 2-credit course, Vidyanjali, NSS 240 h). Our claim is narrower: "a verified record is what a 17-year-old lacks", used as a matching boost, never a gate unless an organiser sets a minimum. Source: `docs/AGENT-PORTAL-PLAN.md` section 1a.

## D. Known limits (say these before we are asked)

| Limit | Detail |
|---|---|
| QR not scanned on a real phone | The passport QR and verify page work in tests and in a mock-mode browser run, but no real phone scan has been done yet. The 30-second phone test is in `docs/HACKDAY.md`. |
| Passport uses HMAC | Only the issuing server can verify. A real deployment would sign asymmetrically (Open Badges 3.0 / W3C Verifiable Credentials). The default key is a demo key. Source: `app/portal/passport.py`. |
| Excel export has no taxonomy id | Reported by the team; the repo has no Excel export code, so there is no committed file or number behind it. Treat as a known gap. |
| Agent "now" default is real time in places | `POST /api/agent/run` defaults to the fixed demo clock (`demo_now()`, 8 Dec 2026 09:00), but the digest (`agent.py`, `now = now or datetime.now()`) and the mandate's "inactive" check (`agent_api.py`, `datetime.now()`) use the real clock when no time is passed. The two clocks can disagree; pass an explicit `now` for a repeatable demo. |
| `X-Demo-Role` is not authentication | The caller picks its own role by header; any client can send any role. `youth_id` is a random id kept in the browser. Real deployment needs an authenticated identity. Source: `app/capabilities.py`, `app/applications.py`. |
| All data is synthetic | Volunteers, drives, organisations, opportunities, resumes, scam postings. Verification statuses are demo statuses. Organisation reply histories are invented. |
| Prepared-code rules unconfirmed | ADR-001: the organisers did not state whether code built before the event is allowed. The team lead decided to build now; no organiser email was sent. Follow whatever the organisers say on the day (`docs/HACKDAY.md`). |
| Organisers' OpenAI key untested | No real OpenAI key was used before the event. The OpenAI path ran on a GPT stand-in (`cx/gpt-5.6-luna`) through a gateway on 6 Dec and matched Claude on extraction, scam sets and truth gate (`docs/v8/OPENAI-PATH.md`). The other model numbers above are from `cc/claude-sonnet-5-5` via a gateway. |
| Different-family judge not done | Scam sets 3 and 4 were both judged by Claude. |
| Mock mode shows less | `?mock=1` cannot show the NOT READY gap drive or the "rules + AI check" badge (`TIMINGS.md`). |

## E. Numbers we do not have

"Not measured": real-user outcomes of any kind; field impact; response-time score accuracy; real-world scam recall; scam shield with a non-Claude judge; ATS gain on real resumes beyond the 36-pair hand-written supplement; latency of the live LLM path on the stage network; fabrication rate with the organisers' actual OpenAI model (only the stand-in `gpt-5.6-luna` was run, `docs/v8/OPENAI-PATH.md`).

---

# Round 2: harder questions (added 2026-12-05)

Same rules as above: short honest answers, every fact points at a file in this repo (paths relative to the repo root; `file:line` where a line matters), and "we have not done that" is said plainly. All data is synthetic and nothing here is a field result. The data-protection mapping behind section F is in `docs/v8/DPDP-MAPPING.md` (read it before answering anything about the law; it is a design mapping, not a compliance claim).

## F. Privacy and minors

**Short answer:** Not yet compliant: consent is a ticked box, not a verified parent (`frontend/src/Profile.tsx:129`; `docs/v8/DPDP-MAPPING.md` is a design mapping, not a compliance claim). Under 18, no model call is made without consent on file and the agent only queues suggestions and never submits (`README.md:89`; `backend/app/portal/agent.py:229-232`).

**Q: Is the guardian consent verifiable, the way the DPDP Act asks for children's data?**
No. Consent is a checkbox the young person ticks themselves ("My guardian has agreed that I may use this pathway", `frontend/src/Profile.tsx:127`), and the guardian page is opened with the same browser-made `youth_id`, so anyone holding that id can grant or revoke (`backend/app/portal/guardian.py:6`). Nobody checks that the person pressing the button is an adult or a parent. What exists is the gate behind the checkbox: an under-18 profile without consent gets no queued applications, and `approve()` re-reads consent at the moment of the tap (`backend/app/portal/agent.py:546-547`). Details and the law's wording: `docs/v8/DPDP-MAPPING.md`.

**Q: What stops a 16-year-old being put on a first-aid crew without parental consent?**
The same rule on every path (5 Dec, after a red-team found the Applicants page skipped it). The crew planner seats an under-18 only on a drive that allows minors and only with consent recorded (`backend/app/solver/cp_sat.py:288`, shared with `metrics.is_eligible`). On the organiser's Applicants page, "In crew" and "Standby" are refused (HTTP 409, reason shown in English and Hindi, buttons disabled) for an under-18 with no recorded guardian consent, and a first-aid skill the person only declared needs a host to tick "I checked this safety skill in person", which is written into the application's timeline (`backend/app/applications.py`, `crew_gate`; `backend/tests/test_crew_gate.py`; `frontend/scripts/e2e-crew-gate.mjs`). The agent never applies for an under-18 without consent (section C). The limit from the question above still holds: the consent itself is a checkbox, not a verified parent.

**Q: What stops a 14-year-old from lying about their age?**
Nothing. Age is a number the person types; the API accepts 10 to 60 (`backend/app/portal/api.py:112`). Matching then refuses anyone under 16 (`backend/app/youth.py:18,117`), but the profile is still stored. We have no age verification and have not designed one.

**Q: What personal data of a minor do you hold, and where?**
A profile (age, district, education, skills, interests, free slots, resume lines, extracted facts, consent flag: `backend/app/portal/models.py:112-129`), the agent's action history, and applications. These sit in process memory and are lost on restart or reset (`backend/app/portal/profiles.py:1-4`). Two things do reach disk: model answers in `backend/data/llm_cache` (git-ignored apart from older tracked entries, `.gitignore`; keyed on the redacted prompt, `backend/app/llm/client.py:91`) and the evidence ledger journal, which is append-only and holds volunteer ids, not names (`backend/app/schemas.py:428-443`).

**Q: Does a child's personal data go to an AI model?**
Some of it can. Phone, email, Aadhaar, PAN, UPI and long account numbers are masked by regex before model calls (`backend/app/llm/redact.py:3-19`). Person names are not detected by that file; the 61k-name gazetteer that masks Latin-script names is applied on the organiser-side brief and host-notes path (`backend/app/llm/extract.py:41,128`) but we did not find it on the youth-side calls (voice, interview, tailoring), which use `redact()` only (`backend/app/portal/voice.py:400`, `backend/app/portal/interview.py:311`). The gate is designed toward the Act's consent-first rule, not compliant with it: for an under-18 without guardian consent (or no profile) the voice reader never calls the model and uses rules only (`backend/app/portal/voice.py:11,446`), and since 5 Dec the same holds for the interview questions, the coach's feedback, the background interview warm-up (from `/match` and from a resume upload) and the optional AI resume read (`backend/app/portal/interview_api.py:54,70,87`; `backend/app/portal/api.py:137,251,270,287`). The screen says "waiting for guardian consent" where an AI answer would be, and the rules score and rules questions still work. Consent is read at each request, so a grant lifts the gate and a revoke brings it back. With consent, or for an adult, a name typed into the voice box or an interview answer can reach the model, and the answer text is redacted but not name-masked. What the gate does not cover: a profile save and a resume upload still store the data before any consent, and the consent is the unverified checkbox, so there is no verified guardian behind it. Resume parsing is rules-only unless `SEWA_PORTAL_LLM=1` (`backend/app/portal/resume.py:255`); the agent's tailoring runs the rules path (`docs/v8/TIMINGS-LIVE.md`, row 35). The masking is documented in the code itself as "defence-in-depth, NOT a guarantee" and was measured only in unit tests, not on real data.

**Q: Can a parent or a young person delete their data or download it?**
Yes, in the demo, and we say what that does and does not mean. A "Download my data" button on the profile page saves one JSON file with everything we hold for that `youth_id`: profile, consent and its log, verified hours, applications, the agent's history, and issued passports. A "Delete my data" button, behind a typed DELETE, removes all of that for that person, and any Seva Passport already shared then shows **revoked** on the verify page (not valid, not merely invalid). For an under-18 the guardian page has the same two buttons. Only the youth-facing demo role can use them; an organiser gets a 403 (`backend/app/portal/erase.py`, `backend/app/capabilities.py`). What is left: a revocation record with only the passport id and a time, no personal data. The append-only ledger is not touched, because it is about the volunteer roster and the apply loop never writes to it, so no ledger entry is tied to a portal profile; saved model answers are filed by a prompt hash with no person attached, so they cannot be tied to anyone either. The new LLM usage log holds only timestamps, token counts and cache hit or miss, no text and no identifier, so there is nothing to erase there. What we have **not** done: any identity check (anyone with the browser's `youth_id` can download or delete it), a retention period, a 90-day process, or a way to un-share a link or file already handed out. Withdrawing guardian consent still leaves the record in place (`backend/app/portal/guardian.py:7-8`); erasure is the separate button. We call this designed toward the DPDP rights of access and erasure, not compliant. Details: `docs/v8/DPDP-MAPPING.md`, rows 11 and 12.

**Q: Do you track children or show them ads?**
We found no advertising or analytics code in `frontend/src` or `backend/app` (a search for common analytics, pixel and ad-network names found nothing relevant), and the product has no ads. We do keep a per-person history of what the agent suggested and did, shown back to the person and their guardian (`backend/app/portal/guardian.py:143-185`). Whether that counts as "behavioural monitoring" under section 9(3) is a legal question we have not put to a lawyer.

**Q: What is hidden from under-18s?**
Hazardous opportunities never reach a minor or a guardian page, and jobs are hidden under 14 (`backend/app/portal/agent.py:219-225`; `backend/app/portal/guardian.py:162`). Under 18 the agent never auto-submits: it queues one-tap suggestions only with consent on file, otherwise it skips with "guardian consent needed" (`backend/app/portal/agent.py:229-232`). Drives also have to allow minors (`backend/app/youth.py:120`).

## G. When the AI is wrong

**Q: What if the AI reads the Hindi brief wrong and the crew is built on it?**
A person reviews the extracted roles before anything is solved, each role points at the words it came from, and a role needing a skill we do not track stays unresolved with nobody assigned (`README.md`, "How it works"; `docs/v8/DEMO-SCRIPT.md` beat 1f "Review the AI draft"). Measured extraction was perfect on 30 briefs, but the report itself calls that set easy and team-written (`docs/v8/JUDGE-QA.md` section B, `PROJECT_REPORT.md`). We have not tested briefs written by people outside the team.

**Q: What if the scam shield misses a scam, or blocks an honest organiser?**
Misses happen: rules alone missed 9 of 15 scams on set 3 and 3 of 15 on set 4 (`backend/eval/scam/BLIND3_RESULT.md`, `BLIND4_RESULT.md`), and real-world recall is not measured. A false hold is a pause, not a verdict: an organiser can release it with a written reason (`backend/app/trust.py`, `backend/app/portal/scamai.py` docstring: the AI "can add a hold, never clear a rules hold"). The one false positive we saw is described in section A.

**Q: What if a host confirms hours that never happened?**
The system cannot tell. The rule checks compare claimed hours with the attendance sheet and the ledger is hash-chained, but the project's own description is that the chain "shows edits, not truth" (`docs/v8/ONE-PAGER.md` item 4; `docs/v8/ARCHITECTURE.md`). A dishonest host and a dishonest organiser can still agree on a lie. Nothing is called verified without a host, which moves the trust to the host; it does not remove it.

**Q: What if the match is wrong for a young person?**
Every match shows its reasons, and locked opportunities show why they are locked; ineligible opportunities were ranked open 0 times in the eval (`docs/EVAL_RESULTS.md`, pathway match table). The ranking quality numbers are proxy numbers against a rubric that shares assumptions with the engine, so precision@10 of 0.64 to 0.66 is not a user outcome. We have not measured whether anyone acted on a wrong match.

## H. Cost per user

**Short answer:** Rs 13.9 per full demo journey is Claude Sonnet 5.5 at Anthropic list price, median of 3 live runs (`docs/v8/COST.md:3`); Rs 1.4 to 1.6 on `gpt-5.6-luna` is an ESTIMATE, not a measured run (`docs/v8/COST-GPT.md`). Who pays is not decided (section O). Projected arithmetic only: 1,000 journeys a month would be Rs 13,890 on Claude Sonnet 5.5 and Rs 1,390 to 1,550 on `gpt-5.6-luna` (`docs/v8/SCALE.md:87`, `docs/v8/COST-GPT.md:55`).

**Q: What does it cost to serve one young person?**
About ₹13.9 per demo journey (median of n=3 live journeys on 5 Dec 2026: ₹13.58, ₹13.89, ₹13.96, each 12 model calls; `docs/v8/COST.md`. Anthropic list price for Claude Sonnet 5.5 as of 5 Dec 2026, $2 per million input and $10 per million output tokens; USD/INR 93.0431, RBI reference rate of 4 Dec 2026). That is 12 live model calls, 31,411 input and 8,308 output tokens, measured from the provider's own usage field on the first run of the demo path with every answer live; the per-flow split below is from that run. Per flow: resume parse and pathway match 0 calls; role extraction 2 calls ₹1.96; contribution-card draft 1 call ₹0.92; voice profile 1 call ₹0.65; mock interview 6 question calls ₹8.32 plus 1 scoring call ₹1.12; scam review 1 call ₹0.62. The three stage-path flows (extraction, card draft, scam review) are ₹3.49 of it. Caveats: n=3 runs of one scripted journey; this is list price, not what we pay (our gateway sits in front of a subscription); answers served from the saved cache cost nothing; the 6 interview-question calls are not repeats: 3 top cards are prepared after the resume upload, 1 more when the voice chips reorder the top 3, and up to 3 (2 in all three runs) after the host confirms hours, because the verified record is part of the question text (replayed offline in `backend/tests/test_interview_precompute_dedupe.py`; no card is prepared twice for the same record); the 2 extraction calls are the story page and the console reading the same sample brief, and only live mode, which skips the saved cache, pays twice (read from the code, not re-measured); the after-hours preparation is a tunable trade-off: dropping it saves ~half the interview cost (estimate) at the price of a ~6 s first open, and we keep it; a real user's journey will differ, and failed or retried calls are not counted.

**Q: And if we run it on an OpenAI key instead of Claude?**
Estimate, not a measured journey: about ₹1.4 to 1.6 per journey on `gpt-5.6-luna` at OpenAI list price ($0.20 / $1.20 per million tokens, same 12-call journey, same 93.0431 rate); only extract and draft have GPT token counts, the other flows use the Claude counts as a stand-in, and on other OpenAI models it ranges from about ₹0.6 to ₹38 per journey depending on the model (estimate, see the table in the doc). Details and what is not measured: `docs/v8/COST-GPT.md`.

**Q: Could the model bill run away?**
Repeated inputs are answered from an on-disk cache keyed on the exact prompt (`backend/app/llm/client.py:91-109`), each AI step has an off switch (`SEWA_VOICE_AI`, `SEWA_INTERVIEW_AI`, `SEWA_SCAM_AI`) and a rules fallback, and `replay` mode makes zero live calls. We have not built per-user quotas or rate limits, so an open public deployment would need them.

## I. Scale

**Short answer:** On one laptop with synthetic data, 1,000 volunteers take about 0.6 s median for a drive of up to 10 roles; 5,000 volunteers take 6 to 100 s and the solver can say "Could not decide in time". 100 concurrent users was not run (`docs/v8/SCALE.md:46`, `:40`; details in the "Have you measured how it scales?" answer below).

**Q: Will it work for a whole district, or all of Uttar Pradesh?**
Not tested at district scale. Everything lives in one process in memory (`docs/v8/ARCHITECTURE.md`, "Data and state"), there is no database and no multi-worker setup; the one-laptop load numbers are in the next question and `docs/v8/SCALE.md`. Beyond that we have only run 80 synthetic volunteers over 10 drives and 24 synthetic profiles over 34 opportunities (`docs/EVAL_RESULTS.md`).

**Q: How fast is the solver, and where does it stop being fast?**
On the stage path "Plan the crew" took 0.5 s live and the verdict screen 0.5 to 1.4 s, including page work (`docs/v8/TIMINGS-LIVE.md` rows 2-4). The match engine had a median of 18.0 ms and p95 of 25.6 ms over 34 opportunities (`docs/EVAL_RESULTS.md`, round 4). The roster solver has a time budget (default 10 s, split across three passes: `backend/app/schemas.py:289`, `backend/app/solver/cp_sat.py:111`). For team-up with 96 people the solver stopped on that time limit rather than proving optimality in 3 of 3 runs, and its own eval notes it was strictly better than greedy in only 1 of 3 seeds there (`docs/TEAMS-EVAL.md`). Not tested: pools in the thousands, concurrent users, or the p99 on a real server.

**Q: Have you measured how it scales? (added 6 Dec)**
Yes, on one laptop with synthetic data, and the numbers are in `docs/v8/SCALE.md`. A crew plan for a drive of up to 10 roles from 1,000 volunteers takes about 0.6 s (worst 2 s); at 5,000 volunteers it takes 6 to 100 s and for bigger drives the solver can run out of its time budget, which is our first bottleneck. Until 6 Dec that showed as a wrong NOT READY; it now says "Could not decide in time" and is never READY or NOT READY (`backend/tests/solver/test_solver_unknown.py`). Matching is linear: about 0.27 ms per opportunity per person (2.8 s against 10,000). One process answers about 20 crew plans per second and showed medians of 0.25 to 2.4 s at 50 concurrent users; 100 users was not run. Projected, not measured: 1,000 journeys a month would be about Rs 13,890 of model cost at Rs 13.89 each. Still not measured: a real database, more than one process, real data.

**Q: What happens if the process restarts mid-drive?**
Profiles, applications, agent history, passports and trust holds are in memory and disappear (`docs/v8/ARCHITECTURE.md`, "Data and state"). The ledger journal and the model cache survive. This is acceptable for a demo and not for a deployment; a database is the first thing a pilot would need.

See also section W (hard questions) for the spoken versions of the hardest judge questions.

## J. Offline and low connectivity

**Short answer:** It needs our server; with the model down every AI step falls back to rules and the page says so. We ran an emulated phone test (`docs/v8/low-end/LOW-END.md`: CPU x6, 3G-like network), which is emulation, not a real device, and no bundle size was measured (`LOW-END.md:6,11`).

**Q: Does it work with poor internet in a village?**
Partly, and we have not tested it on a real weak connection. If the model is unreachable every AI step falls back to rules (rules parser, rules tailoring, rules-only scam check; `docs/v8/ARCHITECTURE.md`, LLM section), and `replay` mode answers only from cached model answers, so a new posting is checked by rules alone with recall of 0.40 and 0.80 on our two scam sets (`docs/HACKDAY.md`, "Switching LLM providers" and "Offline stage"; `backend/eval/scam/BLIND3_RESULT.md`). The app itself still needs to reach our server; we found no service worker or offline-first mobile client in `frontend/`.

**Q: Show me the AI on my own sentence.**
Gladly, when the model is reachable: on stage we run `ops\start.ps1 -Stage`, which forces `record` mode and goes red unless one input that can never be cached gets a live answer (`docs/HACKDAY.md`, Stage mode). Type any brief in the console; the label above the roles names the model that answered and marks a saved answer "saved earlier" (or "made a moment ago, reused" when this same server produced it live minutes before, `docs/v8/AI-SOURCE-LABEL.md`), and the other AI steps carry the same live / saved / rules distinction. If the venue internet is down we switch to `replay` and say so before the demo: then only prepared inputs have model answers ("saved earlier"), and a new sentence gets the honest "AI is offline right now" box with manual role entry, never a made-up draft. We will not call a saved answer live.

**Q: What is mock mode, and is it the offline product?**
No. `?mock=1` swaps the API for scripted answers so the screens run with no backend or model; it is an emergency stage fallback and it cannot show the NOT READY gap drive or the "rules + AI check" badge (`docs/v8/ARCHITECTURE.md`, Frontend; `docs/v8/TIMINGS.md`).

## K. Why not Naukri, Internshala or MY Bharat?

**Q: Why not just use Naukri or Internshala?**
The repo contains no comparison with either, so we make no claim about them. Our scope is the organiser-side step for volunteering and community drives (crew, standby, safety roles, host-verified record), not a job or internship board (`README.md`; `docs/v8/ONE-PAGER.md`).

**Q: MY Bharat already has 2 crore youth. Why would anyone use this?**
We do not compete on discovery, registration or scale. From public documents only, we found no per-role crew needs, standby planning or "can this drive run?" verdict in MY Bharat's event flow, which ends in a list an officer approves one person at a time ("not found" is not proof of absence; `docs/MYBHARAT-COMPARISON.md`). The same file names the real risk: a news report puts AI skill mapping on MY Bharat's roadmap, so simple matching may arrive there. Our position is a complement, not a replacement (`ADR.md`, ADR-002).

**Q: Could MY Bharat or a government team simply build this themselves?**
Yes, and nothing here prevents it. The part we think is defensible is the crew-level constraint problem (coverage plus standby plus safety gating plus rotation), which is a solver problem, not a matching score (`docs/MYBHARAT-COMPARISON.md`, "What this means for the pitch" item 4). We have no relationship with MY Bharat and no access to its APIs.

## L. Data ownership

**Q: Who owns a young person's data and the verified record?**
Undecided. The repo has no privacy notice, terms of use, data-fiduciary identity or grievance contact, and no decision on who would operate this. Technically the record is the person's: the Seva Passport carries a pseudonymous label and verified entries, no name, and the QR links to a read-only verify page (`backend/app/portal/passport.py:1-8`). Everything else about ownership is a decision for the pilot partner, not something we can answer from code.

**Q: Can the record be used outside SevaSetu?**
Only if the verifier calls our server. The passport is signed with HMAC and the default key is a demo key, so third parties cannot verify it themselves; a real version would sign asymmetrically (Open Badges 3.0 / W3C Verifiable Credentials) and we have not built that (`backend/app/portal/passport.py:1-8`). The QR has also not yet been scanned on a real phone (section D).

## M. Bias and fairness

**Short answer:** Not measured by gender, caste, district or language: the eval has no such labels. What we did measure is repeat-pick share 0.197 lower than a careful organiser's on 10 synthetic drives (`docs/EVAL_RESULTS.md`, answer below).

**Q: Is the planner fair to first-timers and to people outside the usual circle?**
It is designed to be. The quality score adds a bonus for newcomers (+12), penalises heavy recent picks (-40 at 3 or more in 90 days, -4 per recent pick) and softly caps newcomers at half the team (`backend/app/solver/cp_sat.py:34-46`). Measured on 10 synthetic drives, repeat-pick share was 0.197 lower than a careful organiser's [-0.310, -0.093] and exposure Gini 0.040 lower, with coverage and readiness tied (`docs/EVAL_RESULTS.md`).

**Q: Does it treat districts, genders or communities equally?**
We did not measure that. The volunteer model has a `gender` field but the solver never reads it (`backend/app/schemas.py:71`; no use under `backend/app/solver`), and the eval has no labels for gender, caste, community, language or rural versus urban, so we have no outcome-by-group number. District appears as travel distance in the solver and as co-location for team-up (`docs/TEAMS-EVAL.md`), which is about logistics, not equity. The synthetic pool was written by us, so it cannot show real-world skew.

**Q: Could the match engine encode bias against under-served young people?**
Possibly, and the proxy evaluation would not show it. The pathway rubric "shares assumptions with the engine" (`docs/EVAL_RESULTS.md`), the verified-hours boost favours people who already volunteered, and the product says openly that a verified record is something many young people lack (`docs/v8/ONE-PAGER.md`). Verified hours are a boost, never a gate unless an organiser sets a minimum (section C above). We have not audited either for disparate impact.

## N. Scam shield limits

**Q: What can the scam shield not do?**
It judges posting text only: a polished scam with no fee wording, a real organisation's name used by an impostor, or a scam that moves to WhatsApp after the first message can pass. Real-world recall is not measured; our two sets are 30 postings each, LLM-written, with a Claude judge and no Hindi legitimate cases in set 4 (section A; `backend/eval/scam/BLIND4_RESULT.md`). The shield also lives only inside SevaSetu: it cannot see anything a person is told outside the app.

Update, 5 Dec: after a red-team the rules gained generic fee phrases (a fee or charge sent to a coordinator or agent, and bundle, onboarding, login or setup charges). Re-scored the same day with `eval/scam/score_blind3.py` (AI answers replayed from the cache) (re-score output not committed; the 0.467 also appears in docs/v8/OPENAI-PATH.md:15): rules alone on set 3 went from recall 0.40 (6/15) to 0.47 (7/15), false positives unchanged (1/15); set 4 unchanged at 0.80, no false positive; the hybrid numbers did not move. These sets are no longer blind for this rule change (earlier sessions had read them), so the 0.40 / 0.80 quoted on stage stay the conservative figures.

**Q: Can an organiser game the AI check?**
The AI reads each posting as data, and it can only hold when its quote is a verbatim span of that posting (`backend/app/portal/scamai.py` docstring; `docs/v8/ARCHITECTURE.md`, Scam shield). We did not run an adversarial prompt-injection test against it, so we cannot quantify resistance.

## O. Government integration, sustainability

**Q: How would this plug into MY Bharat, DYO offices or NSS?**
Nothing is integrated today (`README.md` honest notice). It would need, at minimum: an authenticated identity (Aadhaar-based or DigiLocker login, which we have not designed), an approved data feed from the partner's platform (MY Bharat 2.0 is said to plan open APIs, but we found no API documentation; `docs/MYBHARAT-COMPARISON.md`), a data-sharing agreement naming who is the data fiduciary, and hosting the department can accept. Each of these is an open decision.

**Q: Where would this run, and who would pay?**
Not decided. The prototype runs on a laptop or a demo host; there is no cost model, no pricing, no sustainability plan and no letter of intent from any organisation in the repo. The honest options are a pilot with one DYO or NGO funded by that partner, or an open-source tool the department hosts; we have not chosen or tested either.

## P. Accessibility, Hindi, security

**Short answer:** No native Hindi reader has reviewed the wording. The Hindi is built from the same structured facts as the English; there is no tested voice interface and no WCAG or screen-reader test. Security is a demo role switch, not login (`backend/app/capabilities.py:3-13`).

**Q: Is the Hindi good enough for a district officer or a volunteer in Kanpur?**
It is built from structured facts so the verdict, reasons and recruit requests stay consistent with the English (`backend/app/i18n.py:1-23`; tests assert Hindi never changes the English fields), but no native Hindi reader has reviewed the wording and we found no such review in the repo. Awadhi and Bhojpuri-type text is discussed only as a risk in `docs/research/R2-nlp-hindi.md`, and we measured Hindi extraction only on a small set (Hindi recall 0.87 for a local 7B model, `docs/LOCAL_MODEL_RESULTS.md`). There is no tested voice interface beyond typed or pasted words.

**Q: Is it accessible, for example to a screen-reader user?**
The Guardian page marks status regions as live and alerts (`frontend/src/Guardian.tsx`), but we have run no WCAG audit or screen-reader test. A WCAG target appears in the research and review notes (for example `docs/research/R5-demo-ux.md`) but we have not tested against it.

**Q: How secure is it? Can I just pick the organiser role?**
Yes, you can, and the code says so in its first lines: "THIS IS A DEMO ROLE SWITCH, NOT AUTHENTICATION"; the caller picks its role with a header and any client can send any role (`backend/app/capabilities.py:3-13`). A young person's `youth_id` is a random id kept in the browser (`backend/app/portal/profiles.py:3-4`). The optional operator token gates a public demo (`backend/app/demo_mode.py`), but there is no login, no sessions and no penetration test. Real deployment needs authenticated identity first.

**Q: The passport signature, is it secure?**
It is tamper-evident to the issuing server only. HMAC-SHA256 with a default demo key that "must never be used in production" (`backend/app/portal/passport.py:1-8,20`). Asymmetric signing is the stated next step and is not built.

---

## W. Hard questions (added 6 Dec)

The 25 questions a sceptical judge is most likely to ask against the six criteria (working prototype, technical depth, innovation, impact, scalability, responsible AI), including the ones other finalists kept getting this week. Speaker split is unchanged: **Shubh** takes scam, match, AI-wrong, cost, scale, offline and technical; **Sugandhi** takes design, limits, competitors, data, bias, government and Hindi. Where a question is already answered well above, this table points at the section and nothing is repeated. The new spoken answers are below the table: short, plain words, every fact tied to a file, and "not measured" where we have no number. All data is synthetic.

| # | Question | Status | Speaker | Where |
|---|---|---|---|---|
| 1 | Any LLM does this. Why use you over ChatGPT or Gemini? | New | Shubh | W1 |
| 2 | Your website looks AI-generated. | New | Sugandhi | W2 |
| 3 | Is this just a prototype with no real users? | Thin (D, E list it, no spoken line) | Sugandhi | W3 |
| 4 | Why not just use MY Bharat, Internshala or Naukri? | Covered | Sugandhi | K, C ("How is this different...") |
| 5 | What happens when the AI is wrong about a minor? | Thin (F, G in pieces) | Shubh | W4 |
| 6 | Who pays for this? | Thin (O says "not decided") | Sugandhi | W5 |
| 7 | How do you get NGOs onto it? | New | Sugandhi | W6 |
| 8 | Your data is synthetic. Are your numbers meaningless? | Thin (header, A, E) | Sugandhi | W7 |
| 9 | A perfect scam score? Why should we trust it? | Covered | Shubh | A |
| 10 | What if the scam shield misses a scam or blocks an honest organiser? | Covered | Shubh | G, N |
| 11 | Does the AI make up things on a resume? | Covered | Shubh | B (fabrication) |
| 12 | What does the AI add over a careful organiser? | Covered | Shubh | C |
| 13 | Is the AI deciding who gets chosen? | Covered | Shubh | C |
| 14 | Will it work for a whole district or all of UP? | Covered | Shubh | I, `docs/v8/SCALE.md` |
| 15 | Does it work with poor internet? | Covered | Shubh | J |
| 16 | Show me the AI on my own sentence. Is the demo canned? | Covered | Shubh | J |
| 17 | Is guardian consent real? Does it meet DPDP? | Covered | Sugandhi | F, `docs/v8/DPDP-MAPPING.md` |
| 18 | Who owns the data? Can it be deleted? | Covered | Sugandhi | F, L |
| 19 | How secure is it? Can I pick the organiser role? | Covered | Shubh | P |
| 20 | Is the Hindi good enough? | Covered | Sugandhi | P |
| 21 | Is it fair to first-timers and under-served youth? | Covered | Sugandhi | M |
| 22 | What if your AI provider changes, or the credits run out? | New | Shubh | W8 |
| 23 | What is actually new here? | New | Shubh | W9 |
| 24 | What impact have you measured? | Thin (C, E in pieces) | Sugandhi | W10 |
| 25 | Did you build this before the event? | Thin (D table row only) | Shubh | W11 |

Count: 14 already covered well (4 and 9 to 21), 5 new (1, 2, 7, 22, 23), 6 thin and now given a spoken answer (3, 5, 6, 8, 24, 25).

**W1. Any LLM does this. Why would anyone use your product over ChatGPT or Gemini?** (Shubh)
**Short answer:** A chat assistant can read a Hindi brief; it cannot give an organiser a checkable decision, which is what our solver does: a crew, a standby on every critical role, and NOT READY with an exact recruit request. We did not test a chat assistant as a roster maker: not measured.
A chat assistant can read a Hindi brief; we use one for that too. What it cannot give an organiser is a decision they can check: our solver picks the crew, puts a standby on every critical role, and says NOT READY with the exact recruit request when the drive cannot run (`docs/v8/ARCHITECTURE.md`, `ADR.md` ADR-003). On 10 synthetic drives the planner is READY on 7 and nearest-skill matching on 1 (`docs/EVAL_RESULTS.md`), and a plain LLM prompt invented a fact in 32.0 percent and 37.4 percent of resume lines where our gate path had 0 of 157 and 0 of 80 (`backend/eval/portal/results/tailor-2026-12-05.md`). We did not test a chat assistant as a roster maker on our 10 drives: not measured.

**W2. Your website looks AI-generated.** (Sugandhi)
We built it with AI coding help, as this event expects, and the look comes from a written design system, not a default template: `DESIGN.md` sets the colours, the Hindi type at the same size as English, a reason next to every result, and a banner that says "synthetic data" on every screen. Judge the choices, not the polish: ask me why any screen does what it does. We have not run a user test on the interface: not measured.

**W3. Is this just a prototype with no real users?** (Sugandhi)
Yes. It is a prototype on synthetic data and no real young person or organiser has used it; we say that on every screen and in the one-pager (`docs/v8/ONE-PAGER.md`, "What is honestly not done"; section D and E above). What we can show is that the logic works against baselines on the same data, and a written list of what a pilot needs in order, with what is decided and what is not (`docs/v8/PATH-TO-PRODUCTION.md`).

**W4. What happens when the AI is wrong about a minor?** (Shubh)
The AI never acts alone on a minor. Under 18 the agent only queues one-tap suggestions and only with guardian consent on file; it never submits (`backend/app/portal/agent.py:229-232`). Without consent no model is called for that child, hazardous opportunities are hidden, and every match shows its reason so a wrong one can be spotted (`backend/app/portal/voice.py:11,446`; `backend/app/portal/guardian.py:162`; section F). The limit we say out loud: the consent is a ticked box, not a verified parent (`docs/v8/DPDP-MAPPING.md`).

**W5. Who pays for this?** (Sugandhi)
Not decided, and we will not pretend otherwise: there is no pricing and no letter of intent from anyone (section O). What we know is the running cost: about Rs 13.9 of model use for one full demo journey (Claude Sonnet 5.5, list price), median of 3 live runs (`docs/v8/COST.md`), and repeated inputs come from a cache. The realistic route is a pilot funded by one district youth office or NGO, or an open tool a department hosts; we have not tested either (`docs/v8/PATH-TO-PRODUCTION.md`, steps 7 and 9).

**W6. How do you get NGOs onto it?** (Sugandhi)
We have not. No NGO or government office has used it or signed anything, and we have no relationship with MY Bharat (`docs/MYBHARAT-COMPARISON.md`; section O). The plan is one pilot partner who brings their own postings, not scraping others (`docs/v8/PATH-TO-PRODUCTION.md`, step 9), and the pitch to them is the thing they do by phone and spreadsheet today: can this drive run, and who do we still need to recruit.

**W7. Your data is synthetic, so are your numbers meaningless?** (Sugandhi)
They do not tell you what happens in the field, and we never claim that. They do tell you whether the logic beats simple alternatives on the same inputs: on the same 10 drives the planner was READY on 7 against 1 for nearest-skill, with a 95 percent range of 0.4 to 0.9 on n = 10, and the match rubric shares assumptions with the engine (`docs/EVAL_RESULTS.md`; section B caveats). Real-user outcomes, real-world scam recall and field impact are not measured (section E).

**W8. What if your AI provider changes or the credits run out?** (Shubh)
The model is a setting, not a dependency. Any provider that speaks the OpenAI chat format works with no code change (`docs/v8/FIRST-LIVE-CALL.md`, `backend/app/llm/client.py`), saved answers are replayed from a cache, and every AI step has a rules fallback that the page labels (`docs/v8/PATH-TO-PRODUCTION.md` section 2; section H). The organisers' 1 Dec email confirms OpenAI credits; most of our model numbers are from Claude; a GPT stand-in matched on extraction, scam and truth gate but the organisers' own model is not measured (`docs/v8/OPENAI-PATH.md`; section E). A local 7B model read our 30 briefs at recall 0.932, Hindi 0.87 (`docs/LOCAL_MODEL_RESULTS.md`).

**W9. What is actually new here?** (Shubh)
Not a new model. The new part is the crew-level decision: coverage, a standby for every critical role, safety roles accepted only on host-checked skills, and an honest NOT READY with a recruit request (`docs/MYBHARAT-COMPARISON.md`, "What this means for the pitch" item 4). Around it, a truth gate that holds any resume line it cannot trace to the person's own facts, and a record that counts only after a host confirms it. The risk we state ourselves: simple skill matching may arrive on MY Bharat anyway.

**W10. What impact have you measured?** (Sugandhi)
None in the field, and we will not estimate one. On synthetic drives, when volunteers drop out the plan stays ready 0.760 of the time against 0.153 for nearest-skill (95 percent range for the difference 0.323 to 0.867), and it picks fewer heavily used volunteers than a careful organiser (`docs/EVAL_RESULTS.md`). Time saved for a real organiser, and whether volunteering helps anyone get hired, are not measured (sections C and E).

**W11. Did you build this before the event?** (Shubh)
Yes, a prototype, and the repo says so. Our own decision record says the organisers did not state whether prepared code is allowed, and we will follow whatever they say on the day (`ADR.md` ADR-001; section D). What is left for the build day is the organiser model, fixes on the stage path and the submission, not new modules (`docs/HACKDAY.md`, "Who owns what").

## Q. What did you learn, and how did you use AI responsibly?

A plain LLM prompt invented a fact in about a third of resume lines: 32.0 percent (57 of 178) on DEV and 37.4 percent (64 of 171) on BLIND, which is 57/178 = 32.02 and 64/171 = 37.43 when computed exactly. So a gate holds any resume line it cannot trace to the person's own facts, and our gate path had 0 of 157 and 0 of 80. The same lesson on the scam shield: rules alone caught only 0.40 on blind set 3, so the AI layer matters, and we say so. The rule we keep is: AI reads and drafts, a solver decides, a person approves.
Sources: `backend/eval/portal/results/tailor-2026-12-05.md` (figures as cited in section B above); `backend/eval/scam/BLIND3_RESULT.md:29` (rules only recall 0.400); `README.md:87,90` (truth gate; a person has the last word); `docs/v8/DEMO-SCRIPT.md` Beat 6.

## R. What did you build and what did you reuse?

The code was prepared before the event (`README.md:7`: "Prepared for and demoed at AI Kaushal 2026"; the organisers' rule on prepared code is unconfirmed, `ADR.md` ADR-001). We reused libraries: Google OR-Tools CP-SAT for the solver (`backend/requirements.txt:5`), FastAPI for the backend (`:1`), React 19, Vite 8, three.js and react-three-fiber for the frontend (`frontend/package.json:22,23,32,36,48`). The model is reached through an OpenAI-compatible gateway, default Claude Sonnet 5.5, with an OpenAI switch that was tried on a GPT stand-in (`gpt-5.6-luna`), not on the organisers' key (`README.md:80`). Our part is the constraints and objective (`backend/app/solver/cp_sat.py:8-14`), safety gating for first aid, disaster response and driving (`README.md:88`), the standby rule (`cp_sat.py:14`), the resume truth gate (`README.md:87`), the hash-chained ledger (`docs/v8/ARCHITECTURE.md:26`) and the evals. The licence is MIT (`README.md:132`, `LICENSE:1`).
Sources: as cited.

## S. Who is on the team, and who did what?

Team Strangers: Shubh Saxena (lead: AI, code, demo) and Sugandhi Agrawal (pitch, testing) (`README.md:130`). The run sheet gives the same split: Shubh is lead for AI, code, merges and driving the demo; Sugandhi is pitch, QA and timekeeping (`docs/v8/RUN_SHEET.md:3`). Nobody else is named here.
Sources: `README.md:128-130`, `docs/v8/RUN_SHEET.md:3`, `docs/HACKDAY.md:3`.

## T. What would you do in the next 30 days?

There is no dated plan, and none of these steps is decided. In the order the repo lists them (`docs/v8/PATH-TO-PRODUCTION.md:33-36`): first durable storage for profiles, applications, holds, passports and the consent log (database and host not decided); second a guardian account with verified identity and age; third consent before any processing (half done: the model-call half is enforced on an unverified flag); fourth real authentication for every role in place of the demo role switch. Separately, we would measure a production build (`vite build` plus preview) of the frontend before changing `ops\start.ps1`, because the saving is inferred, not measured (`docs/v8/low-end/LOW-END.md`, "Proposed work"). No partner, pilot or date is implied.
Sources: `docs/v8/PATH-TO-PRODUCTION.md` section 3; `docs/v8/low-end/LOW-END.md:69-70`.
