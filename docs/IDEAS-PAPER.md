# SevaSetu Ideas Paper: agentic features in youth opportunity products, and 30 candidate ideas for UC16

Status: research and writing only, no product code changed. Access date for every URL below: **2026-12-05**.
Merged with the coordinator's idea list (IDEAS-c0, 5 Dec); build decisions in section 8. Context: AI Kaushal 2026, use case UC16 "AI Youth Volunteer and Community Project Matcher".

## 1. Abstract

Naukri moved from a static listing site to agents (Neo auto-apply, an AI resume maker, AI REX for recruiters). A news summary of
Info Edge's Q1 FY27 call says paid subscribers as a share of Naukri monthly active users rose from 1.3% to 2.6% over six
quarters, "helped by AI-powered offerings" (C4; we did not open the transcript, and causation is not shown). We surveyed public
information on about 30 products and portals across jobs, internships, interview prep, government youth portals and
volunteering. Three patterns stand out:

1. **Auto-apply is the contested feature.** Reviews of auto-apply tools report failed submissions, invented resume content and
   refund disputes, and some vendors fall back to "you review and submit".
2. **Interview practice in Indian languages exists** (Apna reports Hindi and Hinglish), but we found none tied to a *verified* record.
3. **Volunteering platforms match or track hours, but in what we could read none turns host-verified hours into a record that
   unlocks other opportunity types.** Government portals hold certificates (MY Bharat, SIDH) but we found no public evidence that
   verified hours gate other opportunities.

We list 30 candidate ideas for SevaSetu, scored 1-5 on judge impact, UC16 fit and novelty with an hour estimate, ranked by
priority = impact x fit x novelty / hours. The top 10 are specified with data needs, tests, e2e steps and risks. Ideas that
rely on dark patterns, paid priority or covert profiling are rejected in section 6.

Nothing here was built or measured. Scores and hour estimates are the author's judgement, not data.

## 2. Method

**Sources.** Web search (public results only), product pages, press releases, investor transcripts as summarised by news sites,
review-site snippets (Trustpilot, G2, Product Hunt) and government documents. For most items we saw search results and
summaries, not the full page.

**Priority formula.** The brief wrote `(impact ?? fit ?? novelty) / hours`. We read `??` as multiplication:
`priority = impact x fit x novelty / hours`, rounded to 2 places. Ties are broken by higher UC16 fit, then higher novelty.
The product ranges 1-125 before dividing, so priorities are only comparable inside this table.

**Evidence labels.** VENDOR = the company describing itself. UNVERIFIED = only a title, snippet or second-hand claim.
"Via search" = seen only as a search result or summary.

**What we could not access or did not do.**
- **YouTube:** searches returned titles only. We obtained no transcript and watched no video. Titles seen ("Automate Your Job
  Search Through AI Agent Ft. Jobright AI", "How I Apply to 1000+ Jobs on Autopilot (AI Apply Demo)") are UNVERIFIED as to content.
- **Instagram and Shorts:** the search tool returned no Instagram or Shorts result. Not accessed; no claim relies on them.
- **Naukri's Neo page:** a direct fetch returned HTTP 403, so Neo details come from the search excerpt (VENDOR).
- **nss.gov.in:** fetch failed (certificate error); NSS hours come from search summaries of university PDFs.
- No logins, no scraping behind walls, no robots/ToS circumvention, no portal crawled (MY Bharat's terms bar bots; see `docs/MYBHARAT-COMPARISON.md`).
- User reviews of Neo specifically (Reddit, app stores): **not found**.
- DPDP Act sections and the Takano fabrication study (arXiv 2608.26171) are quoted from `docs/AGENT-PORTAL-PLAN.md`; **we did not re-check them**.
- All vendor-reported percentages and usage numbers are unverified.

## 3. Feature catalogue

| ID | Product | Feature | What it does | Evidence | Reception / label |
|---|---|---|---|---|---|
| C1 | Naukri | Neo (auto-apply agent) | Included in Naukri360 Pro; per the vendor page it matches live roles, tailors the resume per role and applies in the background | https://www.naukri.com/naukri360/neo-auto-apply-job-agent | VENDOR. No independent reviews found. A third-party blog claims Naukri has no built-in auto-apply (https://blog.fastapply.co/naukri-auto-apply-2026); sources conflict, UNVERIFIED |
| C2 | Naukri | AI Resume Maker | AI-written recruiter-ready CVs | https://www.tribuneindia.com/news/business/naukri-launches-ai-powered-resume-maker-to-help-job-seekers-build-professional-recruiter-ready-cvs-effortlessly | Press coverage only |
| C3 | Naukri | AI REX (recruiter agent) | Agentic sourcing, analysis and shortlisting | https://www.naukri.com/blog/introducing-ai-rex-naukris-agentic-ai-talent-sourcing-platform/ ; https://yourstory.com/2026/07/naukri-launches-ai-recruitment-platform-india | VENDOR / press |
| C4 | Info Edge | Paid conversion | Paid subscribers as share of Naukri MAU 1.3% to 2.6% over six quarters (Aug 2026 call) | https://www.infoedge.in/pdfs/financial_pdfs/f_Earnings/investor-concall-transcript-14aug26.pdf (via search) | UNVERIFIED in detail; the call links it partly to AI offerings, causation not shown |
| C5 | Naukri | General reviews | Complaints about premium cost and default auto-pay | https://www.trustpilot.com/review/naukri.com ; https://www.g2.com/products/naukri-com/reviews | Mixed; not about Neo |
| C6 | LinkedIn | Hiring Assistant | Recruiter agent: finds candidates, helps review applicants; scheduling and voice screening announced | https://news.linkedin.com/2025/hiring-assistant-globally-available ; https://techcrunch.com/2024/10/29/linkedin-launches-its-first-ai-agent-to-take-on-the-role-of-job-recruiters | VENDOR claims "81% fewer profiles reviewed", "33% faster"; not independently verified |
| C7 | LinkedIn | Job Match / AI for seekers | Tells a seeker how well their profile fits a role before applying | https://techradar.com/pro/linkedin-launches-free-ai-tools-for-you-to-find-the-perfect-job | VENDOR / press |
| C8 | Indeed | Smart Screening, Smart Fit Score | Scores applications against employer criteria, forwards to ATS | https://www.indeed.com/employers/smart-screening ; https://www.indeed.com/news/releases/introducing-indeeds-smart-fit-score | VENDOR claims 20% shorter time to hire. Indeed-YouGov: 13% of seekers enthusiastic, 35% concerned (https://ca.indeed.com/leadershiphub/what-candidates-want-employers-to-get-right-about-ai) |
| C9 | Handshake | AI interview coach; career copilot (pilot) | Voice practice with AI feedback; copilot answers career questions and career staff see what students ask | https://support.joinhandshake.com/hc/en-us/articles/38856960612631-About-AI-powered-features-in-Handshake-for-students ; https://updates.joinhandshake.com/announcements/ai-career-copilot | A university page says AI feedback "is not perfect" (https://grad.berkeley.edu/news/leverage-big-interview-to-prepare-for-the-job-search/) |
| C10 | Internshala | Smart Hire AI scoring and video interview; free AI mock interview | Employer scoring; candidate practice | https://internshala.com/blog/employer-ai-powered-hiring-solutions-by-internshala/ ; https://internshala.com/blog/best-ai-tools-for-interview-preparation/ | VENDOR |
| C11 | Unstop | AI interview agent, proctoring | Employer-side multilingual AI interviews | https://unstop.com/employers/ai-interview-agent/ai-interview | VENDOR; "eliminate all fraud" claim UNVERIFIED |
| C12 | Apna | AI Job Prep | Resume-based mock interviews with feedback; English, Hindi, Hinglish per its COO | https://cxotoday.com/media-coverage/apna-co-launches-ai-job-prep-clocks-39-lakh-minutes-across-7-6-lakh-ai-interviews/ ; https://startuptalky.com/news/apna-launches-ai-job-prep/ | Company-reported 39 lakh minutes over 7.6 lakh interviews (sponsored coverage); an ElevenLabs case study gives different figures (https://elevenlabs.io/blog/apna-interview-agents) |
| C13 | Apna | AI interview prep lounge | Offline kiosks at a skill centre in Mumbai | https://analyticsindiamag.com/ai-news/apna-launches-indias-first-ai-interview-prep-lounge-in-mumbai-to-transform-job-readiness-experience | Press |
| C14 | MockAI | Free Hindi/Hinglish/English mock interview, no login | Practice tool | https://www.producthunt.com/posts/1235412 | Single listing, UNVERIFIED |
| C15 | Jobright.ai | Orion assistant; Jobright Agent | Finds and scores jobs, tailors resume, applies or autofills | https://www.theregister.com/2025/06/24/ai_may_take_jobs_but/ ; https://jobright.ai/blog/what-is-the-jobright-agent-automate-your-job-search/ | Mixed: Trustpilot users report applications failing (https://www.trustpilot.com/review/jobright.ai?page=5); one review says Resume AI adds skills not in the original (https://atsverification.com/blog/jobright-ai-review-2026/). Several review sources are competitors |
| C16 | Simplify | Copilot autofill, AI resumes, "AI talent agent" | Browser autofill across ATS sites; user reviews and submits | https://help.simplify.jobs/articles/2415391 ; https://simplify.jobs/ai-talent-agent | VENDOR; pricing details from blogs, UNVERIFIED |
| C17 | Teal, Huntr | Trackers, AI tailoring, keyword match | Much of the AI behind paid plans | https://www.rezi.ai/posts/huntr-resume-builder-review (competitor blog) | UNVERIFIED |
| C18 | Final Round AI | Live interview copilot with "stealth" mode | Real-time answers during interviews | https://www.g2.com/products/final-round-ai/reviews ; https://www.trustpilot.com/review/finalroundai.com | Polarised: billing and refund complaints; the stealth feature raises an ethics question (our inference, not in the sources) |
| C19 | PM Internship Scheme | Portal | Registration builds a resume automatically; browse by sector and location | https://business-standard.com/industry/news/centralised-portal-for-internship-scheme-set-to-go-live-on-october-3-124100100974_1.html ; https://www.careerpower.in/blog/wp-content/uploads/2026/06/01152549/PM-Internship-Scheme-2026-Guidelines.pdf | A 2024 report cited unnamed sources saying AI would do first-round shortlisting (UNVERIFIED). No official chatbot or recommender found |
| C20 | Skill India Digital Hub | Skill India Assistant; recommendations; credentials | Llama-based chatbot on WhatsApp and SIDH, with Meta and NSDC | https://www.gktoday.in/skill-india-assistant ; https://nsdcindia.org/digital ; https://rsdebate.nic.in/bitstream/123456789/752985/1/PQ_266_18122024_U2667_p368_p368.pdf | Government statements; no user reception found |
| C21 | National Career Service | Resume builder, matching, counselling, "NCS ONE" chat and voice bot | https://labour.gov.in/sites/default/files/pib2152151.pdf ; https://www.newskart.com/indias-new-ncs-one-portal-brings-ai-style-chat-and-voice-help-to-job-search/ | Bot claims only from news-style sites, UNVERIFIED; launch date sources disagree |
| C22 | MY Bharat | Volunteer management, certificates, AI resume builder, chatbots, 22 languages | See `docs/MYBHARAT-COMPARISON.md` | Government sources as quoted there |
| C23 | Golden | AI-driven volunteer matching | https://goldenvolunteer.com/?p=1436 ; https://www.nonprofitpro.com/article/golden-unveils-ai-backed-app-update-to-address-declining-volunteer-donor-engagement/ | VENDOR |
| C24 | VolunteerMatch | Listings and scheduling; merged with Idealist Jan 2025 | https://www.cbinsights.com/company/volunteermatch | No AI-matching evidence found |
| C25 | Catchafire | Skills-based matching of professionals to nonprofit projects | https://en.wikipedia.org/wiki/Catchafire | Encyclopedic; no reception data |
| C26 | Points of Light | AI literacy material; no matching AI found | https://www.pointsoflight.org/wp-content/uploads/2026/02/Building-Confidence-in-AI-Across-the-Social-Impact-Sector.pdf | A related webinar stresses humans stay in the loop (via search) |
| C27 | iVolunteer India | Preference-based opportunities, teams, engagement tracking | https://www.ivolunteer.in/how-ivolunteer-supports-volunteers | No AI features found |
| C28 | Goodera (adjacent) | AI volunteer matching for employee programmes | https://www.goodera.com/blog/volunteer-matching-organizations | VENDOR blog |
| C29 | UGC / Ministry of Education | Community-engagement guidelines; Vidyanjali volunteer credit | https://news.careers360.com/ugc-guidelines-aicte-vidyanjali-credit-student-teacher-volunteer-programme-vidyanjali-ministry-of-education/amp ; https://news.careers360.com/ugc-asks-universities-implement-community-engagement-and-social-responsibility-guidelines | Feb 2022 article: 1 credit per 45 h of volunteering, max 3 credits. News summaries say the 2022 UGC guidelines recommend a 2-credit community-engagement course; PDF not opened. No explicit NSS/NCC credit mapping found |
| C30 | NSS | Hour rule | 120 h per year for 2 years plus a 7-day special camp (some universities differ) | https://nss.gov.in/sites/default/files/DO%20Letter%20with%20Guidelines.pdf ; https://pup.ac.in/PDF/nss/9.%20National%20Service%20Scheme%20Volunteers.pdf (via search) | Policy; check each university |

**Reading the catalogue.**
(a) Agents that submit on the user's behalf draw the sharpest criticism in what we saw (C15, C18); "assist, then the user submits" (C16) is the safer pattern.
(b) Hindi and Hinglish interview practice exists (C12, C14) but is not linked to a verified record.
(c) Volunteering platforms (C23-C28) match or track; we found no evidence of a host-verified record that gates other opportunity types.

## 4. Candidate ideas for SevaSetu (30)

All ideas respect the standing limits: volunteering is the core, hours count only when a host confirms them, the agent acts
only for 18+ under a capped, time-boxed mandate, under-18s get suggestions only, a truth gate blocks invented facts, and
withdraw is one tap. Scores are judgement, 1-5. Hours are solo-developer estimates including tests. Rows are sorted by priority.

| ID | Idea | What it does | Impact | UC16 fit | Novelty | Hours | Priority |
|---|---|---|---|---|---|---|---|
| I01 | Verified-hours certificate mapped to college credit / NSS-style record | PDF/JSON certificate of host-confirmed hours, per drive, with institution-side sign-off field. Hours-to-credit mapping is set by the college, not by us (Vidyanjali-style 45 h = 1 credit is an example, not our rule). | 5 | 5 | 4 | 8 | 12.5 |
| I02 | Unlock map: locked items with hours-needed progress | Every locked opportunity shows 'needs 12 verified hours, you have 9' and the drives that would close the gap. | 4 | 5 | 3 | 5 | 12.0 |
| I03 | Truth-gate diff view (why a line was dropped) | Shows each held resume line, the claim that failed (number/date/org/skill) and the fact ids it tried to cite. | 4 | 4 | 3 | 4 | 12.0 |
| I04 | Crew application: apply as a group of friends | 2-5 friends opt in to one drive together; the solver treats them as a linked unit (all seated or none), each still individually consented and host-verified. | 5 | 5 | 4 | 10 | 10.0 |
| I05 | Employer 'verified volunteer' filter | Employers filter applicants by host-confirmed hours/roles/skills; self-declared items are visibly separate. | 4 | 5 | 3 | 6 | 10.0 |
| I06 | Host-signed referral letter from the record | Host adds a short factual note to a confirmed contribution; the letter is generated only from confirmed facts plus the host's own words. | 4 | 5 | 3 | 6 | 10.0 |
| I07 | Explainable rejection reason | Rejected or not-seated applicants see which rule or part of the % match decided it and one concrete next step; no free-text AI verdict. | 4 | 4 | 3 | 5 | 9.6 |
| I08 | Impact passport (shareable, hash-verifiable page) | Public-by-choice page of verified hours, roles, host names and ledger hash; a verifier can re-check the hash chain. | 5 | 5 | 3 | 8 | 9.38 |
| I09 | Host-checked micro-credentials per skill | Host ticks specific skills (first aid, MC, driving) after observing them; badge text says 'host-checked', never 'certified'. | 4 | 5 | 3 | 7 | 8.57 |
| I10 | Portable credential export (Open-Badges-style JSON) | Export the record as machine-readable credentials other portals can import. No DigiLocker/Skill India integration is claimed. | 4 | 4 | 4 | 8 | 8.0 |
| I11 | STAR story builder from verified record | Interview-prep stories drafted only from confirmed contributions, each sentence traced to a record line. | 4 | 4 | 4 | 8 | 8.0 |
| I12 | Mandate dry-run preview before consent | Before turning on the overnight agent, replay the mandate against today's listings and show what it WOULD have done. | 4 | 3 | 4 | 6 | 8.0 |
| I13 | Flood meter: per-organisation caps visible to hosts | Hosts see how many agent-sent applications they received today versus the caps, answering the recruiter-flood complaint. | 3 | 3 | 4 | 5 | 7.2 |
| I14 | Guardian consent flow for 16-17 suggestions | Under-18 taps 'ask guardian'; guardian approves a specific drive; consent is recorded with timestamp and revocable. | 4 | 4 | 3 | 8 | 6.0 |
| I15 | Agent fairness audit panel | Organiser/admin view of agent actions by type and district; no sensitive attributes used by the agent, panel only flags skews. | 4 | 3 | 4 | 8 | 6.0 |
| I16 | Transport-aware matching (bus/shared-ride windows) | Adds a feasibility check using distance plus the youth's declared travel mode and last-bus time; extends the existing distance part. | 3 | 5 | 3 | 8 | 5.62 |
| I17 | Interview/drive clash checker | Agent will not schedule an interview slot that collides with a confirmed drive. | 3 | 3 | 3 | 5 | 5.4 |
| I18 | Skill-gap path: locked internship -> workshops -> drives | For a locked internship, compute the shortest chain of workshops and drives that closes missing skills and hours. | 5 | 5 | 3 | 14 | 5.36 |
| I19 | WhatsApp-style morning digest view | Digest rendered as chat bubbles with one-tap Withdraw buttons. Real WhatsApp sending is out of scope (needs Business API and consent). | 4 | 4 | 2 | 6 | 5.33 |
| I20 | Seat-freed alerts and waitlist | If a seated volunteer withdraws or drops, the next ranked waitlisted person is notified, with time-boxed acceptance. | 4 | 4 | 2 | 6 | 5.33 |
| I21 | Host QR check-in for hours (no location tracking) | Host shows a per-session QR; volunteer scans to log arrival; host confirms hours at the end. No GPS stored. | 4 | 5 | 2 | 8 | 5.0 |
| I22 | Verified 'what is missing' coach | Gap coach that suggests only real listed drives/workshops, never invented credentials. | 3 | 4 | 2 | 5 | 4.8 |
| I23 | Streaks and badges with anti-gaming rules | Badges awarded only for host-confirmed sessions; streaks forgive missed weeks; no leaderboard of raw hours. | 3 | 4 | 2 | 6 | 4.0 |
| I24 | Impact summary per drive (host-entered beneficiaries) | Host enters counts (e.g. trees planted); shown as host-reported, never AI-estimated. | 3 | 4 | 2 | 6 | 4.0 |
| I25 | Offline / SMS-lite mode | Digest and withdraw via short SMS-format text and a plain light page; real SMS gateway out of scope. | 3 | 4 | 3 | 10 | 3.6 |
| I26 | Voice/Hinglish profile intake | Speak or type a Hinglish profile; parsed to facts with a confirm-each-fact step. | 4 | 3 | 3 | 10 | 3.6 |
| I27 | Mentor matching from alumni volunteers | Match a newcomer with a past volunteer in the same district/interest; adults only for mentor role; messages stay in-platform. | 3 | 4 | 3 | 12 | 3.0 |
| I28 | Hinglish mock interview (text first, voice optional) | Practice questions from the target role and the user's own record, feedback in Hinglish; practice only, never scored for employers. | 4 | 3 | 3 | 12 | 3.0 |
| I29 | Co-volunteer peer references, host-moderated | Peers endorse a contribution; host must approve before it counts. | 2 | 3 | 3 | 8 | 2.25 |
| I30 | Low-bandwidth PWA lite mode | Cached shell, text-first screens, no heavy images. | 3 | 3 | 2 | 8 | 2.25 |

**Notes on specific brief examples.**
- *Hinglish mock interview* is I28 and *offline/SMS mode* is I25. Both rank low because hours are high and they demonstrate breadth, not UC16's record. They are not rejected.
- *Skill-gap path to an internship through workshops* is I18: impact 5 and fit 5 but 14 h, so priority 5.36. Its cheapest slice is I02 (the unlock map), already in the top 3.
- *Streaks and badges* appear only with anti-gaming rules (I23); the unrestricted version is rejected in section 6.

## 5. Top 10

Ranked by priority. "Record" means the verified record in `docs/AGENT-PORTAL-PLAN.md` section 4 (host-confirmed applications plus confirmed evidence cards).

### I01. Verified-hours certificate mapped to college credit (priority 12.5)
- **Design.** A "Certificate" button on the record produces a PDF and JSON listing drives, roles, host name, confirmed hours and the ledger hash, with a blank "institution countersign" field. We never state that X hours equal Y credits; colleges decide. Help text may cite the public reference points only as examples: Vidyanjali reporting 1 credit per 45 h with a cap of 3 (C29, 2022 news), and NSS 120 h per year (C30).
- **Data.** Confirmed applications and ledger entries; host display name; youth consent to share; optional college name.
- **Tests.** Unit: hours total counts confirmed hours only (unconfirmed and no-show excluded); certificate hash matches the ledger; a tampered entry fails verification. e2e: apply, get seated, host confirms 4 h, certificate shows 4 h, download, verify page says valid.
- **Risks.** Implying official recognition (wording: "issued on the host's confirmation, not an accredited credential"). Rules differ by university and state; we verified none for a specific institution. No NSS/NCC equivalence claim.

### I02. Unlock map (priority 12.0)
- **Design.** Locked opportunities show required versus verified hours as a progress bar, plus up to three eligible drives that would close the gap, using the existing match. Pure derivation, no AI.
- **Data.** `min_verified_hours` on Opportunity; record hours; drive list and schedule.
- **Tests.** Unit: gap arithmetic; suggested drives respect age, hazardous and distance rules; no lock when hours suffice. e2e: new user sees "needs 12 h, you have 0", is confirmed on a 12 h drive, item unlocks.
- **Risks.** Suggesting drives the user cannot reach (use the distance rule); encouraging hour-chasing (cap suggestions, no countdown timers).

### I03. Truth-gate diff view (priority 12.0)
- **Design.** In the tailored-resume viewer, held lines show the failing token highlighted ("number 40 not in cited facts F3, F7") with the cited facts. The user can edit the line or add a true fact.
- **Data.** Existing `Tailored.lines[{text, fact_ids, ok, problems}]`.
- **Tests.** Unit: an injected fake number, organisation, date or skill each yields a specific problem string. e2e: overnight run holds a resume, the digest links to the diff, the user fixes the line from the source, the gate passes.
- **Risks.** Over-trusting the gate (it checks tokens, not meaning; say so in the UI). Users typing in unsupported claims (an edit must cite a fact id or create a new fact marked self-declared).

### I04. Crew application (priority 10.0)
- **Design.** A user creates a crew link for a drive; 2-5 friends join. The organiser sees a linked group with each member's own skills and consent. The solver treats the crew as an optional keep-together preference that never overrides role coverage, safety or minor rules. If the crew cannot all be seated, each member is told and chooses individually.
- **Data.** `crew_id` on applications; invitation tokens with expiry; per-member consent flag.
- **Tests.** Unit: a crew where one member lacks a required skill is not seated as a unit; a minor without guardian consent is excluded while the others proceed. Solver property test over the 10 labelled tasks: crew preference never turns READY into NOT READY. e2e: A creates a crew, B and C join, the organiser sees linked entries, the solver seats two and standbys one, all three see the reason.
- **Risks.** Cliques crowding out others (fairness rotation still applies; crew size cap 5). Links shared publicly (expiry, creator approves joins). Social pressure (each joins explicitly and can leave).

### I05. Employer "verified volunteer" filter (priority 10.0)
- **Design.** Posters of internships and jobs can filter by "min host-confirmed hours" and "host-checked skill: X". Verified and self-declared items are shown separately. Employers see only fields the candidate has shared.
- **Data.** Record; host-checked skills (I09); per-field sharing consent.
- **Tests.** Unit: self-declared skills never pass the verified filter; revoked consent removes the field. e2e: employer sets a 10 h filter, only qualifying applicants show, a candidate revokes sharing and disappears.
- **Risks.** Excluding people who had no chance to volunteer (filter is optional, never the only route, "no verified record" is shown neutrally and not ranked down). Employers reading "verified" as vetting (copy: "hours confirmed by the host", not "background-checked").

### I06. Host-signed referral letter (priority 10.0)
- **Design.** After confirming a contribution the host may add a note and tick "willing to be a referee". The letter inserts only confirmed facts (dates, hours, role) plus the host's note verbatim. No AI-generated praise.
- **Data.** Host identity; confirmed contribution; referee flag; expiry.
- **Tests.** Unit: the letter has no sentence absent from facts or host text; a revoked flag removes access. e2e: host confirms and opts in, youth attaches the letter to an application, the employer sees it with the host name.
- **Risks.** Host liability or pressure (opt-in per letter, revocable). Fake hosts: hosts are tied to an organisation record, which a prototype cannot fully verify.

### I07. Explainable rejection reason (priority 9.6)
- **Design.** When an application is not seated or is declined, the youth sees structured reasons: the failed eligibility rule, the weakest match part, or "seats filled", plus a next step. A host may add a short human note. The AI does not write verdicts.
- **Data.** Match parts and rule outcomes (already computed); decision record.
- **Tests.** Unit: each reason code maps to a fixed sentence in English and Hindi; reasons never expose other applicants' data. e2e: host declines, youth sees the reason and a suggested alternative drive.
- **Risks.** Reasons that read as accusations; leaking protected attributes (only rule ids and match parts allowed); hosts declining with no reason (a code is required).

### I08. Impact passport (priority 9.38)
- **Design.** One shareable page with confirmed hours, roles, drives, host-checked skills, the ledger hash and a verify link that recomputes the hash chain. The user chooses what is public and can take it down. The page says the ledger shows edits, not truth (as the README states).
- **Data.** Record; ledger; share settings; unlisted slug.
- **Tests.** Unit: hidden fields never render; unpublish returns 404; verification fails on a modified entry. e2e: publish, open logged out, verify passes, unpublish, link is dead.
- **Risks.** Minors' privacy (no public page for under-18 without guardian consent; first name only by default). Location doxxing (district only). Indexing (noindex, unlisted slug).

### I09. Host-checked micro-credentials per skill (priority 8.57)
- **Design.** The host confirmation form lists taxonomy skills; the host ticks those observed. Badge text: "host-checked by <host>, <date>". This feeds the existing rule that safety-critical roles accept only host-checked skills.
- **Data.** `Fact.verified=true` with host id and date; taxonomy.
- **Tests.** Unit: a self-declared skill never becomes verified; safety skills expire (12 months is an assumption to confirm with a domain expert). e2e: host ticks first aid, youth becomes eligible for a first-aid role, the solver seats them.
- **Risks.** A badge mistaken for certification (never write "certified" or "qualified"). Hosts ticking everything (show the host's tick-rate to the organiser only, no public score).

### I10. Portable credential export (priority 8.0)
- **Design.** Export the record as JSON shaped like open-badge style assertions (issuer, subject, evidence, hash) with a short import note. We claim no DigiLocker, Skill India or MY Bharat integration, since we verified no import interface.
- **Data.** Record; issuer config; a signing key held server-side and never printed or committed.
- **Tests.** Unit: JSON validates against our own schema; the subject id is not a raw phone number; the signature verifies and fails if edited. e2e: export, run the verify script, result valid.
- **Risks.** Over-claiming standards compliance (say "open-badge style" unless validated). Key management (prototype only; environment variable; document rotation).

*Tie note.* I10, I11 (STAR story builder) and I12 (mandate dry-run) all score 8.0. The fit and novelty tie-break puts I10 and I11 ahead of I12; the top 10 stops at I10. I11 is the natural follow-on to the Hinglish interview idea (I28).

## 6. Ideas rejected, and why

| Idea | Why rejected |
|---|---|
| Paid priority or "boost" for applicants | Pay-to-win undermines the verified-record premise and disadvantages the youth we serve. Some Naukri reviews complain about default auto-pay (C5); we avoid that pattern |
| Auto-apply for under-18s | The plan (section 2) cites DPDP s.9 (parental consent, no behavioural monitoring of children). We did not re-verify the statute; the plan treats it as binding. Under-18s stay suggestion-only |
| Streak-loss penalties and countdown timers | Dark patterns; encourage hour-chasing and low-quality attendance. Only the forgiving version (I23) is kept |
| Public leaderboard of raw hours | Rewards quantity and gaming; shames people with less free time or transport |
| Self-declared hours counting toward unlocks | Breaks the core rule: nothing is verified without a host |
| Stealth interview copilot (live answers) | C18 shows the ethical objection; conflicts with truth-first positioning |
| Researching candidates' social profiles or name searches | Plan section 2: Job 1 researches fields and gaps, never the person |
| Scraping other job sites to feed the agent | ToS and robots limits (MY Bharat terms; LinkedIn and Workday bot bans as quoted in the plan). The agent acts only inside SevaSetu |
| AI-written host praise or AI-judged "culture fit" | Invented endorsement; fails the truth-gate principle |
| Sharing applicant data with employers by default | Consent must be explicit per field (I05) |
| Emotion or face analysis in mock interviews | Unreliable, invasive, out of scope; even Handshake-linked university pages warn AI feedback is imperfect (C9) |
| Real WhatsApp or SMS sending in the demo | Needs a business API account, opt-in and cost. We only render the look (I19, I25) |
| "100% accurate matching" claims | Not supportable; the plan commits to measured numbers |

## 7. References

All accessed 2026-12-05. "Via search" means seen only as a search result or summary.

1. Naukri Neo: https://www.naukri.com/naukri360/neo-auto-apply-job-agent (direct fetch 403; via search)
2. Naukri AI REX: https://www.naukri.com/blog/introducing-ai-rex-naukris-agentic-ai-talent-sourcing-platform/ ; https://yourstory.com/2026/07/naukri-launches-ai-recruitment-platform-india
3. Naukri AI Resume Maker: https://www.tribuneindia.com/news/business/naukri-launches-ai-powered-resume-maker-to-help-job-seekers-build-professional-recruiter-ready-cvs-effortlessly
4. Info Edge Q1 FY27: https://www.infoedge.in/pdfs/financial_pdfs/f_Earnings/investor-concall-transcript-14aug26.pdf ; https://upstox.com/news/market-news/earnings/info-edge-q1-results-naukri-operator-s-profit-soars-51-yo-y-to-446-crore-revenue-jumps-11/article-198394/ (via search)
5. Naukri reviews: https://www.trustpilot.com/review/naukri.com ; https://www.g2.com/products/naukri-com/reviews
6. FastApply on Naukri: https://blog.fastapply.co/naukri-auto-apply-2026
7. LinkedIn: https://news.linkedin.com/2025/hiring-assistant-globally-available ; https://techcrunch.com/2024/10/29/linkedin-launches-its-first-ai-agent-to-take-on-the-role-of-job-recruiters ; https://techradar.com/pro/linkedin-launches-free-ai-tools-for-you-to-find-the-perfect-job
8. Indeed: https://www.indeed.com/employers/smart-screening ; https://www.indeed.com/news/releases/introducing-indeeds-smart-fit-score ; https://ca.indeed.com/leadershiphub/what-candidates-want-employers-to-get-right-about-ai
9. Handshake: https://support.joinhandshake.com/hc/en-us/articles/38856960612631-About-AI-powered-features-in-Handshake-for-students ; https://updates.joinhandshake.com/announcements/ai-career-copilot ; https://grad.berkeley.edu/news/leverage-big-interview-to-prepare-for-the-job-search/
10. Internshala: https://internshala.com/blog/employer-ai-powered-hiring-solutions-by-internshala/ ; https://internshala.com/blog/best-ai-tools-for-interview-preparation/
11. Unstop: https://unstop.com/employers/ai-interview-agent/ai-interview
12. Apna: https://cxotoday.com/media-coverage/apna-co-launches-ai-job-prep-clocks-39-lakh-minutes-across-7-6-lakh-ai-interviews/ ; https://startuptalky.com/news/apna-launches-ai-job-prep/ ; https://elevenlabs.io/blog/apna-interview-agents ; https://analyticsindiamag.com/ai-news/apna-launches-indias-first-ai-interview-prep-lounge-in-mumbai-to-transform-job-readiness-experience
13. MockAI: https://www.producthunt.com/posts/1235412
14. Jobright: https://www.theregister.com/2025/06/24/ai_may_take_jobs_but/ ; https://jobright.ai/blog/what-is-the-jobright-agent-automate-your-job-search/ ; https://www.trustpilot.com/review/jobright.ai?page=5 ; https://atsverification.com/blog/jobright-ai-review-2026/
15. Simplify: https://help.simplify.jobs/articles/2415391 ; https://simplify.jobs/ai-talent-agent ; https://techcrunch.com/2024/02/07/simplify-looks-to-ai-to-help-with-job-searches-and-applications
16. Teal and Huntr: https://www.rezi.ai/posts/huntr-resume-builder-review
17. Final Round AI: https://www.g2.com/products/final-round-ai/reviews ; https://www.trustpilot.com/review/finalroundai.com
18. PM Internship: https://business-standard.com/industry/news/centralised-portal-for-internship-scheme-set-to-go-live-on-october-3-124100100974_1.html ; https://www.careerpower.in/blog/wp-content/uploads/2026/06/01152549/PM-Internship-Scheme-2026-Guidelines.pdf
19. Skill India Digital Hub: https://www.gktoday.in/skill-india-assistant ; https://nsdcindia.org/digital ; https://rsdebate.nic.in/bitstream/123456789/752985/1/PQ_266_18122024_U2667_p368_p368.pdf
20. NCS: https://labour.gov.in/sites/default/files/pib2152151.pdf ; https://www.newskart.com/indias-new-ncs-one-portal-brings-ai-style-chat-and-voice-help-to-job-search/
21. MY Bharat: `docs/MYBHARAT-COMPARISON.md` (its source list)
22. Volunteering: https://goldenvolunteer.com/?p=1436 ; https://www.nonprofitpro.com/article/golden-unveils-ai-backed-app-update-to-address-declining-volunteer-donor-engagement/ ; https://www.cbinsights.com/company/volunteermatch ; https://en.wikipedia.org/wiki/Catchafire ; https://www.pointsoflight.org/wp-content/uploads/2026/02/Building-Confidence-in-AI-Across-the-Social-Impact-Sector.pdf ; https://www.ivolunteer.in/how-ivolunteer-supports-volunteers ; https://www.goodera.com/blog/volunteer-matching-organizations
23. UGC and Vidyanjali: https://news.careers360.com/ugc-guidelines-aicte-vidyanjali-credit-student-teacher-volunteer-programme-vidyanjali-ministry-of-education/amp ; https://news.careers360.com/ugc-asks-universities-implement-community-engagement-and-social-responsibility-guidelines
24. NSS: https://nss.gov.in/sites/default/files/DO%20Letter%20with%20Guidelines.pdf ; https://pup.ac.in/PDF/nss/9.%20National%20Service%20Scheme%20Volunteers.pdf
25. Internal: `docs/AGENT-PORTAL-PLAN.md` (DPDP and Takano claims, not re-verified), `docs/MYBHARAT-COMPARISON.md`, `README.md`, `backend/app/youth.py` (match weights skills 40, availability 25, distance 20, interests 15; minimum age 16).

## 8. Merged list and build decisions (2026-12-05)
This combines two inputs: the 30 ideas above (laptop-2 research pass) and the coordinator's 12 ranked ideas
(`sewacircle-research/IDEAS-c0-2026-12-05.md`, sources listed there). Where the same idea appears in both, the
build-order rank comes from the coordinator's list.

Order of work:
1. Ideas 1-3 form the headline story: volunteer → verified proof → the agent closes the skill gap → applies overnight →
   you wake up to results.
2. Then cheap trust fixes aimed at Naukri's best-known complaints.
3. Then demo polish.

| Rank | Idea | Sources (paper / c0) | Status |
|---|---|---|---|
| 1 | Seva Passport: signed, verifiable, QR, attached to every application | I08, I10 / c0 #1 | Building (agent engine + profile page) |
| 2 | Skill-gap closer: the agent enrols you in the drive or workshop that unlocks a target, then re-applies | I02 / c0 #2 | Building (agent engine) |
| 3 | Night Shift log: digest with one-line reasons, truth-gate diff, Withdraw / Undo, caps | I03 / c0 #3 | Building (agent engine + agent page) |
| 4 | Explainable status and rejection reason | I07 | Shipped in B2 (reason required for "not needed") |
| 5 | Trust strip, verified organiser, report-and-hold | c0 #7 (part) | Shipped in B3 |
| 6 | Scam shield on posting: fee, deposit or WhatsApp-only patterns auto-held | c0 #7 | Next wave (~1.5 h) |
| 7 | Organiser response score and "expected reply by" | c0 #8 | Next wave (~1.5 h) |
| 8 | Credit mapping on the passport (UGC community-engagement course, Vidyanjali 1 credit / 45 h, NSS 240 h) | I01 | **Post-event backlog** (decided 5 Dec: not built before 8 Dec). If built later, show it only as "estimate, check with your college" |
| 9 | What-if slider ("learn Excel → 6 more internships open") | c0 #12 | Partly shipped in B5 (strength meter); extend to the pathway |
| 10 | Team-up / crew application for non-drive types | I04 / c0 #9 | Later; reuse the crew solver |
| 11 | Voice and Hinglish profile builder | c0 #4 | Later; M2 reader already planned |
| 12 | Opportunity-specific mock interview (Hinglish) | c0 #5 | Later |

**Rejected or deferred for responsible-AI reasons:**
- auto-applying for minors;
- researching a person by name;
- paid priority;
- streaks that reward volume over quality;
- any bot activity on external sites.

See §6 for the full list of rejected ideas.
