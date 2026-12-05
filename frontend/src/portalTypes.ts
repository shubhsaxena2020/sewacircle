// Mirrors backend/app/portal/models.py exactly (dates are ISO strings on the wire).
export type OppType = 'volunteer_drive' | 'workshop' | 'program' | 'internship' | 'fellowship' | 'job'
export const OPP_TYPES: OppType[] = ['volunteer_drive', 'workshop', 'program', 'internship', 'fellowship', 'job']
export type Education = 'none' | 'class10' | 'class12' | 'ug_student' | 'graduate'
export const EDUCATION_ORDER: Education[] = ['none', 'class10', 'class12', 'ug_student', 'graduate']
export type Mode = 'onsite' | 'remote' | 'hybrid'
export type Pay = { kind: 'stipend' | 'salary' | 'fee' | 'free'; amount_min: number; amount_max: number; period: 'month' | 'total' | 'hour' | 'year' }
export type SourceRef = { name: string; url: string }
export type Org = { id: string; name: string; kind: 'govt' | 'ngo' | 'company' | 'institute' | 'college'; district: string | null; verified_by: string | null; sample: boolean; modelled_on: SourceRef | null }
export type Opportunity = {
  id: string; type: OppType; org_id: string; title: string; summary: string; district: string | null; lat: number | null; lon: number | null; mode: Mode
  skills_required: string[]; skills_nice: string[]; interests: string[]; keywords: string[]; min_age: number; max_age: number | null; education_min: Education
  domicile_up_required: boolean; min_verified_hours: number; pay: Pay | null; duration_weeks: number | null; start_date: string | null; end_date: string | null
  slot: string | null; seats: number | null; seats_taken: number; deadline: string | null; hazardous: boolean; sample: boolean; modelled_on: SourceRef | null; posted_at: string
}
export type FactKind = 'education' | 'experience' | 'project' | 'skill' | 'certificate' | 'language' | 'achievement' | 'verified'
export type Fact = { id: string; kind: FactKind; text: string; skills: string[]; numbers: string[]; orgs: string[]; dates: string[]; source_lines: number[]; verified: boolean; source?: 'voice' | 'typed' | null; quote?: string | null }
// POST /portal/profile/voice/extract and /confirm (backend/app/portal/voice.py). Every chip quotes the exact words it came from.
export type VoiceChipKind = 'skill' | 'experience' | 'location' | 'education' | 'language'
export type VoiceChip = { kind: VoiceChipKind; value: string; canonical?: string | null; span: string; start: number; end: number; duration?: string | null; confidence?: number | null }
export type AiSource = 'live' | 'saved' | 'rules'   // live model call, saved (replayed) model answer, or rules only
export type VoiceExtract = { chips: VoiceChip[]; source: 'llm' | 'rules'; ai_source?: AiSource; model?: string | null; note: string; redactions: number; dropped: number }
export type VerifiedEntry = { opportunity_id: string; title: string; role: string | null; hours: number; skills: string[]; confirmed_by: string; confirmed_at: string }
// GET /record and POST /record/confirm return this (VerifiedRecord plus the verified facts).
export type VerifiedRecord = { youth_id: string; hours: number; entries: VerifiedEntry[]; facts?: Fact[] }
export type Profile = {
  youth_id: string; label: string; age: number; district: string; lat: number | null; lon: number | null; education: Education; domicile_up: boolean
  skills: string[]; interests: string[]; slots: string[]; target_roles: string[]; resume_lines: string[]; facts: Fact[]; guardian_consent: boolean | null
}
export type MatchPart = { key: string; score: number; weight: number }
export type OppMatch = { opportunity_id: string; type: OppType; title: string; org_name: string; percent: number; parts: MatchPart[]; reasons: string[]; improve: string | null; locked: string | null; response_nudge?: number; response_note?: string | null }
export type MatchFilters = { types: string[]; district?: string | null; remote_only: boolean; min_pay: number; query?: string | null }
export type Mandate = {
  youth_id: string; types: OppType[]; keywords: string[]; districts: string[]; remote_ok: boolean; min_pay: number; exclude_org_ids: string[]
  max_per_day: number; per_org_days: number; min_match: number; starts_at: string; expires_at: string; active: boolean; consent_text: string; consented_at: string
}
export type TailoredLine = { text: string; fact_ids: string[]; ok: boolean; problems: string[] }
export type TailoredResume = {
  id: string; youth_id: string; opportunity_id: string; lines: TailoredLine[]; ats_before: number; ats_after: number
  keywords_hit: string[]; keywords_missing: string[]; gate: 'pass' | 'held'; model: string; ai_source?: AiSource
}
export type AgentActionKind = 'applied' | 'enrolled' | 'opted_in' | 'queued_for_approval' | 'skipped' | 'held_by_truth_gate'
export type AgentAction = { id: string; youth_id: string; at: string; opportunity_id: string; kind: AgentActionKind; reason: string; tailored_resume_id: string | null; application_id: string | null; withdrawn: boolean; approved: boolean; approves: string | null }
// One row of GET /agent/digest (the Night Shift log). action_id is the AgentAction id; org is the organisation name.
export type DigestItem = { action_id: string; at: string; kind: AgentActionKind; opportunity_id: string; title: string; type?: string | null; org: string; reason: string; tailored_resume_id: string | null; application_id: string | null; withdrawn: boolean; approved: boolean; approves: string | null }
export type Digest = {
  youth_id: string; items: DigestItem[]; counts: Record<string, number>
  caps?: { max_per_day: number; used_today: number; remaining_today: number; per_org_days: number }
  mandate?: { active: boolean; expires_at: string; days_left: number; expires_soon: boolean; inactive_reason: string | null }
}
export type RunResult = { actions: AgentAction[]; digest: Digest }
export type ApproveResult = { action: AgentAction; approved_action_id: string | null }
export type ResearchResult = { summary: string; skill_gaps: { skill: string; why: string; sources: string[] }[]; roles: string[]; sources: { title: string; url: string }[]; provider: string }
export type PassportEntry = { title: string; role: string | null; hours: number; skills: string[]; confirmed_at: string }
// passport.py: claims carry only the pseudonymous label, the total hours and the verified entries.
export type Passport = { passport_id: string; claims: { label: string; hours: number; entries: PassportEntry[] }; issued_at: string; signature: string }
// The passport as an organiser sees it on an applicant row (server-side verified).
export type ApplicantPassport = { passport_id: string; valid: boolean; reason: string; hours: number; entries: { title: string; role: string | null; hours: number }[] }
/** What POST /api/portal/opportunities returns: the posting plus the scam-shield verdict (held postings are stored but never shown to youth). */
export type PostedOpportunity = Opportunity & { held: boolean; hold_reason: string | null; scam_score: number; scam_signals: { code: string; evidence: string; en: string; hi: string }[] }
export type NewOpportunity = Partial<Omit<Opportunity, 'id' | 'posted_at' | 'org_id'>> & { type: OppType; title: string; org_name: string; org_kind?: Org['kind'] }
export type ProfileUpdate = Partial<Pick<Profile, 'age' | 'district' | 'education' | 'skills' | 'interests' | 'slots' | 'target_roles' | 'guardian_consent'>> & { youth_id: string }
export type ResumeUpload = { youth_id: string; filename: string; content_base64: string; age: number; district: string; education: Education; interests: string[]; slots: string[]; guardian_consent: boolean | null }

// GET /api/portal/guardian/{youth_id} (backend/app/portal/guardian.py). Every text is a {en, hi} pair built only from stored fields.
export type Bi = { en: string; hi: string }
export type GuardianConsentState = 'granted' | 'not_given' | 'revoked'
export type GuardianItem = {
  opportunity_id: string; type: OppType; title: string; run_by: string; status: 'sent' | 'queued' | 'waiting_consent' | 'next_run' | 'withdrawn' | 'closed_deadline' | 'closed_full'; status_text: Bi
  where: Bi; when: Bi; hours: Bi; money: Bi & { code: string }; scam_check: Bi & { flagged: boolean; check: string }
  in_person: 'yes' | 'partly' | 'no'; in_person_text: Bi; what_you_do: Bi
}
export type GuardianSummary = {
  youth_id: string; label: string; age: number
  consent: { state: GuardianConsentState; granted: boolean; at: string | null; text: Bi; how_to_revoke: Bi; how_to_grant: Bi }
  mandate: { en: string[]; hi: string[] }
  opportunities: GuardianItem[]; empty_text: Bi; note: string
}
