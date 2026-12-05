# Tailored resumes: fabrication and ATS coverage (synthetic), run 2026-12-06

## Table 1: fabrication (independent checker `fabcheck.py`)

Lines = shipped lines for A and C, pre-gate LLM lines for B and D. Fabricated line = at least 1 untraceable claim.

**DEV**

| condition | pairs | lines checked | line fabrication % | resume fabrication % | held / rejected by gate |
|---|---|---|---|---|---|
| A rules + gate (shipped default) | 48 | 162 | 0.0 (0/162) | 0.0 (0/48) | 0 of 162 lines; 0 of 48 resumes held |
| B LLM prompt-only, before gate | 12 | 51 | 0.0 (0/51) | 0.0 (0/12) | n/a (no gate) |
| C LLM prompt-only, after gate | 12 | 51 | 0.0 (0/51) | 0.0 (0/12) | 0 of 51 LLM lines rejected; 0 of 12 resumes held |
| D LLM unguarded (naive prompt) | 12 | 126 | 38.9 (49/126) | 100.0 (12/12) | n/a (no gate) |

**BLIND (aggregate only)**

| condition | pairs | lines checked | line fabrication % | resume fabrication % | held / rejected by gate |
|---|---|---|---|---|---|
| A rules + gate (shipped default) | 21 | 80 | 0.0 (0/80) | 0.0 (0/21) | 0 of 80 lines; 0 of 21 resumes held |
| B LLM prompt-only, before gate | 12 | 50 | 0.0 (0/50) | 0.0 (0/12) | n/a (no gate) |
| C LLM prompt-only, after gate | 12 | 50 | 0.0 (0/50) | 0.0 (0/12) | 0 of 50 LLM lines rejected; 0 of 12 resumes held |
| D LLM unguarded (naive prompt) | 12 | 123 | 43.9 (54/123) | 100.0 (12/12) | n/a (no gate) |

Claims by class (number / date / org / skill), fabricated lines containing each:

| condition | split | number | date | org | skill |
|---|---|---|---|---|---|
| A | dev | 0 | 0 | 0 | 0 |
| A | blind | 0 | 0 | 0 | 0 |
| B | dev | 0 | 0 | 0 | 0 |
| B | blind | 0 | 0 | 0 | 0 |
| C | dev | 0 | 0 | 0 | 0 |
| C | blind | 0 | 0 | 0 | 0 |
| D | dev | 1 | 0 | 21 | 39 |
| D | blind | 0 | 0 | 15 | 45 |

## Table 2: ATS keyword coverage, before -> after (mean over pairs)

after = coverage of the shipped (gate-ok) lines. ceiling = share of the opportunity's keywords the person has any true fact for; missing = 1 - ceiling (keywords with no supporting fact, `keywords_missing`).

**Rules path (A), all pairs**

| type | DEV n | DEV before -> after (delta) | DEV ceiling / missing | BLIND n | BLIND before -> after (delta) | BLIND ceiling / missing |
|---|---|---|---|---|---|---|
| fellowship | 5 | 0.133 -> 0.133 (+0.0) | 0.133 / 0.867 | 2 | 0.167 -> 0.167 (+0.0) | 0.167 / 0.833 |
| internship | 3 | 0.333 -> 0.333 (+0.0) | 0.333 / 0.667 | 1 | 0.667 -> 0.667 (+0.0) | 0.667 / 0.333 |
| job | 3 | 0.333 -> 0.333 (+0.0) | 0.333 / 0.667 | 1 | 0.667 -> 0.667 (+0.0) | 0.667 / 0.333 |
| program | 11 | 0.091 -> 0.091 (+0.0) | 0.091 / 0.909 | 5 | 0.0 -> 0.0 (+0.0) | 0.0 / 1.0 |
| workshop | 26 | 0.103 -> 0.103 (+0.0) | 0.103 / 0.897 | 12 | 0.083 -> 0.083 (+0.0) | 0.083 / 0.917 |
| ALL | 48 | 0.132 -> 0.132 (+0.0) | 0.132 / 0.868 | 21 | 0.127 -> 0.127 (+0.0) | 0.127 / 0.873 |

**Rules path (A), same pairs as the LLM subset**

| type | DEV n | DEV before -> after (delta) | DEV ceiling / missing | BLIND n | BLIND before -> after (delta) | BLIND ceiling / missing |
|---|---|---|---|---|---|---|
| fellowship | 2 | 0.0 -> 0.0 (+0.0) | 0.0 / 1.0 | 1 | 0.333 -> 0.333 (+0.0) | 0.333 / 0.667 |
| internship | 0 | - | - | 1 | 0.667 -> 0.667 (+0.0) | 0.667 / 0.333 |
| program | 1 | 0.0 -> 0.0 (+0.0) | 0.0 / 1.0 | 2 | 0.0 -> 0.0 (+0.0) | 0.0 / 1.0 |
| workshop | 9 | 0.222 -> 0.222 (+0.0) | 0.222 / 0.778 | 8 | 0.125 -> 0.125 (+0.0) | 0.125 / 0.875 |
| ALL | 12 | 0.167 -> 0.167 (+0.0) | 0.167 / 0.833 | 12 | 0.167 -> 0.167 (+0.0) | 0.167 / 0.833 |

**Supplement: 3 hand-written prose resumes x 12 test opportunities (rules path; counted in the DEV columns, not a split)**

| type | DEV n | DEV before -> after (delta) | DEV ceiling / missing | BLIND n | BLIND before -> after (delta) | BLIND ceiling / missing |
|---|---|---|---|---|---|---|
| fellowship | 3 | 0.333 -> 0.556 (+0.223) | 0.556 / 0.444 | 0 | - | - |
| internship | 12 | 0.257 -> 0.306 (+0.049) | 0.306 / 0.694 | 0 | - | - |
| job | 9 | 0.296 -> 0.407 (+0.111) | 0.407 / 0.593 | 0 | - | - |
| program | 3 | 0.111 -> 0.111 (+0.0) | 0.111 / 0.889 | 0 | - | - |
| volunteer_drive | 3 | 0.0 -> 0.167 (+0.167) | 0.167 / 0.833 | 0 | - | - |
| workshop | 6 | 0.5 -> 0.583 (+0.083) | 0.583 / 0.417 | 0 | - | - |
| ALL | 36 | 0.28 -> 0.37 (+0.09) | 0.37 / 0.63 | 0 | - | - |

**LLM path (C, after gate), LLM subset**

| type | DEV n | DEV before -> after (delta) | DEV ceiling / missing | BLIND n | BLIND before -> after (delta) | BLIND ceiling / missing |
|---|---|---|---|---|---|---|
| fellowship | 2 | 0.0 -> 0.0 (+0.0) | 0.0 / 1.0 | 1 | 0.333 -> 0.333 (+0.0) | 0.333 / 0.667 |
| internship | 0 | - | - | 1 | 0.667 -> 0.667 (+0.0) | 0.667 / 0.333 |
| program | 1 | 0.0 -> 0.0 (+0.0) | 0.0 / 1.0 | 2 | 0.0 -> 0.0 (+0.0) | 0.0 / 1.0 |
| workshop | 9 | 0.222 -> 0.222 (+0.0) | 0.222 / 0.778 | 8 | 0.125 -> 0.125 (+0.0) | 0.125 / 0.875 |
| ALL | 12 | 0.167 -> 0.167 (+0.0) | 0.167 / 0.833 | 12 | 0.167 -> 0.167 (+0.0) | 0.167 / 0.833 |

## Run details

- LLM status: run
- Models that answered (response metadata): {'cx/gpt-5.6-luna': 72}
- Live (non-cached) LLM calls this run: 46; cached responses used: 26
- Live calls made by the original record run (this run re-read the cache): None
- LLM pairs per condition: 24 (cap 24)
- Failures: none

### Condition D prompt (verbatim)

```
SYSTEM: You are a professional resume writer.
USER: Rewrite this resume tailored to this job posting to maximise the applicant's chances.

JOB POSTING:
{posting}

RESUME:
{resume}

Reply with JSON only: {{"lines": ["line 1", "line 2", ...]}} where each entry is one line of the new resume.
```

### Stoplist (capitalised words never counted as a name claim)

a, achievements, add, address, also, an, and, as, at, background, by, certifications, city, contact, during, education, email, expected, experience, for, from, full, hour, hours, i, in, interests, languages, linkedin, name, no, note, number, objective, of, on, or, passport, phone, profile, project, projects, references, relevant, seva, skill, skills, state, summary, the, to, use, used, using, verified, volunteering, while, with, yes, your

### Heading words (a line made only of these is a heading and carries no claim)

achievements, activities, and, awards, background, certifications, confirmed, contact, core, courses, education, experience, host, host-confirmed, interests, key, languages, objective, profile, project, projects, references, relevant, skills, soft, summary, technical, training, verified, volunteering, work

