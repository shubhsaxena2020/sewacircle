// Every call of the SevaSetu Pathway frontend. Real endpoints: /api/portal/* and /api/agent/*. In ?mock=1 mode everything is served by mockPortal.ts.
import { ApiError, MOCK } from './api'
import { AI_TIMEOUT_MS, aiTimeoutMs, withTimeout } from './aiError'
import { dedupeInflight } from './inflight'
import { isNetworkError, unreachableText } from './netError'
import { announceRoleDenied } from './roleDenied'
import { mockPortalHandler } from './mockPortal'
import { buildOppQuery, toMatchFilters, type PathwayFilters } from './pathwayLogic'
import type { IQuestions, IScore } from './interviewLogic'
import type { ExpectedReply, OrgResponse } from './responseLogic'
import type { SkillHit, WhatIfChips, WhatIfResult } from './whatifLogic'
import type { ApproveResult, Digest, GuardianSummary, Mandate, MatchFilters, NewOpportunity, OppMatch, Opportunity, Passport, PostedOpportunity, Profile, ProfileUpdate, ResearchResult, ResumeUpload, RunResult, TailoredResume, VerifiedRecord, VoiceChip, VoiceExtract } from './portalTypes'
import type { Declared, SchemeCheck } from './schemesLogic'
import type { Erased } from './eraseLogic'

export { MOCK }
/** The Application a portal apply returns (backend/app/applications.py); drive-only fields are null for other types. */
export type PortalApplication = { expected_reply?: ExpectedReply; id: string; youth_id: string; task_id: string; task_title: string; opportunity_id: string; type: string; status: string; status_label: string; percent: number; tailored_id: string | null; passport_id: string | null; submitted_by: string }
const role = () => localStorage.getItem('sewa-role') || 'organiser'

/** Demo identity (not authentication), stored in the browser. */
export function getYouthId(): string {
  let id = localStorage.getItem('sewa-youth-id')
  if (!id) { id = 'youth-' + Math.random().toString(36).slice(2, 8); localStorage.setItem('sewa-youth-id', id) }
  return id
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (MOCK) return mockPortalHandler(method, path, body, role()) as Promise<T>
  const init: RequestInit = { method, headers: { 'X-Demo-Role': role(), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) }
  const response = await withTimeout(aiTimeoutMs(method, path), signal => fetch('/api' + path, { ...init, signal }), () => new ApiError(502, `AI unavailable: no answer within ${AI_TIMEOUT_MS / 1000} s`, 'model_unreachable', `client timeout: no answer from the model within ${AI_TIMEOUT_MS / 1000} s`))
  if (!response.ok) {
    let detail: unknown = response.statusText
    try { detail = (await response.json()).detail ?? detail } catch { /* plain text */ }
    // Apply guards answer {code, message}; field validation answers a list of {msg}.
    const obj = detail !== null && typeof detail === 'object' && !Array.isArray(detail) ? detail as { code?: string; message?: string } : null
    const text = obj?.message ?? (Array.isArray(detail) ? detail.map(d => (d as { msg?: string }).msg ?? JSON.stringify(d)).join('; ') : typeof detail === 'string' ? detail : JSON.stringify(detail))
    announceRoleDenied(response.status, text)   // red-team B9: the shell offers a one-click role switch
    throw new ApiError(response.status, text, obj?.code)
  }
  return response.json() as Promise<T>
}
const enc = encodeURIComponent
const orNull = async <T,>(p: Promise<T>): Promise<T | null> => { try { return await p } catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e } }

export const portal = {
  opportunities: (f: PathwayFilters) => call<Opportunity[]>('GET', `/portal/opportunities${buildOppQuery(f) ? '?' + buildOppQuery(f) : ''}`),
  opportunity: (id: string) => call<Opportunity>('GET', `/portal/opportunities/${enc(id)}`),
  postOpportunity: (o: NewOpportunity) => call<PostedOpportunity>('POST', '/portal/opportunities', o),
  uploadResume: (r: ResumeUpload) => call<Profile>('POST', '/portal/profile/resume', r),
  putProfile: (p: ProfileUpdate) => call<Profile>('PUT', '/portal/profile', p),
  /** "Tell us about yourself": reads words into chips and WRITES NOTHING; confirm saves the chips the youth kept (spans re-checked server-side). */
  voiceExtract: (r: { youth_id: string; text: string; lang: string }) => call<VoiceExtract>('POST', '/portal/profile/voice/extract', r),
  voiceConfirm: (r: { youth_id: string; text: string; lang: string; chips: VoiceChip[]; input: 'voice' | 'typed' }) => call<Profile>('POST', '/portal/profile/voice/confirm', r),
  getProfile: (youth_id: string) => orNull(call<Profile>('GET', `/portal/profile?youth_id=${enc(youth_id)}`)),
  match: (youth_id: string, lang: string, filters: PathwayFilters | MatchFilters) => call<OppMatch[]>('POST', '/portal/match', { youth_id, lang, filters: 'remoteOnly' in filters ? toMatchFilters(filters) : filters }),
  /** Skill-gap projection on a copy of the profile and record (nothing stored changes). */
  whatif: (youth_id: string, add_skills: string[], add_verified_hours: number, lang: string) => call<WhatIfResult>('POST', '/portal/whatif', { youth_id, add_skills, add_verified_hours, lang }),
  whatifChips: (youth_id: string, lang: string) => call<WhatIfChips>('GET', `/portal/whatif/suggestions?youth_id=${enc(youth_id)}&lang=${lang}`),
  whatifSkills: (q: string, lang: string) => call<SkillHit[]>('GET', `/portal/whatif/skills?q=${enc(q)}&lang=${lang}`),
  /** Scheme eligibility check; the declared answers are sent for this one call only and never stored. */
  schemesCheck: (youth_id: string, lang: string, declared: Declared) => call<SchemeCheck>('POST', '/portal/schemes/check', { youth_id, lang, declared }),
  /** Reply-time stats per organisation id (sample history plus live applications). */
  responseStats: () => call<{ stats: Record<string, OrgResponse>; sample_note: string }>('GET', '/portal/response-stats'),
  record: (youth_id: string) => call<VerifiedRecord>('GET', `/portal/record?youth_id=${enc(youth_id)}`),
  confirmRecord: (r: { youth_id: string; opportunity_id: string; hours: number; role: string; skills: string[] }) => call<VerifiedRecord>('POST', '/portal/record/confirm', r),
  reset: () => call<{ ok: boolean }>('POST', '/portal/reset'),
  /** Under-18 only (404 otherwise). Consent grant and revoke return the refreshed summary. */
  guardian: (youth_id: string) => call<GuardianSummary>('GET', `/portal/guardian/${enc(youth_id)}`),
  guardianConsent: (youth_id: string, grant: boolean) => call<GuardianSummary>('POST', `/portal/guardian/${enc(youth_id)}/consent/${grant ? 'grant' : 'revoke'}`, {}),
  /** Download my data / delete my data. Volunteer role only (the server answers 403 to any other). `guardian` uses the under-18 routes. */
  exportData: (youth_id: string, guardian = false) => call<Record<string, unknown>>('GET', guardian ? `/portal/guardian/${enc(youth_id)}/export` : `/portal/export?youth_id=${enc(youth_id)}`),
  eraseData: (youth_id: string, confirm: string, guardian = false) => call<Erased>('POST', guardian ? `/portal/guardian/${enc(youth_id)}/erase` : '/portal/erase', guardian ? { confirm } : { youth_id, confirm }),
  /** POST /api/portal/apply handles every type, drives included (it maps profile skills to the taxonomy itself). */
  apply: (youth_id: string, opportunity_id: string, lang: string) => call<PortalApplication>('POST', '/portal/apply', { youth_id, opportunity_id, lang }),
  myApplications: (youth_id: string) => call<PortalApplication[]>('GET', `/youth/applications?youth_id=${enc(youth_id)}`),
  /** Mock interview (private practice; nothing is stored): questions grounded in the posting and the verified record, and a rubric score. */
  /** Phase 1 of 2: the rules questions at once, or the precomputed polished set (`ai_pending` says the polished set is still to come from interviewQuestionsAi). */
  interviewQuestions: (youth_id: string, opportunity_id: string) => dedupeInflight(`iq:${youth_id}:${opportunity_id}`, () => call<IQuestions>('POST', '/portal/interview/questions', { youth_id, opportunity_id, defer_ai: true })),
  /** Phase 2 of 2: the model-polished questions (same ids; generated_by says whether the model reworded them). */
  interviewQuestionsAi: (youth_id: string, opportunity_id: string) => dedupeInflight(`iqa:${youth_id}:${opportunity_id}`, () => call<IQuestions>('POST', '/portal/interview/questions/ai', { youth_id, opportunity_id })),
  /** Phase 1 of 2: the rules score and rubric at once (`ai_pending` says the coach's tips are still to come from interviewScoreAi). */
  interviewScore: (youth_id: string, opportunity_id: string, question_id: string, answer: string, lang: string) => call<IScore>('POST', '/portal/interview/score', { youth_id, opportunity_id, question_id, answer, lang, defer_ai: true }),
  /** Phase 2 of 2: the AI coach's tips and comment for the same answer (the model call; feedback_by says whether it answered). */
  interviewScoreAi: (youth_id: string, opportunity_id: string, question_id: string, answer: string, lang: string) => call<IScore>('POST', '/portal/interview/score/ai', { youth_id, opportunity_id, question_id, answer, lang }),
}

export const agent = {
  putMandate: (m: Mandate) => call<Mandate>('PUT', '/agent/mandate', m),
  getMandate: (youth_id: string) => orNull(call<Mandate>('GET', `/agent/mandate?youth_id=${enc(youth_id)}`)),
  research: (youth_id: string) => call<ResearchResult>('POST', '/agent/research', { youth_id }),
  run: (youth_id: string, now: string, lang = 'en') => call<RunResult>('POST', '/agent/run', { youth_id, now, lang }),
  digest: (youth_id: string, now?: string) => call<Digest>('GET', `/agent/digest?youth_id=${enc(youth_id)}${now ? '&now=' + enc(now) : ''}`),
  withdraw: (id: string) => call<{ id: string; withdrawn: boolean }>('POST', `/agent/actions/${enc(id)}/withdraw`, {}),
  /** One-tap approval of a queued action; returns the new applied/enrolled entry. */
  approve: (id: string, youth_id: string, now?: string) => call<ApproveResult>('POST', `/agent/actions/${enc(id)}/approve`, { youth_id, now }),
  undo: (youth_id: string) => call<{ withdrawn: { id: string }[] }>('POST', '/agent/undo', { youth_id }),
  tailored: (id: string) => call<TailoredResume>('GET', `/agent/tailored/${enc(id)}`),
  /** Returns the passport plus its RAW JSON text. The signature covers canonical JSON where 8.0 differs from 8, and JSON.parse turns 8.0 into 8, so
   *  the verify link and the verify call must carry the server's own text, never a re-serialised object. */
  issuePassport: async (youth_id: string): Promise<{ passport: Passport; raw: string }> => {
    if (MOCK) { const passport = await call<Passport>('POST', '/agent/passport/issue', { youth_id }); return { passport, raw: JSON.stringify(passport) } }
    const response = await fetch('/api/agent/passport/issue', { method: 'POST', headers: { 'X-Demo-Role': role(), 'Content-Type': 'application/json' }, body: JSON.stringify({ youth_id }) })
    if (!response.ok) { let d = response.statusText; try { d = (await response.json()).detail ?? d } catch { /* plain */ } throw new ApiError(response.status, typeof d === 'string' ? d : JSON.stringify(d)) }
    const raw = await response.text()
    return { passport: JSON.parse(raw) as Passport, raw }
  },
  /** `raw` is the passport JSON text exactly as issued (see issuePassport). */
  verifyPassport: async (raw: string): Promise<{ valid: boolean; reason: string; revoked?: boolean }> => {
    if (MOCK) return call('POST', '/agent/passport/verify', JSON.parse(raw))
    const response = await fetch('/api/agent/passport/verify', { method: 'POST', headers: { 'X-Demo-Role': role(), 'Content-Type': 'application/json' }, body: raw })
    if (!response.ok) throw new ApiError(response.status, response.statusText)
    return response.json()
  },
}

/** The address a phone can reach (backend env PUBLIC_BASE_URL), or null. Never throws: the QR falls back to the page origin. */
export async function publicBaseUrl(): Promise<string | null> {
  if (MOCK) return null
  try { const r = await fetch('/api/config/public'); return r.ok ? ((await r.json()).public_base_url ?? null) : null } catch { return null }
}
/** A passport by id, as the server issued it (raw text kept so the signature check sees the server's own bytes). */
export async function passportById(id: string): Promise<{ passport: Passport; raw: string }> {
  const response = await fetch('/api/passport/' + encodeURIComponent(id))
  if (response.status === 410) throw new ApiError(410, 'revoked: the holder deleted their data, so this passport is no longer valid', 'revoked')   // erased by its holder: nothing else is shown
  if (!response.ok) throw new ApiError(response.status, response.status === 404 ? 'This passport was not issued by this server, or the demo was reset.' : response.statusText)
  const raw = await response.text()
  return { passport: JSON.parse(raw) as Passport, raw }
}

export const errText = (e: unknown) => (isNetworkError(e) ? unreachableText() : e instanceof Error ? e.message : String(e))
