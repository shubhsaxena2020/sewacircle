# SevaSetu and the DPDP Act, 2023: how the guardian design maps to section 9

**Not legal advice.** SevaSetu is a hackathon prototype with synthetic data, built by students. This file maps our guardian and consent design onto the text of the law so a judge can see what we designed toward and what we have not done. Every row says "maps to" or "designed toward". Nothing here claims compliance, and the honest summary is that **the consent we collect is not verifiable consent** (row 2).

Text accessed on **2026-12-05** from the sources in "Sources" at the bottom. Quotes are copied from those documents' extracted text. Where the extraction could not be trusted (the Rules PDF is bilingual and its Hindi half extracts as garbage), only the English half is quoted.

## 1. What the law says (quoted)

**Section 2(f), the Act.** "(f) "child" means an individual who has not completed the age of eighteen years;"

**Section 9, the Act** (Gazette p. 8):

> 9. (1) The Data Fiduciary shall, before processing any personal data of a child or a person with disability who has a lawful guardian obtain verifiable consent of the parent of such child or the lawful guardian, as the case may be, in such manner as may be prescribed.
>
> Explanation.--For the purpose of this sub-section, the expression "consent of the parent" includes the consent of lawful guardian, wherever applicable.
>
> (2) A Data Fiduciary shall not undertake such processing of personal data that is likely to cause any detrimental effect on the well-being of a child.
>
> (3) A Data Fiduciary shall not undertake tracking or behavioural monitoring of children or targeted advertising directed at children.
>
> (4) The provisions of sub-sections (1) and (3) shall not be applicable to processing of personal data of a child by such classes of Data Fiduciaries or for such purposes, and subject to such conditions, as may be prescribed.
>
> (5) The Central Government may, if satisfied that a Data Fiduciary has ensured that its processing of personal data of children is done in a manner that is verifiably safe, notify for such processing by such Data Fiduciary the age above which that Data Fiduciary shall be exempt from the applicability of all or any of the obligations under sub-sections (1) and (3) in respect of processing by that Data Fiduciary as the notification may specify.

**Rule 10(1), the DPDP Rules, 2025** (notified 13 November 2025, G.S.R. 846(E), Gazette p. 27):

> 10. Verifiable consent for processing of personal data of child.--(1) A Data Fiduciary shall adopt appropriate technical and organisational measures to ensure that verifiable consent of the parent is obtained before the processing of any personal data of a child and shall observe due diligence, for checking that the individual identifying herself as the parent is an adult who is identifiable if required in connection with compliance with any law for the time being in force in India, by reference to--
>
> (a) reliable details of identity and age of the individual available with the Data Fiduciary; or
>
> (b) details of identity and age, voluntarily provided --
>
> (i) by the individual; or
>
> (ii) through a virtual token mapped to such details, which is issued by an authorised entity.

Rule 10(2) defines "adult" as "an individual who has completed the age of eighteen years" and "authorised entity" as an entity entrusted by law or by the Central or State Government with issuing identity and age details or a virtual token, including details "made available and verified by a Digital Locker Service Provider". The illustration to the rule works through a parent who is, and is not, already a registered user of the platform; in both cases the platform must check that the parent is "an identifiable adult" against reliable details or a token.

**Rule 12 and the Fourth Schedule.** Rule 12 says sections 9(1) and 9(3) "shall not be applicable" to the classes of Data Fiduciaries in Part A and the purposes in Part B of the Fourth Schedule, subject to the conditions there. Part A lists clinical and mental-health establishments, healthcare and allied healthcare professionals, educational institutions (tracking and behavioural monitoring for educational activities or safety), creche and child day-care operators, and transport operators engaged by such institutions. Part B lists: acts under law in the child's interest; subsidies, benefits or services under section 7(b); creating an email-only user account; real-time location for safety; keeping harmful information or advertising away from the child; and confirming that the person is not a child. **SevaSetu does not fit any of these on our reading, and we do not rely on any exemption.** Whether a partner such as an NSS unit inside an educational institution would come under Part A item 3 is a legal question we have not asked.

**When it applies.** Rule 1 of the Rules, quoted: "(2) Rules 1, 2 and 17 to 21 shall come into force on the date of their publication in the Official Gazette. (3) Rule 4 shall come into force one year after the date of publication of this Gazette. (4) Rules 3, 5 to 16, 22 and 23 shall come into force eighteen months after the date of publication of this Gazette." The Gazette is dated 13 November 2025, so Rule 10 (verifiable parental consent) is not in force until about May 2027, after the 9 December 2026 pitch. The Act itself, in section 1(2), says "It shall come into force on such date as the Central Government may, by notification". **We did not fetch the Act's commencement notification, so we do not state when section 9 itself takes effect.** We map to the text as a design target, not as a law already binding on a demo.

## 2. Our design in one paragraph

An under-18 profile is the only kind with a guardian view (`backend/app/portal/guardian.py:147`, `NotApplicable` otherwise). Consent is one field, `Profile.guardian_consent` (`backend/app/portal/models.py:129`), set by a checkbox on the profile page or by Give/Withdraw buttons on the guardian page. The agent never auto-submits for an under-18: with consent it queues a one-tap suggestion, without consent it skips with the reason "guardian consent needed" (`backend/app/portal/agent.py:229-232`). `approve()` reads the field again at the moment of the tap, so a revoke takes effect on the next tap (`backend/app/portal/agent.py:546-547`; guardian.py docstring lines 7-9). Hazardous opportunities and under-14 jobs never reach a minor or the guardian page (`agent.py:219-225`, `guardian.py:162`). The guardian page is built only from stored fields with no model call, and never copies in phone numbers, emails or links (`guardian.py:1-4,26-34`). There are no ads and no analytics code in the app.

## 3. Requirement, what SevaSetu does, gap

"Gap" is stated as plainly as possible. Line numbers are from commit 261f7d0 (branch `docs/judge-qa`).

| # | Requirement (source) | What SevaSetu does (file:line) | Gap or not done |
|---|---|---|---|
| 1 | A "child" is under 18 (Act s.2(f)) | The guardian path switches on `profile.age < 18` (`guardian.py:147`; `agent.py:229`; `agent.py:546`). Matching refuses under 16 (`backend/app/youth.py:18,117`). | Age is a number the person types; nothing verifies it. The API accepts 10 to 60 (`backend/app/portal/api.py:112`; `models.py:117`), so profiles of 10 to 15 year olds can be stored although they never get a match. |
| 2 | Verifiable consent of the parent, with due diligence that the person is an identifiable adult (s.9(1); Rule 10(1)) | A boolean `guardian_consent`, set by a checkbox the young person ticks ("My guardian has agreed that I may use this pathway", `frontend/src/Profile.tsx:127`) or by buttons on the guardian page (`guardian.py:218-230`; routes `portal/api.py:406-420`). | **Not verifiable.** No identity or age check of the guardian, no DigiLocker or virtual token (Rule 10(1)(b)(ii)), no relationship check, no link between the guardian and the child. `youth_id` is a random id in the browser, "anyone who sends it can open or change this consent" (`guardian.py:6`; `profiles.py:3-4`). The young person can grant their own consent. |
| 3 | Consent "before processing any personal data of a child" (s.9(1); Rule 10(1)) | Consent gates the agent's submissions and queued actions (`agent.py:229-232,546-547`) and the voice model call (`backend/app/portal/voice.py:11,446`: under 18 without consent, rules only). | **Processing starts before consent.** A resume upload or profile save stores age, district, education, skills and resume lines with no consent check (`portal/api.py:124-148,165-187`). The interview step, and the background interview warm-up after a resume upload, have no age or consent check (`portal/api.py:262-275`; `portal/interview.py`). Consent gates what the agent may send, not what we keep or compute. |
| 4 | "Lawful guardian" counts as parent; a separate check for a person with disability who has a lawful guardian (s.9(1) Explanation; Rule 11) | The guardian view is one role named "guardian". | No guardian type, no court or authority check, no disability path. Not designed. |
| 5 | No processing "likely to cause any detrimental effect on the well-being of a child" (s.9(2)) | Hazardous roles hidden, jobs hidden under 14, under-18 never auto-submits, scam shield holds fee-style postings and a flagged posting's money claims are not repeated as reassurance (`agent.py:219-232`; `guardian.py:76-88`; `backend/app/portal/scamshield.py`). The guardian page says in plain words what each opportunity involves, including whether it is in person (`guardian.py:121-133`). | No harm assessment, no safeguarding policy for in-person meetings with adults, no reporting channel for a child. The shield's real-world recall is unmeasured (`backend/eval/scam/BLIND3_RESULT.md`, `BLIND4_RESULT.md`). Sending a child's profile to an organiser (applications) has not been reviewed for detriment. |
| 6 | No "tracking or behavioural monitoring of children or targeted advertising directed at children" (s.9(3)) | No ad or analytics code found in `frontend/src` or `backend/app`. The only identifier is a random `youth_id` in `localStorage` (`frontend/src/portalApi.ts:19-20`). Research uses only roles, skills and district, never the person (`backend/app/portal/research.py:1-3`). | The agent keeps a per-person history of suggestions and actions, and the guardian page shows it (`guardian.py:143-185`). We have not decided, with a lawyer, whether that is "behavioural monitoring". The history is shown to the child and guardian, not used to profile for others, but that is our reading, not a legal opinion. |
| 7 | Exemptions in s.9(4) and (5) and Rule 12 | Not relied on. | Not applicable on our reading; no application made. |
| 8 | Notice before consent: itemised data and purpose, in clear and plain language (Act s.5(1); Rule 3(b)) | Consent text is plain and bilingual: what the agent may do, "Consent can be taken back at any time" (`backend/app/i18n.py:338-350`). The guardian page lists what the agent suggested (`guardian.py:143-185`). | **No itemised notice.** The checkbox says only that the guardian agreed. There is no list of data held, no stated purpose, no retention period, no grievance contact. The Hindi has not been reviewed by a native reader. |
| 9 | Consent must be free, specific, informed, unconditional and unambiguous with a clear affirmative action (s.6(1)) | A deliberate button press or checkbox, not pre-ticked (`Profile.tsx:60,127`; `Guardian.tsx`). | "Informed" and "specific" depend on row 8, which is not done. The affirmative action may be by the child, not the guardian (row 2). |
| 10 | Right to withdraw consent at any time, "with the ease of doing so being comparable to the ease with which such consent was given" (s.6(4)) | One tap on the guardian page; effect on the next `approve()` (`guardian.py:218-230`; `agent.py:546`; text at `i18n.py:346-349`). Idempotent, with a UTC timestamped log (`guardian.py:218-230`). | The log is in memory only (`guardian.py:38`), so there is no durable consent record or audit trail after a restart. A re-upload with an explicit value can flip consent too (`portal/api.py:137-146`). Withdrawal "does not recall" applications already sent (`i18n.py:346-349`) and does not erase anything (`guardian.py:7-8`). |
| 11 | Erase on withdrawal or when the purpose is no longer served (s.8(7); Rule 8 and Third Schedule for the classes listed there) | Profiles, applications and agent history are in process memory and are lost on restart or reset (`profiles.py:1-4`; `docs/v8/ARCHITECTURE.md`, "Data and state"). | **No erase function and no retention rule.** The evidence ledger is append-only and the demo reset archives, never deletes (`backend/app/main.py:635-660`). Model answers stay on disk in `backend/data/llm_cache` (git-ignored). We did not check whether the Third Schedule covers our class; we have set no retention period. |
| 12 | Data principal rights: access, correction, erasure, grievance, nominee (s.11 to 14; Rule 14) | `GET /api/portal/profile` returns a person's profile and `PUT` edits it (`portal/api.py:165,229`); the guardian view shows consent state and suggestions; the host-verified record is readable. | Access and correction work only by `youth_id`, which is not authentication. No erasure, no export, no grievance mechanism, no 90-day response process (Rule 14(3)), no nominee. No published contact (Rule 9). |
| 13 | Reasonable security safeguards: encryption or masking, access control, logs, backups (s.8(5); Rule 6) | Regex masking of phones, emails, Aadhaar, PAN, UPI and account numbers before model calls, "defence-in-depth, NOT a guarantee" (`backend/app/llm/redact.py:1-19`). Names masked on the organiser brief and host-notes path (`backend/app/llm/extract.py:41,128`; `names.py:6-9`). Operator token for a public demo (`backend/app/demo_mode.py`). | **No authentication.** Roles are simulated: "THIS IS A DEMO ROLE SWITCH, NOT AUTHENTICATION" (`backend/app/capabilities.py:3-13`). Names are not masked on the youth-side model calls and Devanagari names are never masked. No encryption at rest, no access log review, no backup design, no penetration test. The passport is signed with a demo HMAC key (`backend/app/portal/passport.py:1-8,20`). |
| 14 | Breach intimation to the Board and each affected person (s.8(6); Rule 7) | None. | No breach process, no contact point, no logging designed for detection (Rule 6(1)(c)). |
| 15 | Consent Manager (s.2(g); Rule 4) | None. | Not integrated or designed. Rule 4 is the one scheduled one year after publication. |
| 16 | Storage location and cross-border transfer (s.16; Rule 15) | Prototype runs on a laptop or demo host. Model calls go through a gateway to `cc/claude-sonnet-5-5`, or optionally to OpenAI (`docs/v8/ARCHITECTURE.md`, LLM provider chain). | The location of the model provider and of any hosting is not documented here, and age, district and skills can still leave the process after masking. No transfer assessment. |
| 17 | Data minimisation: only "personal data as is necessary for such specified purpose" (s.6(1)) | The Passport carries a pseudonymous label and verified entries, never a name (`passport.py:1-8`). Research takes no name, phone, email or resume text (`research.py:1-3`). The guardian page copies in no contact details (`guardian.py:1-4`). Ledger cards carry volunteer ids (`backend/app/schemas.py:428-443`). | Resume lines and extracted facts are stored in full on the profile. No review of whether each field is necessary. |

## 4. What we would build before a pilot with under-18s

In the order we would do it, none of it built:
1. A guardian account with real identity and age verification against reliable details or a token (the Rule 10(1) routes), linked to the child, so the child cannot consent for themselves.
2. Consent before any processing: no profile storage, no model call and no interview warm-up for an under-18 until the verified guardian has consented.
3. A written itemised notice in plain English and Hindi, native-reviewed: what data, what purpose, how long, who to contact.
4. Erase and export routes, a retention rule, and a decision on how an append-only ledger can coexist with erasure (for example, keep ids, delete the person-to-id link).
5. Real authentication for every role, a durable consent log, a breach-handling procedure, and a documented hosting and model-provider location.
6. Legal advice on whether the agent history is "behavioural monitoring", on which Fourth Schedule entries (if any) apply to an NSS-style partner, and on the date section 9 takes effect.

## 5. Sources

All accessed 2026-12-05. "Official" means a Government of India domain serving the Gazette text.

| Source | URL | Official? | What we used |
|---|---|---|---|
| The Digital Personal Data Protection Act, 2023 (No. 22 of 2023), Gazette of India Extraordinary, Part II Sec. 1, 11 Aug 2023 | https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf | Yes (MeitY) | Sections 1(2), 2(f), 2(g), 5(1), 6(1), 6(4), 8(5)-(7), 9, 11 to 14. Fetched with curl, text extracted with pdftotext. WebFetch got HTTP 403 for this URL. |
| Same Act, Gazette copy | https://egazette.gov.in/WriteReadData/2023/248045.pdf | Yes (e-Gazette) | Byte-identical to the MeitY file (same MD5), used as a cross-check. |
| The Digital Personal Data Protection Rules, 2025, Gazette of India Extraordinary, Part II Sec. 3(i), G.S.R. 846(E), 13 Nov 2025 | https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf | Yes (MeitY) | Rules 1, 3, 6, 7, 8, 10, 11, 12, 14, 15 and the Fourth Schedule, English text. The URL came from a MeitY/PIB reference found by web search; the Gazette header and G.S.R. number were read from the file itself. |
| PIB note "DPDP Rules, 2025 Notified" | https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf | Yes (PIB), not used for quotes | Opened but its text did not extract; nothing here depends on it. |

Not fetched: the Act's commencement notification, the Third Schedule (Rule 8) class list, any Board guidance. Secondary summaries from law firms and news sites appeared in searches and were deliberately not used for any quotation.
