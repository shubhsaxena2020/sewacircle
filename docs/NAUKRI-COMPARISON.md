# Naukri.com vs UC16 vs SevaSetu - public-sources comparison

Date: 2026-12-05. Code compared: `main` at `4a19822`.

Why this exists: our pitch line is "a Naukri.com for community service", so a judge may well ask whether this is just Naukri
for volunteers. This page studies what Naukri actually does and compares it with the UC16 problem statement as written and
with what SevaSetu has today. It ends with a ranked list of things worth borrowing before or during the 8-9 Dec build.

## How we studied Naukri (and what we did not do)
- **naukri.com refused our fetcher.** Every direct request (robots.txt, Terms & Conditions, llms.txt) returned HTTP 403. We
  did not work around it: no proxies, no stealth browsers, no login, no crawling.
- **Naukri's terms reportedly forbid scraping.** Search-engine summaries of its Terms & Conditions page say they prohibit
  using "automated means to crawl and/or scrape content" (exact wording not seen first-hand) [N1]. A third-party data
  vendor says its robots.txt disallows AI and data crawlers site-wide [X1]. **So no Naukri page was loaded by our tools.**
- **Each Naukri-hosted claim is tagged by how we know it:**
  - **(S)** = read only as a search-engine summary of the cited naukri.com page, not the page itself. Before quoting one on
    stage, a person should open that page in a normal browser and check it.
  - **(P)** = primary document we read in full. For Naukri's numbers these are Info Edge's own earnings-call transcripts,
    downloaded from infoedge.in.
  - **(3P)** = third-party page we read (App Store, news, review sites).
- **"Not found" means not found in our sources**, not proof that the feature is absent.
- **Complaint sites are self-selected**, and Naukri disputes many complaints.

## The UC16 statement (verbatim, from the official use-case page)
> **Challenge:** Young people often struggle to find community projects that align with their skills, interests, location and
> availability. Organisers also face challenges in identifying suitable volunteers, forming balanced teams and tracking
> individual contributions, making it difficult to recognise and document volunteer experience.
>
> **Expected solution:** An AI-powered platform that matches young people with relevant community projects based on their
> skills, interests, location and availability. It helps organisers form teams with complementary abilities, tracks and
> verifies volunteer contributions, and maintains a record of each volunteer's experience to recognise their participation
> and community impact.

(Source: `ai-kaushal-research/01_OFFICIAL_USECASES.md`, copied from the AI Kaushal site.)

UC16 therefore asks for four things:
- **A1** match youth to projects on skills, interests, location and availability;
- **A2** help organisers form balanced teams;
- **A3** track and verify contributions;
- **A4** keep a per-volunteer experience record.

Naukri is strong on A1-style matching. In the sources we read it has nothing like A2-A4, because hiring ends at one offer to one person; the nearest thing to A3 is NChecked, which is premium and recruiter-facing.

## Naukri in numbers (Info Edge filings)
| Metric | Value | Period | Source |
|---|---|---|---|
| Recruitment billings | Rs 2,374 cr (+10%); revenue Rs 2,256 cr (+14%); operating margin 57% | FY26 (standalone) | [IE2] (P) |
| Recruitment billings | "grew by over 17%" (about 15% underlying) | Q1 FY27, Apr-Jun 2026 | [IE1] (P) |
| Resume database | "approximately 118 million resumes", "over 25,000 new profiles being added every day", "850,000 daily profile modifications" | Q1 FY27 | [IE1] (P) |
| Corporate customers | "served over 128,000 corporate customers" | FY25 | [IE3] (P) |
| Paid job-seeker business (Naukri 360) | FY26 billings Rs 176 cr (+19%); paid subscribers rose from 1.3% to 2.6% of monthly active users over six quarters | FY26 / Q1 FY27 | [IE2], [IE1] (P) |
| AI usage (management claim) | AI mock interviews "used by 1.5 million users monthly"; AI resumes "powering 3 million profiles monthly" | May 2026 | [IE2] (P) |
| AI-Rex, recruiter agent | live at "more than 4,000" enterprise customers and recruitment firms; about 400 of the free trials converted to paying (management); launch rate card Rs 3,500 per mandate for companies, Rs 2,500 for consultants | end of Jun 2026 | [IE1] (P) |
| iOS app rating | 4.7/5 from 3.8K ratings (storefront-dependent) | seen 2026-12-05 | [A1] (3P) |

Two things we could not establish:
- **Naukri's app share of traffic.** The app-share percentages in the Q1 FY27 call are for 99acres, not Naukri.
- **Primary Q2 FY27 figures.** Secondary reports give about 12.6% recruitment billings growth and an AI/data-products run
  rate of about Rs 240 cr [X11] (unverified against a primary source).

## How Naukri works
### Job seeker loop
1. **Profile.** The profile has employment, education, key skills and resume sections. Each section adds to a completion
   score, and fields are "highly recommended" rather than mandatory [N3] (S). Third-party blogs claim complete profiles get
   more recruiter views; this is unverified.
2. **Recommendations.** "Naukri uses a machine learning based algorithm to recommend the best jobs for your profile."
   Preferred location, industry and salary narrow the list [N4] (S).
   - Engineering interviews name a recommendation system, RecoClus, that uses "over 200 multiple models" and learns from past
     applications and search behaviour [X2] (3P).
   - Management credits newer recommendation models with a "15-20%" lift in job-seeker engagement (FY25 call) [IE3] (P).
   - **We found no public explanation of a seeker-facing "% match" or its reasons.**
3. **Search filters** cover industry, function, location and experience, plus categories such as fresher, internship,
   walk-in, remote and part-time [A1] (3P).
4. **Applying.** Applications are capped at 50 per day [N5] (S). Status labels include "Applied, Application Sent,
   Application Viewed, Resume Viewed, Shortlisted, Not Shortlisted, Contacted by Email, Job Closed" [N4] (S). A seeker sees
   how many recruiters viewed or searched their profile; only some recruiters leave contact details [N6] (S).
5. **Alerts** are built from resume text plus chosen role, industry and function [N7] (S). The app lets you create up to
   5 job alerts [A1] (3P).
6. **Paid seeker products:**
   - Naukri Pro at Rs 999 / 1,999 / 2,999 for 1 / 3 / 6 months, per an advertorial press release of Nov 2025 [X3] (3P);
   - the AI Resume Maker and AI Mock Interview;
   - "Neo", an auto-apply agent that, per Naukri's own marketing, "tailors" the resume and applies to matching jobs [N8] (S).
     Info Edge names "Jobseeker Agent Neo" among the products behind paid-subscriber growth [IE1] (P).

### Recruiter loop
1. **Job posting** with personalised application filters [N9] (S). The recruiter app adds targeting by gender, language,
   locality and qualification, and AI-written job descriptions [A2] (3P).
2. **Resdex**, the resume-database search: Boolean search, filters for notice period, designation and company, folders,
   saved-search alerts, and bulk email to up to 160 resumes at once [N10] (S). Recruiters can also filter by "resume
   freshness", which shows when a candidate was last active [N11] (S, a 2016 post).
3. **AI Relevance Score.** It ranks applicants on "skills, designation, experience, salary, location, education", with a
   hover breakdown and a feedback prompt when rejecting applicants [N12] (S).
4. **AI-Rex** is an "agentic recruitment platform... from job mandate intake to candidate shortlisting". It contacts
   candidates, confirms interest and runs editable pre-screening questions [IE2] (P), [N13] (S).
5. **NChecked** ("Naukri Verified") profiles are offered inside the premium product PremiumX, aimed at hires above
   Rs 30 lakh a year [X4] (3P). What exactly is verified is not stated in our third-party sources.

### Trust, safety and privacy
- **Naukri's own warnings.** Naukri says it "doesn't ask you to pay for applying to jobs or for getting an interview". Its
  Security Centre lists red flags: payment demands, on-the-spot hiring, and recruiters using free email domains [N14] (S).
- **No verification badge found.** We found no employer or recruiter badge that job seekers can see; this is unverified.
- **Privacy controls.** Per its FAQ there is no name-only hiding. "Not Searchable" removes you from recruiter search (and
  stops employer contact), and "Block Companies" tries to hide you from chosen employers [N15] (S).
- **Data incidents:**
  - May 2025: an API bug exposed recruiter email addresses. Naukri said it was fixed [X5] (3P).
  - May 2020: a dump of data on 29 million job seekers circulated on the dark web. Naukri said the data dated from
    2006-2012 and it found no proof it was collected from Naukri.com [X6] (3P).

### What users complain about (qualitative)
- **Trustpilot: 1.6/5 from 201 reviews, 65% of them 1-star (as of 2026-12-05)** [X7] (3P). Main themes:
  - paid plans that don't produce interview calls;
  - "applied but no response" (Naukri's replies apologise and ask reviewers to email support);
  - support that is hard to reach.
- **Spam and over-exposure.** In one viral post a job seeker wrote: "My resume gets blasted all over the place with my personal
  information"; a commenter added "Naukri calls are mostly spam" [X8] (3P).
- **Impersonation scams.** In one complaint (Aug 2022) a caller said to be from Naukri asked for Rs 2,800 to schedule an
  interview; Naukri said the call was not from it [X9] (3P).
- **The app stores look much better** (iOS 4.7/5) [A1]. Review sites and app stores sample different users.

### Language
- **The main apps are English-only.** The iOS listings of both the seeker app and the recruiter app show English only [A1],
  [A2] (3P).
- **Info Edge serves vernacular, blue-collar users through a separate app, JobHai.** Revenue was about Rs 15 cr last year,
  against "burning close to Rs.50 crores a year" [IE1] (P). It is reported to work in Hindi and several regional languages
  with audio resumes [X10] (3P; page unreachable when re-checked, corroborated by other articles; languages not confirmed
  from a primary source).

## Feature by feature
UC16 column: which of the four asks the row serves (A1 match, A2 balanced teams, A3 verified contributions, A4 experience
record), or "-" if UC16 does not ask for it.

SevaSetu column: what exists at `4a19822`. Items marked M1-M4 are build-day modules from `docs/HACKDAY.md`, **not built
yet**.

| # | Capability | Naukri | UC16 | SevaSetu has | Gap / note |
|---|---|---|---|---|---|
| 1 | Profile build | Sectioned profile with a completion score (S) | A1 (needs skills, interests, location, availability) | Structured youth profile: age, location, skills, interests, time slots | No completeness meter (borrow B5) |
| 2 | Profile from free text / resume | Resume upload; resume text feeds recommendations (3P); AI Resume Maker (P) | A1 | **Not yet.** M2: AI Hinglish profile reader, personal details masked first | M2 is our equivalent; keep it |
| 3 | Recommendations | ML recommendations, RecoClus "200+ models" (3P) | A1 | Top-10 projects for one youth (`POST /api/youth/recommend`) | Fine at our scale |
| 4 | Match score shown to the seeker | No public seeker-facing explanation found | A1 | **% match split into skills 40 / availability 25 / distance 20 / interests 15, with reasons and an "improve" tip** | Where we are ahead: explained, not opaque |
| 5 | Hard eligibility rules | Recruiter-side filters (S) | A1 (implied) | Age, 18+ projects, travel limit checked before scoring, never traded off | Ahead, for safety reasons |
| 6 | Apply loop | One-click apply, 50 per day cap (S) | A1 → A2 | Opt-in per drive in the data model (`opted_in_task_ids`); **no apply button yet (M1)** | M1; add the status timeline (B2) and an over-commit guard (B4) |
| 7 | Application status for the seeker | 8 status labels from Applied to Job Closed (S) | - (but it fixes the "no response" complaint) | None | **Borrow (B2)** |
| 8 | Alerts | Resume- and preference-based alerts (S) | A1 | None | B7, low priority |
| 9 | Organiser searches the whole pool | Resdex Boolean search, bulk email to 160 (S) | A2 | **Deliberately not:** organisers see only people who opted in to their drive | Deliberate difference |
| 10 | Applicant ranking for the organiser | AI Relevance Score on 6 factors with a breakdown (S) | A2 | The solver picks a whole crew with a reason per pick; "why not X?" counterfactuals | Show the per-applicant breakdown in the M1 list (B1) |
| 11 | Balanced team formation | Not applicable (hiring fills one seat) | **A2** | **CP-SAT crew: role coverage, head counts, a standby for each critical role, fairness rotation, novice-mentor pairs** | Our core; Naukri has no equivalent |
| 12 | Readiness verdict and dropouts | Not applicable | A2 | READY / NOT READY + recruit requests; live repair after a dropout | Our core |
| 13 | Verifying skills | NChecked, premium and recruiter-facing (3P) | A3 | Safety roles accept host-checked skills only | Same idea, applied to safety |
| 14 | Contribution tracking | Not applicable | **A3** | AI-drafted contribution cards, deterministic flags, host confirm/correct/reject, hash-chained ledger | Our core |
| 15 | Experience record | Mostly self-declared; verification (NChecked) limited to premium, recruiter-facing profiles | **A4** | Unsigned credential export per card; **per-youth record page = M3** | M3 closes A4 visibly |
| 16 | Minors / consent | Not found | - (youth includes 16-17) | Eligibility check before scoring; guardian-consent rule blocks a minor's card; **roster consent gate = M4** | M4 |
| 17 | Anti-fraud | "We never ask for money" notices, Security Centre (S) | - | None in the UI; the organiser role is a demo switch, not authenticated | **Borrow (B3)** |
| 18 | Privacy controls | Not Searchable, Block Companies (S) | - | Opt-in per drive; names, phone numbers and IDs masked before every LLM call; synthetic data | Add pause and block (B6) |
| 19 | AI agents | Neo auto-apply; AI-Rex recruiter agent (P) | - | None, by choice | Deliberate: volunteering consent must be a person's own act |
| 20 | Language | Main apps English-only; Hindi via the separate JobHai (3P) | - | Hindi UI; Hindi and English briefs read by the LLM; M2 reads Hinglish | Ahead |
| 21 | Mobile | Native iOS and Android apps (3P) | - | Web app only | Out of scope for 24 hours |
| 22 | Business model | Recruiters pay (Rs 2,374 cr FY26 billings), plus paid seeker plans | - | None; designed to work alongside government platforms | Different by design |

## What to borrow, ranked by judge impact ÷ hours
How the ranking works:
- **Impact** is our judgement (1-5) of how much the item moves the six hackathon criteria.
- **Hours** are rough estimates for one person on our stack.
- **Timing:** everything is sized for the build window (11:00 8 Dec to 11:00 9 Dec). Building any of it before the event
  depends on the open organiser question about code written beforehand (ADR-001), so treat these as build-day work unless
  that rule is confirmed.

| Rank | Borrow | From Naukri | What we would build | Impact | Hours | Ratio | Rides on |
|---|---|---|---|---|---|---|---|
| **B1** | Per-applicant match breakdown for the organiser | AI Relevance Score with a hover breakdown (S) | In the M1 applicant list, show each opted-in youth's existing skills / availability / distance / interest parts plus the solver's pick-or-standby reason. Reuses `youth.py` parts; no new model | 5 | 1.5 | 3.3 | M1 |
| **B3** | Trust strip: "SevaSetu never asks for money", a verified-organiser badge, a report button | Security Centre warnings (S); scam complaints (3P) | A fixed notice on the youth pages. Each drive shows a "verified by District Youth Office" badge (mock flag in the synthetic data). The report button creates a ledger entry and holds the drive | 4 | 1.5 | 2.7 | - |
| **B2** | Status timeline for the youth | Application status labels (S); "applied but no response" (3P) | Applied → Seen by organiser → In crew / Standby / Not needed this time (with the reason) → Confirmed → Attended → Host-confirmed card | 5 | 2 | 2.5 | M1 + M3 |
| **B4** | Over-commit guard | 50-applications-per-day cap (S) | Block opting in to two drives in the same time slot and cap open commitments per weekend; show "you already committed to X" | 2.5 | 1 | 2.5 | M1 |
| **B5** | Profile strength meter | Profile completion score (S) | A 0-100 meter from filled skills, interests, slots and location, linked to the existing "improve" tip ("add a Sunday slot to unlock 3 projects") | 3 | 1.5 | 2.0 | M2 |
| B6 | Pause and block controls | Not Searchable / Block Companies (S) | "Pause me" removes the youth from every new drive's pool; block one organiser | 3 | 1.5 | 2.0 | M1 |
| B7 | New-drive alerts | Job alerts (S) | An in-app list of new drives above X% match (no SMS or email in the demo) | 3 | 3 | 1.0 | - |

**Recommended top 5 for build day: B1, B3, B2, B4, B5.** About 7.5 hours in total, mostly on top of M1-M3, which are
already planned. B1 and B2 make the apply loop (M1) visibly two-sided. B3 answers the obvious "fake drives" question with
something on screen.

### Not borrowed, on purpose (volunteering ≠ hiring)
| Naukri does | We do not | Why |
|---|---|---|
| Recruiters search and bulk-email the whole resume database (Resdex) | Organisers see only people who opted in to their drive | Volunteers didn't ask to be found. A prominent complaint in the posts we read was over-exposure ("resume gets blasted") and spam |
| Auto-apply agent (Neo) | No auto-apply, no auto-commit | A volunteer commitment, and a guardian's consent for a minor, must be the person's own act. Auto-applying creates no-shows, which break crews |
| Single-score ranking that picks the "best" candidate | The solver picks a balanced crew with standbys and fairness rotation | One hire wants the best person. A drive needs every role covered and must survive a dropout. Picking the best scorer every time burns out the same few people |
| "Resume freshness" / last-active signal for recruiters | Not used | It would favour people who are online most, not people who show up. Our reliability evidence comes from host-confirmed attendance |
| Paid seeker plans sold as improving your profile's chances | No paid tier | A public volunteering service shouldn't sell priority; complaints about paid plans are a leading Trustpilot theme |
| Self-declared skills accepted as stated | Safety roles (first aid, driving, disaster response) need a host-checked skill | A wrong hire costs money; a wrong first-aider costs safety |

## Likely judge questions, with honest answers
1. **"Isn't this just Naukri for volunteers?"**
   - The youth side is deliberately familiar: a profile, ranked projects, a % match.
   - But Naukri's job ends when one seeker is matched to one opening. UC16 also asks for balanced teams (A2), verified
     contributions (A3) and an experience record (A4). We found no equivalent of A2 or A4 on Naukri; the nearest thing to
     A3 is NChecked, which is premium and recruiter-facing.
   - Our core is the crew decision: READY or NOT READY, standbys, safety roles, fairness rotation. After the drive, a
     host-confirmed contribution record replaces a self-written resume.
2. **"Naukri has about 118 million resumes and over 200 models in its recommendation engine. Why would your matching be better?"**
   - We don't claim better ranking. Our % match is a fixed, explained 4-part sum, so a 17-year-old can see why a project is
     70%.
   - The hard part we solve is constraint satisfaction for a whole crew, measured at 7/10 drives READY against 1/10 for
     nearest-skill matching on synthetic data (`docs/EVAL_RESULTS.md`). These are proxy numbers, not field impact.
3. **"Job portals are full of fake jobs. How do you stop fake drives?"**
   - Today the organiser role is a demo switch, not real login. We say so on screen.
   - The B3 design adds a never-pay notice, a District-Youth-Office-verified badge on drives, and a report button that holds
     a drive.
   - Real deployment would take organisers from an authority such as the District Youth Office, not from open sign-up.
4. **"What about youth who apply everywhere and then don't show up?"**
   - The over-commit guard (B4) blocks double-booking a time slot.
   - Every critical role has a standby, and dropping a volunteer repairs the crew live.
   - Status updates (B2) mean nobody is left on "applied" with no answer.
5. **"Why no AI agent that applies for youth, like Naukri's Neo?"**
   - Commitment and guardian consent have to be the young person's own act.
   - The AI's job here is to read messy Hindi and Hinglish text and to draft contribution cards for a human to confirm.
     It never decides on its own.
6. **"Language?"**
   - Naukri's main apps list English only. Info Edge serves Hindi-first users through a separate app.
   - We read Hindi and English briefs, M2 reads Hinglish profiles, and the interface switches to Hindi.
7. **"Privacy?"**
   - We have no database for organisers to browse.
   - Youth opt in per drive.
   - Names, phone numbers and ID numbers are masked before any model call.
   - All demo data is synthetic.
8. **"How would this scale or pay for itself?"**
   - Naukri's model is recruiters paying (Rs 2,374 cr recruitment billings, FY26).
   - Ours is a public-service deployment cost alongside existing government platforms. See `docs/MYBHARAT-COMPARISON.md` for
     the integration story.

## Sources (all accessed 2026-12-05)
**Info Edge filings, primary, read in full**
- [IE1] Q1 FY27 earnings-call transcript, 10 Aug 2026 - https://www.infoedge.in/pdfs/financial_pdfs/f_Earnings/investor-concall-transcript-14aug26.pdf
- [IE2] Q4 FY26 earnings-call transcript, 22 May 2026 - https://www.infoedge.in/pdfs/financial_pdfs/f_Earnings/investor-concall-transcript-28May2026.pdf
- [IE3] Q4 FY25 earnings-call transcript, 3 Jun 2025 - https://www.infoedge.in/announcements/IEIL%20EarningCallTranscript03june2025.pdf

**Naukri-hosted pages, seen only as search-engine summaries (S)**: naukri.com returned 403 to our fetcher; open these by
hand before quoting.
- [N1] Terms & Conditions - https://www.naukri.com/termsconditions
- [N3] Profile FAQ - https://www.naukri.com/faq/job-seeker-create-naukri-profile
- [N4] Getting around Naukri FAQ (recommendations, application statuses) - https://www.naukri.com/faq/job-seeker-getting-around-naukri
- [N5] Apply FAQ (50 applications per day) - https://www.naukri.com/faq/job-seeker-apply
- [N6] Recruiter views of a profile - https://resume.naukri.com/frequently-asked-questions-faq/how-do-i-view-the-details-of-recruiters-who-have-viewed-my-displayed-profile-on-your-website/
- [N7] Job alerts blog - https://www.naukri.com/blog/how-to-get-maximum-value-out-of-naukri-job-alerts/
- [N8] Neo auto-apply agent - https://www.naukri.com/naukri360/neo-auto-apply-job-agent
- [N9] New job-posting experience - https://recruiterzone.naukri.com/introducing-new-job-posting-experience-for-recruiters
- [N10] Resdex FAQ and guide - https://www.naukri.com/faq/recruiter-resdex ; https://www.naukri.com/recruit/learning-center/guides/resdex
- [N11] Resume freshness (2016) - https://recruiterfaq.naukri.com/2016/12/29/what-is-resume-freshness
- [N12] AI Relevance Score - https://recruiterzone.naukri.com/identify-relevant-applies-with-great-ease
- [N13] AI-Rex - https://www.naukri.com/blog/recruiter-ai-rex/
- [N14] Security advice and Security Centre - https://www.naukri.com/faq/job-seeker-security-advice ; https://company.naukri.com/landing-page/fakejobtrend/new/index.html
- [N15] Privacy FAQ - https://resume.naukri.com/frequently-asked-questions-faq/category/general/privacyconfidentiality

**App stores (3P, read)**
- [A1] Naukri iOS app - https://apps.apple.com/app/id482877505
- [A2] Naukri Recruiter iOS app - https://apps.apple.com/app/id1212200323

**Third party (3P)**
- [X11] Q2 FY27 analysis (secondary, unverified against a primary source) - https://compoundingai.in/market-news/naukri-q2-fy27-results-analysis
- [X1] JobsPipe on Naukri's robots.txt - https://jobspipe.dev/sources/naukri
- [X2] Analytics India Magazine, data-science hiring at Naukri (RecoClus) - https://analyticsindiamag.com/interview-hiring-process/data-science-hiring-process-at-naukri-com/
- [X3] Tribune (press release, advertorial), AI Resume Maker and Naukri Pro prices - https://www.tribuneindia.com/news/business/naukri-launches-ai-powered-resume-maker-to-help-job-seekers-build-professional-recruiter-ready-cvs-effortlessly
- [X4] Storyboard18, AI-Rex / PremiumX / Talent Pulse launch, 6 Jul 2026 - https://www.storyboard18.com/amp/digital/naukri-launches-ai-powered-hiring-ecosystem-ws-l-103287.htm
- [X5] TechCrunch, recruiter email exposure, 23 May 2025 - https://techcrunch.com/2025/05/23/naukri-exposed-recruiter-email-addresses-researcher-says
- [X6] Inc42, 2020 dark-web data claim and Naukri's response - https://inc42.com/buzz/data-of-29-mn-job-seekers-on-naukri-times-jobs-among-others-on-sale-in-dark-web/
- [X7] Trustpilot - https://www.trustpilot.com/review/naukri.com
- [X8] Business Today, viral job-seeker post, 9 Jan 2025 - https://www.businesstoday.in/latest/trends/story/linkedin-naukri-nothing-short-of-horror-frustrated-job-seeker-on-how-job-platforms-in-2025-are-sucking-soul-460167-2025-01-09
- [X9] ConsumerComplaints, impersonation asking for money - https://www.consumercomplaints.in/naukri-com-im-complaining-about-a-call-says-naukri-for-a-job-interview-and-they-asked-me-to-pay-2800-for-scheduling-an-interview-c3291135
- [X10] Outlook Startup, JobHai and Vi (unreachable when re-checked on 2026-12-05) - https://startup.outlookindia.com/sector/saas/job-hai-partners-with-vi-to-enhance-job-seeking-experience-news-9977

## Limits
- We did not use naukri.com itself, so the claims marked (S) need a human check in a browser.
- The Google Play rating, Reddit threads and MouthShut pages could not be read.
- The exact launch dates of Neo and Naukri 360 were not found.
- Naukri ships often, so features may exist that our sources don't describe.
