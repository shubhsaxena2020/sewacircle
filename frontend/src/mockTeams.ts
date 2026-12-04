// Mock-mode (?mock=1) backend for /teams/*: 11 synthetic applicants plus the current demo identity, formed by teamsLogic.mockForm. Hooked from mockPortal.ts.
import { ApiError } from './api'
import type { Opportunity } from './portalTypes'
import { buildView, DISTRICT_RULE, mockForm, skillLabel, TEAM_SIZES, type Excluded, type PMember, type TeamCard, type TeamsView } from './teamsLogic'

const TYPES = ['volunteer_drive', 'workshop', 'fellowship']
const SK = ['documentation_reporting', 'event_coordination', 'photography_video', 'graphic_design', 'teaching_literacy', 'first_aid']
const DIST = ['Kanpur Dehat', 'Lucknow', 'Kanpur Nagar']
const POOL: PMember[] = Array.from({ length: 11 }, (_, i) => ({ app_id: `app-m${String(i + 1).padStart(3, '0')}`, label: `Youth M${String(i + 1).padStart(2, '0')}`, district: DIST[i % 3], skills: [SK[i % 6], SK[(i * 2 + 1) % 6]].filter((s, j, a) => a.indexOf(s) === j), hours: i < 3 ? 12 + i * 6 : 0 }))
const MINOR: Excluded = { app_id: 'app-m099', label: 'Youth M99', code: 'needs_guardian_consent', reason: { en: 'Under 18 without guardian consent on file: not teamed until consent is recorded.', hi: '18 से कम उम्र और अभिभावक की सहमति दर्ज नहीं: सहमति दर्ज होने तक टीम में नहीं।' } }
type St = { size: number; locks: Record<string, number>; teams: PMember[][]; confirmed: PMember[][] | null }
const KEY = 'sewa-mock-teams'
// Persisted like the rest of the mock state (mockPortal.ts save()), so a reload keeps formed and confirmed teams.
const loadStore = (): Record<string, St> => { try { const raw = sessionStorage.getItem(KEY); if (raw) return JSON.parse(raw) } catch { /* ignore */ } return {} }
let store: Record<string, St> = loadStore()
const saveStore = () => { try { sessionStorage.setItem(KEY, JSON.stringify(store)) } catch { /* ignore */ } }
/** Clears the mock team store, in memory and in storage (demo reset). */
export const resetMockTeams = () => { store = {}; try { sessionStorage.removeItem(KEY) } catch { /* ignore */ } }
const meId = () => localStorage.getItem('sewa-youth-id') ?? 'youth-demo'
const me = (): PMember => ({ app_id: 'app-me', label: 'You (demo)', district: 'Kanpur Dehat', skills: ['documentation_reporting'], hours: 0 })
const labels = (opp: Opportunity) => Object.fromEntries([...opp.skills_required, ...opp.skills_nice].map(s => [s, { en: skillLabel(s, 'en'), hi: skillLabel(s, 'hi') }]))
const targetsOf = (o: Opportunity) => [...(o.skills_required.length ? o.skills_required : o.skills_nice)].sort()
const org = (role: string) => { if (role !== 'organiser') throw new ApiError(403, `the demo role '${role}' may not form_teams (demo role switch, not authentication)`) }

export async function mockTeamsRoute(method: string, path: string, _q: URLSearchParams, b: Record<string, any>, role: string, opps: Opportunity[], held: Set<string>): Promise<unknown> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const parts = path.split('/').filter(Boolean).slice(1)                // ['opportunities'] | ['my'] | [id] | [id,'form'] ...
  if (parts[0] === 'my') {
    const out: TeamCard[] = []
    for (const [id, st] of Object.entries(store)) {
      const tm = st.confirmed?.find(t => t.some(m => m.app_id === 'app-me')); const o = opps.find(x => x.id === id)
      if (!tm || !o) continue
      const v = buildView(o, st.confirmed!, targetsOf(o), st.size, {}, [], true, labels(o)); const mine = v.teams.flatMap(t => t.members).find(m => m.app_id === 'app-me')!
      out.push({ opportunity_id: id, title: o.title, type: o.type, mates: tm.filter(m => m.app_id !== 'app-me').map(m => ({ label: m.label, skills: m.skills, first_timer: m.hours < 8 })), me: { label: 'You (demo)', skills: mine.skills },
        why: { en: mine.explain.en.replace(/^[^:]*: /, ''), hi: mine.explain.hi.replace(/^[^:]*: /, '') }, rule_text: v.rule_text, synthetic: true })
    }
    return { teams: out, synthetic: true, youth_id: meId() }
  }
  org(role)
  if (parts[0] === 'opportunities') return { types: TYPES, synthetic: true, opportunities: opps.filter(o => TYPES.includes(o.type) && !held.has(o.id)).map(o => ({ id: o.id, title: o.title, type: o.type, mode: o.mode, district: o.district, applicants: POOL.length + 1, formed: !!store[o.id], confirmed: !!store[o.id]?.confirmed })) }
  const o = opps.find(x => x.id === parts[0])
  if (!o) throw new ApiError(404, 'unknown opportunity')
  if (held.has(o.id)) throw new ApiError(409, 'This posting is on hold, so no teams are formed for it.', 'on_hold')
  if (!TYPES.includes(o.type)) throw new ApiError(422, 'teams are not formed for this type')
  const view = (st: St): TeamsView => buildView(o, st.teams, targetsOf(o), st.size, st.locks, [MINOR], !!st.confirmed, labels(o))
  const solve = (size: number, locks: Record<string, number>, prevConfirmed = false) => {
    const rule = DISTRICT_RULE[o.mode] ?? 'ignore'
    const teams = mockForm([...POOL, me()], targetsOf(o), rule, size, locks)
    const st = { size, locks, teams, confirmed: prevConfirmed ? store[o.id]?.confirmed ?? null : null }; store[o.id] = st; saveStore(); return view(st)
  }
  if (parts.length === 1 && method === 'GET') { if (!store[o.id]) throw new ApiError(404, 'no teams formed yet'); return view(store[o.id]) }
  if (parts[1] === 'form') { const size = b.team_size ?? store[o.id]?.size ?? 4; if (!TEAM_SIZES.includes(size)) throw new ApiError(422, 'team_size must be 3 to 6'); return solve(size, store[o.id]?.locks ?? {}) }
  const st = store[o.id]
  if (!st) throw new ApiError(409, 'no teams formed yet', 'not_formed')
  const where = (id: string) => st.teams.findIndex(t => t.some(m => m.app_id === id))
  if (parts[1] === 'lock') { const locks = { ...st.locks }; if (b.team == null) delete locks[b.app_id]; else locks[b.app_id] = b.team - 1; return solve(st.size, locks) }
  if (parts[1] === 'swap') { const [wa, wb] = [where(b.a), where(b.b)]; if (wa < 0 || wb < 0) throw new ApiError(409, 'both members must be in the current teams', 'cannot_solve'); return solve(st.size, { ...st.locks, [b.a]: wb, [b.b]: wa }) }
  if (parts[1] === 'confirm') { st.confirmed = st.teams; saveStore(); return view(st) }
  throw new ApiError(404, 'unknown teams route')
}
