// FIXTURES ONLY (?mock=1). Not real results. The UI shows a permanent MOCK banner whenever these are in use.
import type {
  Assignment, ContributionCard, EvalReport, ExtractionResult, LedgerEntry, RosterBoth, RosterResult, TaskSpec, Volunteer,
} from './types'
import recordedEval from './eval-report.recorded.json'
import { mockApplyHandler } from './mockApply'
import { strengthScore } from './trustLogic'
import { mockPathwayEntries, mockScamHeld, mockScamRelease, mockScamRows } from './mockPortal'
import { buildMockImpact } from './impactLogic'
import { resetMockTeams } from './mockTeams'

const roles = [
  ['role-01', 'Team lead', ['team_leadership', 'event_coordination']],
  ['role-02', 'Local-language liaison', ['dialect_awadhi', 'community_mobilisation']],
  ['role-03', 'First-aid support', ['first_aid']],
  ['role-04', 'Logistics and supplies', ['logistics_supplies', 'driving_transport']],
  ['role-05', 'Hygiene educator', ['hygiene_promotion', 'health_education']],
  ['role-06', 'Documentation', ['documentation_reporting', 'photography_video']],
] as const

export const mockTask: TaskSpec = {
  id: 't1', title: 'Water and hygiene camp (mock)', brief_text: 'शनिवार सुबह गाँव में पानी और स्वच्छता शिविर है। टीम लीडर, स्थानीय भाषा में बात करने वाला, प्राथमिक उपचार, सामान और दस्तावेज़ीकरण के लिए स्वयंसेवक चाहिए।', language: 'hi', slot: 'sat_morning',
  district: 'Kanpur Dehat', block: 'Bilhaur', lat: 26.85, lon: 80.07, team_size: 6, max_travel_km: 15,
  allow_minors: true, synthetic: true,
  roles: roles.map(([id, role, skills]) => ({
    id, role, count: 1, required_skills: [...skills], min_level: 1, priority: 'must' as const,
    needs_experienced: id === 'role-03', evidence_span: '', confidence: 'high' as const,
  })),
}

const names = ['Volunteer A', 'Volunteer B', 'Volunteer C', 'Volunteer D', 'Volunteer E', 'Volunteer F', 'Volunteer G', 'Volunteer H']
export const mockVolunteers: Volunteer[] = names.map((n, i) => ({
  id: `v${i + 1}`, display_name: n, age: [21, 19, 22, 20, 17, 23, 24, 19][i], gender: ['M', 'F', 'F', 'M', 'F', 'M', 'F', 'M'][i],
  district: 'Kanpur Dehat', block: 'Bilhaur', lat: 26.8, lon: 80.1, skills: (i === 2 || i === 7 ? { first_aid: 2 } : {}) as Record<string, number>, self_declared_skills: [],
  languages: ['hi'], available_slots: ['sat_morning'], has_vehicle: i === 3, past_drives: [6, 2, 4, 1, 0, 3, 7, 2][i],
  times_picked_last_90d: [4, 0, 1, 0, 0, 2, 5, 1][i], guardian_consent: i === 4 ? true : null, opted_in_task_ids: ['t1'], synthetic: true,
}))

const reasonsFor: Record<string, string[]> = {
  'role-01': ['Led 6 past drives', 'Free Saturday morning', '6 km away'],
  'role-02': ['Awadhi speaker (self-declared)', 'Lives in the block', 'Has not been picked in 90 days'],
  'role-03': ['First-aid skill checked by host', 'Needs an experienced person: mentors the novice'],
  'role-04': ['Owns a vehicle', '9 km away', 'Morning only: matches the slot'],
  'role-05': ['Health-science student', 'Guardian consent on file', 'Novice paired with an experienced mentor'],
  'role-06': ['Design and photography skills', 'Photography needs site approval'],
}
const assigned: Assignment[] = [
  ['role-01', 'v1'], ['role-02', 'v2'], ['role-03', 'v3'], ['role-04', 'v4'], ['role-05', 'v5'], ['role-06', 'v6'],
].map(([role_id, vid], i) => ({
  role_id, slot_index: 0, volunteer_id: vid, volunteer_name: names[Number(vid.slice(1)) - 1], score: 0.8 - i * 0.03,
  distance_km: [6, 3, 9, 9, 4, 12][i], reasons: reasonsFor[role_id],
  flags: [i === 1 ? 'self_declared_skill' : '', i === 4 ? 'novice' : '', i === 4 ? 'minor_guardian_consent' : ''].filter(Boolean),
}))

const base = { task_id: 't1', synthetic: true, explanations: [] as string[], unfilled_role_ids: [] as string[] }
export const mockCp: RosterResult = {
  ...base, method: 'cp_sat', assignments: assigned,
  standby: [
    { volunteer_id: 'v7', volunteer_name: 'Volunteer G', covers_role_ids: ['role-01', 'role-04', 'role-05'], reason: 'Covers lead, logistics or hygiene if needed' },
    { volunteer_id: 'v8', volunteer_name: 'Volunteer H', covers_role_ids: ['role-02', 'role-03', 'role-06'], reason: 'Covers liaison, host-checked first aid or documentation' },
  ],
  metrics: { role_coverage: 1, slots_filled: 6, slots_required: 6, robustness: 1, repeat_pick_share: 0.17, exposure_gini: 0.31,
    district_spread: 1, novices: 1, mentor_pairs: 1, solve_ms: 420, solver_status: 'OPTIMAL' },
}
export const mockBase: RosterResult = {
  ...base, method: 'nearest_skill', unfilled_role_ids: ['role-03', 'role-06'],
  assignments: assigned.filter((a) => !['role-03', 'role-06'].includes(a.role_id)).map((a) => ({ ...a, reasons: ['Nearest volunteer with a matching skill'], flags: [] })),
  standby: [],
  metrics: { role_coverage: 0.67, slots_filled: 4, slots_required: 6, robustness: 0, repeat_pick_share: 0.5, exposure_gini: 0.52,
    district_spread: 1, novices: 0, mentor_pairs: 0, solve_ms: 3, solver_status: 'n/a' },
}

export const mockExtraction: ExtractionResult = {
  roles: roles.map(([, role, skills], i) => ({
    role, count: 1, required_skills: [...skills], evidence_span: ['120 लोग आएँगे', 'स्थानीय बोली', 'प्राथमिक उपचार', 'सामान', 'हाथ धोने की जागरूकता', 'पोस्टर'][i],
    confidence: i < 4 ? 'high' : 'medium', reason: 'Mock fixture',
  })),
  needs_decision: ['Is photography allowed at this site?'], language_detected: 'hi', model: 'mock', cached: true, redactions: 0, notes: [],
}

const mkCard = (id: string, vid: string, role: string, claimed: number, recorded: number | null, flags: ContributionCard['flags'], status: ContributionCard['status']): ContributionCard => ({
  id, task_id: 't1', volunteer_id: vid, role, claimed_hours: claimed, recorded_hours: recorded, summary: 'Mock draft card from host notes',
  evidence_refs: ['host_note', `attendance_row_${vid}`], status, flags, drafted_by: 'ai', confirmed_by: null, created_at: new Date().toISOString(), synthetic: true,
})
let cards: ContributionCard[] = []
let mockPlannedAt = ''   // set when the mock planner ran, so the impact report may show the plan verdict
let ledger: LedgerEntry[] = []
const hash = (s: string) => Array.from(s).reduce((h, c) => ((h << 5) - h + c.charCodeAt(0)) | 0, 7).toString(16).padStart(8, '0') + 'a41f9c2e'
function log(action: string, c: ContributionCard, actor: string) {
  const prev = ledger.length ? ledger[ledger.length - 1].entry_hash : '0'.repeat(16)
  const payload_hash = hash(JSON.stringify(c))
  ledger.push({ index: ledger.length, ts: new Date().toISOString(), action, card_id: c.id, actor, payload_hash, prev_hash: prev, entry_hash: hash(prev + payload_hash + action) })
}

// Frozen, verbatim recorded result. The mock planner above remains illustrative.
export const mockEval = recordedEval as unknown as EvalReport

// Trust and strength fixtures (?mock=1): in-memory, cleared by /demo/reset. Strength suggestions here are illustrative only.
const mockHeld = new Map<string, { since: string; reason: string }>()
const mockReports: { task_id: string; category: string; note: string; lang: string; ts: string }[] = []
const mockReleases: { task_id: string; resolution: string; ts: string; by: string; kind?: string }[] = []
const MOCK_HOLD = 'On hold: under review after a report'

/** The skill label map GET /meta serves (copy of backend/app/taxonomy.py SKILLS). */
export const MOCK_SKILLS: Record<string, string> = {
  first_aid: 'First aid / basic medical support',
  health_education: 'Health education and awareness',
  hygiene_promotion: 'Hygiene and sanitation promotion',
  logistics_supplies: 'Logistics, supplies and site setup',
  driving_transport: 'Driving / transport (has vehicle)',
  dialect_awadhi: 'Awadhi speaker (local-language liaison)',
  dialect_bhojpuri: 'Bhojpuri speaker (local-language liaison)',
  hindi_fluent: 'Fluent Hindi',
  english_fluent: 'Fluent English',
  urdu_fluent: 'Fluent Urdu',
  community_mobilisation: 'Community mobilisation / door-to-door outreach',
  team_leadership: 'Team leadership',
  event_coordination: 'Event coordination',
  documentation_reporting: 'Documentation, attendance and reporting',
  photography_video: 'Photography / video',
  graphic_design: 'Posters and graphic design',
  teaching_literacy: 'Teaching / literacy support',
  counselling_support: 'Counselling and psychosocial support',
  sports_coaching: 'Sports coaching',
  tech_digital_support: 'Digital and tech support',
  food_distribution: 'Cooking and food distribution',
  tree_plantation: 'Tree plantation / agriculture',
  disaster_response: 'Disaster response and rescue basics',
  fundraising_outreach: 'Fundraising and partner outreach',
}

const delay = <T,>(v: T, ms = 350) => new Promise<T>((r) => setTimeout(() => r(v), ms))

export async function mockHandler(method: string, path: string, body: unknown): Promise<unknown> {
  const b = (body ?? {}) as Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
  if (path === '/health') return { ok: true, disclaimer: 'SYNTHETIC DATA - illustrative, no real people', model: 'mock', llm_mode: 'mock' }
  if (path === '/meta') return { disclaimer: 'SYNTHETIC', skills: MOCK_SKILLS }
  if (path === '/capabilities?role=host') return { role: 'host', actions: ['request_revision', 'read_applicants', 'mark_attended', 'host_confirm_application'] }
  if (path.startsWith('/tasks')) return [mockTask]
  if (path.startsWith('/capabilities')) {
    const role = new URLSearchParams(path.split('?')[1] ?? '').get('role') ?? 'organiser'
    const actions = role === 'organiser' ? ['extract_roles', 'plan_roster', 'dropout', 'request_revision', 'read_cards', 'read_ledger', 'share_drive', 'read_applicants', 'decide_applicant', 'mark_attended', 'read_reports', 'release_drive', 'check_schemes', 'practise_interview', 'form_teams', 'read_impact_report'] : role === 'host' ? ['draft_evidence', 'confirm_evidence', 'request_revision', 'read_cards', 'read_ledger', 'read_applicants', 'mark_attended', 'host_confirm_application'] : role === 'volunteer' ? ['view_own', 'practise_interview', 'export_own_data', 'erase_own_data'] : ['view_public']
    return { role, actions, screens: [], demo_only: true, note: 'Simulation, not authentication.' }
  }
  const applied = mockApplyHandler(method, path, b, mockTask)
  if (applied !== undefined) return delay(applied, 150)
  if (path === '/geo/tree') return { districts: [{ name: mockTask.district, lat: mockTask.lat, lon: mockTask.lon, blocks: [{ name: mockTask.block }] }], synthetic: true }
  if (path === '/drive/status') return { drives: [{ task_id: mockTask.id, ready: mockCp.ready ?? null, computed_at: null, stale: false }] }
  if (path === '/drive/share') return { share_key: 'MOCKSHAREKEY1234', path: '/drive/MOCKSHAREKEY1234' }
  if (method === 'GET' && path.startsWith('/drive/')) return { title: mockTask.title, district: mockTask.district, block: mockTask.block, roles: mockTask.roles.map(r => ({ role: r.role, count: r.count })), ready: mockCp.ready ?? null, computed_at: null, stale: false, synthetic: true, notice: 'Mock summary only.' }
  if (path === '/volunteers') return mockVolunteers
  if (path === '/extract-roles') return delay(mockExtraction, 900)
  if (path === '/roster') mockPlannedAt = new Date().toISOString()
  if (path === '/roster') return delay<RosterBoth>({ cp_sat: { ...mockCp, ready: true }, nearest_skill: { ...mockBase, ready: false }, manual_greedy: { ...mockCp, method: 'manual_greedy', ready: true }, random_feasible: { ...mockBase, method: 'random_feasible', ready: false } }, 700)
  if (path === '/roster/why-not') {
    const v = mockVolunteers.find((x) => x.id === b.volunteer_id)
    return delay({ volunteer_id: b.volunteer_id, volunteer_name: v?.display_name ?? '', feasible: true, delta_role_coverage: 0, delta_robustness: -0.17,
      displaced_volunteer_ids: ['v6'], blocking_reasons: [], narrative: 'MOCK: Forcing this volunteer in displaces Volunteer F and lowers dropout robustness by 17 points.' })
  }
  if (path === '/roster/dropout') {
    const after: RosterResult = { ...mockCp, assignments: mockCp.assignments.map((a) => (a.volunteer_id === b.dropped_volunteer_id ? { ...a, volunteer_id: 'v7', volunteer_name: 'Volunteer G', reasons: ['Promoted from standby'], flags: [] } : a)) }
    return delay({ task_id: 't1', dropped_volunteer_id: b.dropped_volunteer_id, healed_with_standby: true, replacement_volunteer_id: 'v7', uncovered_role_ids: [], roster_after: after }, 500)
  }
  if (path === '/evidence/draft') {
    const next = [
      mkCard('c1', 'v3', 'First-aid support', 5, 5, [{ code: 'self_declared_skill_unconfirmed', severity: 'info', message: 'First-aid skill is self-declared; host should confirm.' }], 'draft'),
      mkCard('c2', 'v6', 'Documentation', 8, 5, [{ code: 'hours_exceed_recorded', severity: 'warn', message: 'Claimed 8 h but the attendance sheet shows 5 h.' }], 'flagged'),
      mkCard('c3', 'v2', 'Local-language liaison', 5, 5, [], 'draft'),
    ]
    cards = next.map(c => {
      const previous = cards.find(old => old.id === c.id)
      return previous?.status === 'revision_requested' ? { ...c, status: c.flags.some(flag => flag.severity !== 'info') ? 'flagged' as const : 'draft' as const } :
        previous && ['confirmed', 'corrected', 'rejected'].includes(previous.status) ? previous : c
    })
    cards.filter(c => ['draft', 'flagged'].includes(c.status)).forEach(c => log(c.status === 'flagged' ? 'flag' : 'draft', c, 'system'))
    return delay(cards.map(c => ({ ...c })), 900)
  }
  if (path === '/evidence/draft/preview') return delay([mkCard('c1', 'v3', 'First-aid support', 5, 5, [], 'draft'), mkCard('c2', 'v6', 'Documentation', 8, 5, [], 'draft'), mkCard('c3', 'v2', 'Local-language liaison', 5, 5, [], 'draft')].map(c => ({ ...c, drafted_by: 'human' as const, summary: 'Quick read of the host notes by fixed rules (mock)' })), 60)   // not stored, no ledger entry
  if (path === '/evidence/cards') return cards
  const m = path.match(/^\/evidence\/(\w+)\/(confirm|correct|reject|request_revision)$/)
  if (m) {
    const c = cards.find((x) => x.id === m[1])!
    if (!c || !['draft', 'flagged'].includes(c.status)) throw new Error('mock: 409 illegal card transition')
    if (m[2] === 'request_revision' && !String(b.reason ?? '').trim()) throw new Error('mock: 422 reason required')
    if (m[2] === 'correct' && b.claimed_hours != null) c.claimed_hours = b.claimed_hours
    c.status = m[2] === 'request_revision' ? 'revision_requested' : m[2] === 'confirm' ? 'confirmed' : m[2] === 'correct' ? 'corrected' : 'rejected'
    c.revision_reason = m[2] === 'request_revision' ? String(b.reason).trim() : null
    if (c.status === 'confirmed' || c.status === 'corrected') c.confirmed_by = 'host'
    log(m[2], c, 'host')
    if (m[2] === 'request_revision') ledger[ledger.length - 1].reason = c.revision_reason ?? ''
    return delay({ ...c }, 200)
  }
  const imp = path.match(/^\/impact\/([\w-]+)(?:\?lang=(\w+))?$/)   // drive impact report (organiser only), rules over the mock cards
  if (imp) {
    if ((localStorage.getItem('sewa-role') || 'organiser') !== 'organiser') throw new Error('mock: 403 the demo role may not read_impact_report')
    if (imp[1] !== mockTask.id) throw new Error('mock: 404 unknown drive')
    return delay(buildMockImpact(mockTask, cards, mockVolunteers, mockPathwayEntries(mockTask.id), MOCK_SKILLS, imp[2] === 'hi' ? 'hi' : 'en',
      mockPlannedAt ? { ready: mockCp.ready ?? false, computed_at: mockPlannedAt, stale: false } : undefined), 150)
  }
  if (path === '/ledger') return ledger
  if (path === '/ledger/verify') return { ok: true, entries: ledger.length, first_bad_index: null, note: 'Hash chain shows edits, not truth; truth comes from host confirmation.' }
  if (path.startsWith('/export/credential/')) {
    const c = cards.find((x) => x.id === path.split('/').pop())!
    return { '@context': ['MOCK'], type: ['VerifiableCredential', 'OpenBadgeCredential'], name: 'MOCK unsigned credential', credentialSubject: { achievement: c.role, hours: c.claimed_hours }, note: 'Unsigned. Not issued by any authority.' }
  }
  if (path === '/demo/reset') { resetMockTeams(); mockHeld.clear(); mockReports.length = 0; mockReleases.length = 0; return { ok: true } }
  if (path === '/trust/drives') return { [mockTask.id]: { verified_by: `District Youth Office, ${mockTask.district} (demo verification)`, held: mockHeld.has(mockTask.id), hold_reason: mockHeld.has(mockTask.id) ? MOCK_HOLD : null }, 'task-10': { verified_by: null, held: false, hold_reason: null } }
  const rep = path.match(/^\/drive\/([\w-]+)\/(report|release)$/)
  if (rep && method === 'POST') {
    const ts = new Date().toISOString()
    if (rep[2] === 'report') { mockReports.push({ task_id: rep[1], category: b.category, note: String(b.note ?? '').slice(0, 500), lang: b.lang ?? 'en', ts }); mockHeld.set(rep[1], { since: ts, reason: MOCK_HOLD }); return { ok: true, held: true, hold_reason: MOCK_HOLD, message: 'Reported. This drive is on hold while it is reviewed.' } }
    if (mockScamHeld().has(rep[1])) { mockScamRelease(rep[1]); mockReleases.push({ task_id: rep[1], resolution: String(b.resolution), ts, by: 'organiser', kind: 'scam_posting' }); return { ok: true, held: false } }
    if (!mockHeld.delete(rep[1])) throw new Error('mock: 409 this drive is not on hold')
    mockReleases.push({ task_id: rep[1], resolution: String(b.resolution), ts, by: 'organiser' }); return { ok: true, held: false }
  }
  if (path === '/trust/reports') return { reports: [...mockReports], held: [...mockHeld].map(([task_id, h]) => ({ task_id, title: task_id === mockTask.id ? mockTask.title : task_id, since: h.since, reason: h.reason, report_count: mockReports.filter(r => r.task_id === task_id).length })), scam_held: mockScamRows(), releases: [...mockReleases], synthetic: true }
  if (path === '/youth/strength') {
    const p = b.profile as { skills: string[]; interests: string[]; available_slots: string[]; district: string }
    const slot = ['sat_morning', 'sun_morning', 'sat_afternoon'].find(x => !p.available_slots.includes(x))
    return delay({ score: strengthScore(p), parts: {}, synthetic: true, suggestions: slot ? [{ kind: 'slot', value: slot, unlocks: 1, text: 'MOCK: add this time slot to unlock 1 more project at 50%+' }] : [] }, 150)
  }
  if (path === '/eval') return delay(mockEval, 600)
  throw new Error(`mock: unhandled ${method} ${path}`)
}
