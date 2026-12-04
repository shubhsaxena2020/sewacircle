// Every call of the SevaSetu Pathway frontend. Real endpoints: /api/portal/* and /api/agent/*. In ?mock=1 mode everything is served by mockPortal.ts.
import { ApiError, MOCK } from './api'
import { mockPortalHandler } from './mockPortal'
import { buildOppQuery, toMatchFilters, type PathwayFilters } from './pathwayLogic'
import type { AgentAction, Digest, Mandate, MatchFilters, NewOpportunity, OppMatch, Opportunity, Passport, Profile, ProfileUpdate, ResearchResult, ResumeUpload, TailoredResume, VerifiedRecord } from './portalTypes'

export { MOCK }
const role = () => localStorage.getItem('sewa-role') || 'organiser'

/** Demo identity (not authentication), stored in the browser. */
export function getYouthId(): string {
  let id = localStorage.getItem('sewa-youth-id')
  if (!id) { id = 'youth-' + Math.random().toString(36).slice(2, 8); localStorage.setItem('sewa-youth-id', id) }
  return id
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  if (MOCK) return mockPortalHandler(method, path, body, role()) as Promise<T>
  const response = await fetch('/api' + path, { method, headers: { 'X-Demo-Role': role(), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) })
  if (!response.ok) {
    let detail: unknown = response.statusText
    try { detail = (await response.json()).detail ?? detail } catch { /* plain text */ }
    throw new ApiError(response.status, typeof detail === 'string' ? detail : JSON.stringify(detail))
  }
  return response.json() as Promise<T>
}
const enc = encodeURIComponent
const orNull = async <T,>(p: Promise<T>): Promise<T | null> => { try { return await p } catch (e) { if (e instanceof ApiError && e.status === 404) return null; throw e } }

export const portal = {
  opportunities: (f: PathwayFilters) => call<Opportunity[]>('GET', `/portal/opportunities${buildOppQuery(f) ? '?' + buildOppQuery(f) : ''}`),
  opportunity: (id: string) => call<Opportunity>('GET', `/portal/opportunities/${enc(id)}`),
  postOpportunity: (o: NewOpportunity) => call<Opportunity>('POST', '/portal/opportunities', o),
  uploadResume: (r: ResumeUpload) => call<Profile>('POST', '/portal/profile/resume', r),
  putProfile: (p: ProfileUpdate) => call<Profile>('PUT', '/portal/profile', p),
  getProfile: (youth_id: string) => orNull(call<Profile>('GET', `/portal/profile?youth_id=${enc(youth_id)}`)),
  match: (youth_id: string, lang: string, filters: PathwayFilters | MatchFilters) => call<OppMatch[]>('POST', '/portal/match', { youth_id, lang, filters: 'remoteOnly' in filters ? toMatchFilters(filters) : filters }),
  record: (youth_id: string) => call<VerifiedRecord>('GET', `/portal/record?youth_id=${enc(youth_id)}`),
  confirmRecord: (r: { youth_id: string; opportunity_id: string; hours: number; role: string; skills: string[] }) => call<VerifiedRecord>('POST', '/portal/record/confirm', r),
  reset: () => call<{ ok: boolean }>('POST', '/portal/reset'),
  /** PLACEHOLDER (not in the agreed endpoint list): POST /api/portal/apply {youth_id, opportunity_id} for non-drive types. */
  apply: (youth_id: string, opportunity_id: string) => call<Record<string, unknown>>('POST', '/portal/apply', { youth_id, opportunity_id }),
  /** The existing drive apply loop (feat/nb-apply): POST /api/youth/apply {youth_id, profile, task_id, lang}. */
  applyDrive: (p: Profile, task_id: string, lang: string) => call<Record<string, unknown>>('POST', '/youth/apply', {
    youth_id: p.youth_id, task_id, lang,
    profile: { age: p.age, lat: p.lat ?? 0, lon: p.lon ?? 0, district: p.district, skills: p.skills, interests: p.interests, available_slots: p.slots },
  }),
}

export const agent = {
  putMandate: (m: Mandate) => call<Mandate>('PUT', '/agent/mandate', m),
  getMandate: (youth_id: string) => orNull(call<Mandate>('GET', `/agent/mandate?youth_id=${enc(youth_id)}`)),
  research: (youth_id: string) => call<ResearchResult>('POST', '/agent/research', { youth_id }),
  run: (youth_id: string, now: string) => call<AgentAction[]>('POST', '/agent/run', { youth_id, now }),
  digest: (youth_id: string) => call<Digest>('GET', `/agent/digest?youth_id=${enc(youth_id)}`),
  withdraw: (id: string) => call<AgentAction>('POST', `/agent/actions/${enc(id)}/withdraw`, {}),
  /** PLACEHOLDER (not in the agreed list): POST /api/agent/actions/{id}/approve, the one-tap approval of a queued action. */
  approve: (id: string) => call<AgentAction>('POST', `/agent/actions/${enc(id)}/approve`, {}),
  undo: (youth_id: string) => call<Record<string, unknown>>('POST', '/agent/undo', { youth_id }),
  tailored: (id: string) => call<TailoredResume>('GET', `/agent/tailored/${enc(id)}`),
  issuePassport: (youth_id: string) => call<Passport>('POST', '/agent/passport/issue', { youth_id }),
  verifyPassport: (passport: Passport) => call<{ valid: boolean; reason: string }>('POST', '/agent/passport/verify', { passport }),
}

export const errText = (e: unknown) => (e instanceof Error ? e.message : String(e))
