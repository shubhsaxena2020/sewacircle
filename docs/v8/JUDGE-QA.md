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
No. AI reads messy text (briefs, resumes, host notes) and drafts. A CP-SAT solver decides rosters. A host confirms contributions. Safety-critical roles (first aid, disaster response, driving) accept only host-checked skills. Source: `README.md`.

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
| Live OpenAI calls untested | "Live OpenAI calls were not tested (no key before the event)" (`docs/HACKDAY.md`). All model numbers above are from `cc/claude-sonnet-5-5` via a gateway. |
| Different-family judge not done | Scam sets 3 and 4 were both judged by Claude. |
| Mock mode shows less | `?mock=1` cannot show the NOT READY gap drive or the "rules + AI check" badge (`TIMINGS.md`). |

## E. Numbers we do not have

"Not measured": real-user outcomes of any kind; field impact; response-time score accuracy; real-world scam recall; scam shield with a non-Claude judge; ATS gain on real resumes beyond the 36-pair hand-written supplement; latency of the live LLM path on the stage network; fabrication rate with the OpenAI model.
