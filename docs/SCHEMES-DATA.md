# Scheme eligibility data (backend/app/portal/data/schemes.json)

**These rules are simplified demo rules written from general public knowledge. They have not been verified against official
notifications, guidelines or scheme portals** (every scheme and every rule carries `checked: false`, and the source URLs were not
opened or validated during the build). The product says so on screen and in the API: "Simplified demo rules, not an official eligibility
decision. Always confirm on the official site." (Hindi text in the data file.)

How a rule is read: each rule is `pass`, `fail` or `unknown` (a needed fact has not been given). A scheme is **not eligible** if any rule
fails, **need info** if none fails but one is unknown, **eligible** if every rule passes. Missing facts never become "not eligible".

Confidence: `high` = widely and consistently stated; `medium` = commonly stated, details or exceptions likely differ by course, trade or
year; `low` = a rough stand-in, not the real test. Anything not `high` is shown as "approximate" in the UI. Self-declared answers (income
band, category, gender, studying now, bank account) exist only in the page session / one request, are never stored in the profile, never used by
matching and never shown to organisers.

Rule types: `age_range`, `education_min`, `domicile` (Uttar Pradesh only), `district_in` (engine and tests only, no scheme uses it),
`income_max` (bands: up to Rs 2.5 lakh, 2.5 to 8 lakh, above 8 lakh), `category_in` (optional "or women"), `student_status`, `bank_account`.
Verified hours are not used by any rule (no listed scheme needs them).

| id | Scheme | Rule | Confidence | What is NOT modelled |
|---|---|---|---|---|
| `naps-apprenticeship` | National Apprenticeship Promotion Scheme. https://www.apprenticeshipindia.gov.in | age 14 or above | medium | trade-wise education limits; 18+ for hazardous trades |
| | | has a bank account | medium | stipend by direct bank transfer assumed |
| `pmkvy-short-term` | PMKVY short-term training. https://www.pmkvyofficial.org | age 15 to 45 | medium | course and centre level differences |
| `pm-internship` | PM Internship Scheme. https://pminternship.mca.gov.in | age 21 to 24 | medium | |
| | | Class 10 or higher | medium | exact list of qualifications |
| | | not in full-time study | medium | "not in full-time job" is not asked |
| | | family income up to Rs 8 lakh (band 2.5 to 8 lakh or lower) | medium | other exclusions (for example family government jobs) |
| `nss-volunteering` | National Service Scheme. https://nss.gov.in | currently a student | medium | which school or college has a unit |
| | | Class 10 or higher | low | Class 11 and 12 students join school units |
| `mybharat-nyks` | MY Bharat / Nehru Yuva Kendra volunteering. https://mybharat.gov.in | age 15 to 29 | high | |
| `up-skill-development-mission` | UP Skill Development Mission courses. https://upsdm.gov.in | Uttar Pradesh resident | medium | per-course age and education |
| `up-cm-yuva` | UP CM YUVA self-employment. https://cmyuva.up.gov.in | Uttar Pradesh resident | high | |
| | | age 21 to 40 | medium | minimum education, project criteria |
| `pm-mudra` | PM MUDRA Yojana. https://www.mudra.org.in | age 18 or above | medium | lender's own checks, business type |
| `standup-india` | Stand-Up India. https://www.standupmitra.in | age 18 or above | medium | "first new business" and loan size conditions |
| | | SC or ST, or a woman | medium | |
| `ddu-gky` | DDU-GKY. https://ddugky.gov.in | age 15 to 35 | medium | relaxations for some groups |
| | | family income up to Rs 2.5 lakh | **low** | the real test is a rural poor household (BPL or similar); the income band is only a rough stand-in |

Documents listed per scheme (Aadhaar, marksheets, bank passbook, caste or residence proof and so on) are the common ones, not an official
checklist. Before relying on any row, check the official site linked in the app.
