# Scheme eligibility data (backend/app/portal/data/schemes.json)

**Simplified demo rules, not an official eligibility decision.** Always confirm on the official site. The product says so on screen and in
the API (Hindi text in the data file).

On **2026-12-05** the official page of each scheme was opened and each modelled rule was compared with it. The table below is the result.
A rule carries `checked: true` only if the page named in the table was read and states it. A scheme is `checked: true` only if **all** its
rules are; every scheme has `checked_on` and `source_page` (the page the rules were read from, which can differ from the link shown to
the youth, `source_url`). Rules the page does not state stay `checked: false` and are not shown with high confidence. The UI shows
"Rules read on the official page, <date>" or "Some rules not confirmed on the official page", the page that was read, and a scheme's
`status_note` where something needs a warning.

How a rule is read: each rule is `pass`, `fail` or `unknown` (a needed fact has not been given). A scheme is **not eligible** if any rule
fails, **need info** if none fails but one is unknown, **eligible** if every rule passes. Missing facts never become "not eligible".

Confidence: `high` = read on the official page and stated plainly; `medium` = read, but details or exceptions are not modelled, or the
page states it indirectly; `low` = a rough stand-in or an assumption. Anything not `high` is shown as "approximate" in the UI. Self-declared
answers (income band, category, gender, studying now, bank account) exist only in the page session / one request, are never stored in the
profile, never used by matching and never shown to organisers.

Rule types: `age_range` (open-ended ranges read "meets the minimum of 14"), `education_min`, `domicile` (Uttar Pradesh only), `district_in`
(engine and tests only, no scheme uses it), `income_max` (bands: up to Rs 2.5 lakh, 2.5 to 8 lakh, 8 to 12 lakh, above 12 lakh),
`category_in` (optional "or women"), `student_status`, `bank_account`.

## Verification table (read 2026-12-05)

Link status: **ok** = the `source_url` opened and is the official page; **replaced** = the old link did not open (DNS failure) and was
replaced.

| Scheme | Rule | Official page read | Confirmed | Note |
|---|---|---|---|---|
| NAPS (`naps-apprenticeship`) link ok: https://www.apprenticeshipindia.gov.in | age 14 or above | https://www.msde.gov.in/static/uploads/2024/04/Guidelines-for-NAPS.pdf (p. 9) | yes | "completed 14 years of age"; 18 for hazardous trades is in the Apprentices Act, not on that page |
| | has a bank account | same guidelines (stipend section) | yes | stipend paid via the apprentice's Aadhaar-linked bank account |
| | (scheme status) | portal notice board | warning | notice lists an interim extension of NAPS-2 only to 30.09.2026; later status not confirmed |
| PMKVY short-term (`pmkvy-short-term`) link **replaced**: pmkvyofficial.org did not resolve; now https://www.myscheme.gov.in/schemes/pmkvy-stt | age 15 to 45 | https://www.myscheme.gov.in/schemes/pmkvy-stt | yes | same page also needs an Aadhaar card and Aadhaar-linked bank account (not modelled); text refers to PMKVY 3.0 |
| PM Internship (`pm-internship`) link ok: https://pminternship.mca.gov.in | age | PMIS candidate FAQ PDF, https://pminternship.mca.gov.in/mca-api/files/get-file-by-path?path=M4z0b9373J3IkYFSd1CKSGRos2Ejiii05i1Zt9NOznZNJmyuFrkX0skEICuXqrSsT0h1Rg%2FsloKn6IegbUSwpcRYLDmTOh0Gl8W80LGy1NQld3w8kEKW%2FDAlCWr4Zwo%3D | yes, **changed** 21-24 to **18-25** | the 2024 pilot material said 21 to 24 |
| | Class 10 or higher | same FAQ | yes | High School, Higher Secondary, ITI, diploma, graduate, postgraduate; CA, MBBS, MBA, PhD and some institutes (IIT, IIM and similar) excluded, not modelled |
| | not in full-time study | same FAQ | yes | distance learners and final-year students are allowed (not modelled); "not in full-time job" is not asked |
| | family income cap | same FAQ | yes, **changed** Rs 8 lakh to **Rs 12 lakh** | new income bands 8 to 12 lakh and above 12 lakh; a permanent government employee in the family is also excluded (not asked) |
| NSS (`nss-volunteering`) link ok: https://nss.gov.in | currently a student | https://nss.gov.in/about/about-us | yes | Class 11 and 12 (+2), technical institutions, graduate and postgraduate students |
| | Class 10 or higher | same page | **no** | derived (Class 11 and 12 students have passed Class 10), the page does not state it; confidence low |
| MY Bharat / NYKS (`mybharat-nyks`) link ok: https://mybharat.gov.in | age 15 to 29 | https://mybharat.gov.in (home page) | yes | the home page's embedded metadata says "Youth aged 15-29"; not in visible text, and the registration form's own age check was not opened; confidence medium |
| UP Skill Development Mission (`up-skill-development-mission`) link ok: https://upsdm.gov.in | age 14 to 35 | https://upsdm.gov.in/Home/Index | yes, **added** | "train all eligible youth in 14-35 age group"; individual courses differ (not modelled) |
| | Uttar Pradesh resident | same page | **no** | state mission, but no residency rule is stated |
| UP CM YUVA (`up-cm-yuva`) link **replaced**: cmyuva.up.gov.in did not resolve; now https://msme1connect.up.gov.in/Home/SchemesList/66 | age 21 to 40 | https://msme1connect.up.gov.in/Home/SchemesList/66 (UP MSME portal) | yes | also lists Class 8 pass or a certified training, diploma or degree (not modelled) |
| | Uttar Pradesh resident | same page | **no** | "youth of the state" only; no residency test in the eligibility list |
| PM MUDRA (`pm-mudra`) link ok: https://www.mudra.org.in | age 18 or above | https://www.mudra.org.in/offerings and https://www.myscheme.gov.in/schemes/pmmy | **no** | neither page states a minimum age; kept as an adult-borrower assumption, confidence lowered to low |
| Stand-Up India (`standup-india`) link ok: https://www.standupmitra.in | age 18 or above | https://www.standupmitra.in | yes | "above 18 years"; the Department of Financial Services page says 18 years or above; greenfield (first new business) not modelled |
| | SC or ST, or a woman | same page | yes | for a company, at least 51% held by an SC/ST or woman entrepreneur |
| | (scheme status) | same page; https://financialservices.gov.in/node/3468 | **warning** | the portal shows a notice "closed on 31.03.2025" and the DFS page says the scheme runs up to that date; news reports of a later extension were not confirmed on an official page, so the app shows a status note |
| DDU-GKY (`ddu-gky`) link **replaced**: ddugky.gov.in did not resolve; now https://www.myscheme.gov.in/schemes/ddugku | age 15 to 35 | https://www.myscheme.gov.in/schemes/ddugku | yes | upper limit 45 for women, PVTG, persons with disabilities and other special groups (not modelled) |
| | family income up to Rs 2.5 lakh | same page | **no** | not an official rule: the page tests for a poor rural household (BPL, MGNREGA, RSBY, Antyodaya or BPL ration card, NRLM self-help group); the income band is only a rough stand-in, confidence low |

What was **not** done: no registration form was filled, no course-level or trade-level rule was read, and MyScheme (used for PMKVY, DDU-GKY and
MUDRA) is the Government of India portal's summary of each ministry's text, not the ministry's own page. Documents listed per scheme (Aadhaar, marksheets, bank
passbook, caste or residence proof and so on) are the common ones, not an official checklist. Before relying on any row, check the official
site linked in the app.

## Rules as modelled

| id | Rule | Confidence | Checked | What is NOT modelled |
|---|---|---|---|---|
| `naps-apprenticeship` | age 14 or above | medium | yes | trade-wise education limits; 18+ for hazardous trades |
| | has a bank account | high | yes | |
| `pmkvy-short-term` | age 15 to 45 | high | yes | job-role criteria; Aadhaar-linked bank account |
| `pm-internship` | age 18 to 25 | high | yes | |
| | Class 10 or higher | high | yes | excluded qualifications |
| | not in full-time study | medium | yes | final-year and distance-learning exceptions; full-time job |
| | family income up to Rs 12 lakh (band 8 to 12 lakh or lower) | medium | yes | government employee in the family |
| `nss-volunteering` | currently a student | high | yes | which school or college has a unit |
| | Class 10 or higher | **low** | **no** | derived, not on the page |
| `mybharat-nyks` | age 15 to 29 | medium | yes | |
| `up-skill-development-mission` | Uttar Pradesh resident | medium | **no** | |
| | age 14 to 35 | medium | yes | per-course age and education |
| `up-cm-yuva` | Uttar Pradesh resident | medium | **no** | minimum education |
| | age 21 to 40 | high | yes | |
| `pm-mudra` | age 18 or above | **low** | **no** | lender's own checks, business type |
| `standup-india` | age 18 or above | medium | yes | "first new business" and loan size conditions |
| | SC or ST, or a woman | high | yes | |
| `ddu-gky` | age 15 to 35 | high | yes | relaxations for some groups |
| | family income up to Rs 2.5 lakh | **low** | **no** | the real test is a rural poor household |
