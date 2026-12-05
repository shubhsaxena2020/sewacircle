import type { AttendanceRow, ContributionCard, Counterfactual, DropoutResult, EvalReport, ExtractionResult, LedgerEntry, LedgerVerification, RosterBoth, RosterOptions, RosterResult, TaskSpec, Volunteer } from './types'
import { mockHandler } from './mock'
import { announceRoleDenied } from './roleDenied'
import { AI_TIMEOUT_MS, aiTimeoutMs, withTimeout } from './aiError'
import type { TimelineEvent } from './applyLogic'
import type { ApplicantPassport } from './portalTypes'
import type { ExpectedReply, OrgResponse } from './responseLogic'

export type YouthProfile = { age: number; lat: number; lon: number; district: string; skills: string[]; interests: string[]; available_slots: string[] }
export type ProjectMatch = { task_id: string; title: string; district: string; block: string; slot: string; distance_km: number; percent: number; parts: Record<string, number>; best_role: string | null; host_check_needed: boolean; reasons: string[]; improve: string | null }
export type YouthResult = { matches: ProjectMatch[]; excluded: { task_id: string; title: string; reason: string }[]; weights: Record<string, number>; synthetic: boolean }
export type TrustDrive = { verified_by: string | null; held: boolean; hold_reason: string | null }
export type DriveReport = { task_id: string; category: string; note: string; lang: string; ts: string }
export type ScamHeldRow = { opportunity_id: string; title: string; summary: string; type: string; posted_at: string; score: number; signals: { code: string; evidence: string; en: string; hi: string }[]; reason: string; synthetic_sample: boolean; check?: string; ai_source?: 'live' | 'saved' | 'rules'; ai?: { status: string; scam_likelihood?: number; reason?: string; model?: string } | null }
export type TrustReports = { reports: DriveReport[]; held: { task_id: string; title: string; since: string; reason: string; report_count: number }[]; scam_held?: ScamHeldRow[]; releases: { task_id: string; resolution: string; ts: string; by: string; kind?: string }[]; synthetic: boolean }
export type StrengthSuggestion = { kind: 'slot' | 'interest' | 'skill'; value: string; text: string; unlocks: number }
export type StrengthResult = { score: number; parts: Record<string, number>; suggestions: StrengthSuggestion[]; synthetic: boolean }

export type Application = { id: string; youth_id: string; youth_label: string; task_id: string; task_title: string; slot: string; district: string; profile: YouthProfile | null; match: ProjectMatch | null; opportunity_id?: string; type?: string; percent?: number; status_label?: string; submitted_by?: string; tailored_id?: string | null; passport_id?: string | null; status: string; reason: string; timeline: TimelineEvent[]; synthetic: boolean; expected_reply?: ExpectedReply }
/** Why the organiser may not seat this applicant yet (same rules as the solver): guardian consent, minors not allowed, or a host check of a safety skill. */
export type CrewBlock = { code: 'needs_guardian_consent' | 'minors_not_allowed' | 'needs_host_check' | 'beyond_travel_limit'; en: string; hi: string; km?: string }
export type Applicant = { id: string; label: string; age_band: string; district: string; skills: string[]; percent: number; parts: Record<string, number>; reasons: string[]; best_role: string | null; host_check_needed: boolean; status: string; reason: string; timeline: TimelineEvent[]; status_label?: string; crew_block?: CrewBlock | null; crew_blocks?: CrewBlock[]; submitted_by?: string; tailored_id?: string | null; passport?: ApplicantPassport | null }
export type ApplicantsResult = { task_id: string; type?: string; task_title: string; slot: string; weights: Record<string, number>; applicants: Applicant[]; synthetic: boolean; note: string; org_id?: string | null; org_response?: OrgResponse | null }

export const MOCK = ['true', '1'].includes(import.meta.env.VITE_MOCK ?? '') || new URLSearchParams(location.search).has('mock')
let demoRole = localStorage.getItem('sewa-role') || 'organiser'
export function setDemoRole(role: string) { demoRole = role }
export class ApiError extends Error { status: number; code?: string; technical?: string; constructor(status: number, message: string, code?: string, technical?: string) { super(message); this.status = status; this.code = code; this.technical = technical } }
// The last profile sent to /youth/recommend: the Apply button posts the same profile so the match snapshot is the one the youth saw.
let lastProfile: YouthProfile | null = null
export const getLastProfile = () => lastProfile

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (MOCK) return mockHandler(method, path, body) as Promise<T>
  const init: RequestInit = { method, headers: { 'X-Demo-Role': demoRole, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) }
  const response = await withTimeout(aiTimeoutMs(method, path), signal => fetch('/api' + path, { ...init, signal }), () => new ApiError(502, `AI unavailable: no answer within ${AI_TIMEOUT_MS / 1000} s`, 'model_unreachable', `client timeout: no answer from the model within ${AI_TIMEOUT_MS / 1000} s`))
  if (!response.ok) {
    let detail: unknown = response.statusText; let top: { code?: string; technical?: string } = {}
    try { const body = await response.json(); detail = body.detail ?? detail; top = body ?? {} } catch { /* API may return plain text */ }
    // The over-commit guard answers 409 with {code, message}; show the message, keep the code.
    const obj = detail !== null && typeof detail === 'object' && !Array.isArray(detail) ? detail as { code?: string; message?: string } : null
    // The AI routes answer 502 with a top-level {code, technical} (model_unreachable, replay_cache_miss, llm_unavailable).
    const message = obj?.message ?? String(detail)
    // red-team B9: a role 403 also tells the shell, which offers a one-click switch to a role that may do it
    announceRoleDenied(response.status, message)
    throw new ApiError(response.status, message, obj?.code ?? top.code, top.technical)
  }
  return response.json() as Promise<T>
}

export const defaultOptions: RosterOptions = { fairness: true, resilience: true, mentor_pairing: true, forced_in: [], forced_out: [], opted_in_only: true, time_limit_s: 10, seed: 7 }
export const api = {
  health: () => call<{ ok: boolean; disclaimer: string; model: string; llm_mode: string }>('GET', '/health'),
  meta: () => call<{ disclaimer: string; skills: Record<string, string> }>('GET', '/meta'),
  tasks: () => call<TaskSpec[]>('GET', '/tasks'),
  tasksLang: (lang: string) => call<TaskSpec[]>('GET', `/tasks?lang=${lang}`),
  capabilities: (role = demoRole) => call<{ role: string; actions: string[]; screens?: string[]; demo_only?: boolean; note?: string }>('GET', `/capabilities?role=${role}`),
  geo: () => call<Record<string, unknown>>('GET', '/geo/tree'),
  driveStatus: () => call<Record<string, unknown>>('GET', '/drive/status'),
  share: (task_id: string) => call<{ share_key: string; path: string }>('POST', '/drive/share', { task_id }),
  drive: (key: string) => call<Record<string, unknown>>('GET', `/drive/${key}`),
  volunteers: () => call<Volunteer[]>('GET', '/volunteers'),
  extract: (brief_text: string) => call<ExtractionResult>('POST', '/extract-roles', { brief_text }),
  roster: (task: TaskSpec, options: RosterOptions, lang = 'en') => call<RosterBoth>('POST', '/roster', { task, options, lang }),
  whyNot: (task: TaskSpec, roster: RosterResult, volunteer_id: string, options: RosterOptions) => call<Counterfactual>('POST', '/roster/why-not', { task, roster, volunteer_id, options }),
  dropout: (task: TaskSpec, roster: RosterResult, dropped_volunteer_id: string, options: RosterOptions) => call<DropoutResult>('POST', '/roster/dropout', { task, roster, dropped_volunteer_id, options }),
  /** Phase 1 of 2 of the evidence draft: a rules-only read of the notes (no model, nothing stored), shown while `draft` runs. */
  draftPreview: (task: TaskSpec, host_notes: string, attendance_rows: AttendanceRow[], assignments: unknown[]) => call<ContributionCard[]>('POST', '/evidence/draft/preview', { task, host_notes, attendance_rows, assignments }),
  draft: (task: TaskSpec, host_notes: string, attendance_rows: AttendanceRow[], assignments: unknown[]) => call<ContributionCard[]>('POST', '/evidence/draft', { task, host_notes, attendance_rows, assignments }),
  cards: () => call<ContributionCard[]>('GET', '/evidence/cards'),
  decide: (id: string, action: 'confirm' | 'correct' | 'reject' | 'request_revision', claimed_hours?: number, reason?: string) => call<ContributionCard>('POST', `/evidence/${id}/${action}`, { actor: 'host', ...(claimed_hours === undefined ? {} : { claimed_hours }), ...(reason === undefined ? {} : { reason }) }),
  revision: (id: string, reason: string) => call<ContributionCard>('POST', `/evidence/${id}/request_revision`, { actor: 'host', reason }),
  ledger: () => call<LedgerEntry[]>('GET', '/ledger'),
  verify: () => call<LedgerVerification>('GET', '/ledger/verify'),
  credential: (id: string) => call<Record<string, unknown>>('GET', `/export/credential/${id}`),
  evalReport: () => call<EvalReport>('GET', '/eval'),
  youthRecommend: (profile: YouthProfile, lang = 'en') => { lastProfile = profile; return call<YouthResult>('POST', '/youth/recommend', { profile, lang }) },
  // Apply loop. youth_id is a demo identity, not authentication.
  apply: (youth_id: string, profile: YouthProfile, task_id: string, lang = 'en') => call<Application>('POST', '/youth/apply', { youth_id, profile, task_id, lang }),
  myApplications: (youth_id: string) => call<Application[]>('GET', `/youth/applications?youth_id=${encodeURIComponent(youth_id)}`),
  withdraw: (id: string, youth_id: string) => call<Application>('POST', `/youth/applications/${id}/withdraw`, { youth_id }),
  confirmApplication: (id: string, youth_id: string) => call<Application>('POST', `/youth/applications/${id}/confirm`, { youth_id }),
  applicants: (task_id: string) => call<ApplicantsResult>('GET', `/drive/${task_id}/applicants`),
  /** Any opportunity type (/api/opportunity/{id}/applicants): same rows, plus tailored resume id and the attached Seva Passport. */
  opportunityApplicants: (opportunity_id: string) => call<ApplicantsResult>('GET', `/opportunity/${opportunity_id}/applicants`),
  decideApplicant: (id: string, decision: 'in_crew' | 'standby' | 'not_needed', reason = '', opts: { lang?: string; host_checked?: boolean; travel_confirmed?: boolean } = {}) => call<Application>('POST', `/applications/${id}/decide`, { decision, reason, ...opts }),
  markAttended: (id: string) => call<Application>('POST', `/applications/${id}/attended`, {}),
  hostConfirmApplication: (id: string) => call<Application>('POST', `/applications/${id}/host_confirm`, {}),
  youthStrength: (profile: YouthProfile, lang = 'en') => call<StrengthResult>('POST', '/youth/strength', { profile, lang }),
  trustDrives: () => call<Record<string, TrustDrive>>('GET', '/trust/drives'),
  reportDrive: (task_id: string, category: string, note: string, lang = 'en') => call<{ ok: boolean; held: boolean; message: string }>('POST', `/drive/${task_id}/report`, { category, note, lang }),
  trustReports: () => call<TrustReports>('GET', '/trust/reports'),
  releaseDrive: (task_id: string, resolution: string) => call<{ ok: boolean }>('POST', `/drive/${task_id}/release`, { resolution }),
  reset: () => call<{ ok: boolean }>('POST', '/demo/reset'),
}
