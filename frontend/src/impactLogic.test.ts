import { beforeEach, describe, expect, it, vi } from 'vitest'
import { copy } from './i18n'
import { buildCsv, buildMockImpact, pseudoLabel, FOOTER, type ImpactReport, type PathwayEntry } from './impactLogic'
import type { ContributionCard, TaskSpec, Volunteer } from './types'

// Same shape as the mock drive in mock.ts (not imported: mock.ts needs a browser).
const role = (id: string, name: string, skills: string[]) => ({ id, role: name, count: 1, required_skills: skills, min_level: 1, priority: 'must' as const, needs_experienced: false, evidence_span: '', confidence: 'high' as const })
const mockTask: TaskSpec = { id: 't1', title: 'Water camp', brief_text: '', language: 'en', slot: 'sat_morning', district: 'Kanpur Dehat', block: 'Bilhaur', lat: 0, lon: 0, team_size: 6, max_travel_km: 15, allow_minors: true, synthetic: true,
  roles: [role('r1', 'Team lead', ['team_leadership']), role('r2', 'Local-language liaison', ['dialect_awadhi']), role('r3', 'First-aid support', ['first_aid']), role('r4', 'Logistics and supplies', ['logistics_supplies']), role('r5', 'Hygiene educator', ['hygiene_promotion']), role('r6', 'Documentation', ['documentation_reporting'])] }
const vol = (id: string, name: string, past: number): Volunteer => ({ id, display_name: name, age: 21, gender: 'F', district: 'Kanpur Dehat', block: 'Bilhaur', lat: 0, lon: 0, skills: {}, self_declared_skills: [], languages: ['hi'], available_slots: [], has_vehicle: false, past_drives: past, times_picked_last_90d: 0, guardian_consent: null, synthetic: true })
const mockVolunteers = [vol('v1', 'Volunteer A', 6), vol('v2', 'Volunteer B', 2), vol('v3', 'Volunteer C', 4), vol('v4', 'Volunteer D', 1), vol('v5', 'Volunteer E', 0), vol('v6', 'Volunteer F', 3)]
const MOCK_SKILLS: Record<string, string> = { team_leadership: 'Team leadership', first_aid: 'First aid / basic medical support', documentation_reporting: 'Documentation, attendance and reporting' }

const card = (vid: string, role: string, hours: number, status: ContributionCard['status'], recorded: number | null = null, task = 't1'): ContributionCard => ({
  id: `c-${vid}-${role}`, task_id: task, volunteer_id: vid, role, claimed_hours: hours, recorded_hours: recorded, summary: '', evidence_refs: [], status, flags: [],
  drafted_by: 'ai', confirmed_by: null, created_at: '2026-12-06T00:00:00Z', synthetic: true,
})
const pathway: PathwayEntry[] = [{ label: 'Youth AB12', district: 'Kanpur Dehat', role: 'Documentation', hours: 2, skills: ['teamwork'] }]
const cards = [
  card('v1', 'Team lead', 4, 'confirmed', 4), card('v3', 'First-aid support', 3, 'corrected', 5), card('v6', 'Documentation', 8, 'flagged', 5),
  card('v2', 'Local-language liaison', 5, 'draft'), card('v4', 'Logistics and supplies', 6, 'rejected'), card('v5', 'Hygiene educator', 2.5, 'confirmed', 2),
  card('v1', 'Other', 9, 'confirmed', null, 'other-task'),
]

describe('mock impact report (twin of backend impact.build_report)', () => {
  const rep = buildMockImpact(mockTask, cards, mockVolunteers, pathway, MOCK_SKILLS)
  it('sums only host-confirmed or corrected cards of this drive, plus confirmed pathway records', () => {
    expect(rep.metrics.hours_confirmed).toEqual({ total: 11.5, crew_cards: 9.5, pathway: 2 })
    expect(rep.metrics.volunteers).toEqual({ total: 4, crew_cards: 3, pathway: 1 })
    expect(rep.excluded_not_confirmed).toEqual({ total: 3, by_status: { flagged: 1, draft: 1, rejected: 1 } })
    expect(rep.metrics.confirmed_over_attendance).toBe(1)
  })
  it('counts first-time volunteers from past_drives, crew cards only', () => {
    // v1 has 6 past drives, v3 has 4, v5 has 0 in the mock pool
    expect(rep.metrics.first_time).toEqual({ count: 1, of: 3, basis: 'crew_card' })
  })
  it('fills roles by name and reports essential totals', () => {
    const filled = Object.fromEntries(rep.metrics.roles.rows.map(r => [r.role, r.filled]))
    expect(filled).toMatchObject({ 'Team lead': 1, 'First-aid support': 1, 'Hygiene educator': 1, Documentation: 1, 'Local-language liaison': 0 })
    expect(rep.metrics.roles).toMatchObject({ required: 6, filled: 4, must_required: 6, must_filled: 4 })
    expect(rep.metrics.skills_used.map(s => s.id)).toContain('first_aid')
  })
  it('omits what the data does not hold and says so', () => {
    expect(rep.metrics.standby).toBeUndefined()
    expect(rep.omitted.map(o => o.field).sort()).toEqual(['date', 'people_reached', 'standby'])
    expect(Object.keys(rep.metrics)).not.toContain('people_reached')
    expect(rep.metrics.skills_built?.map(s => s.id)).toEqual(['teamwork'])
    const bare = buildMockImpact(mockTask, [], mockVolunteers, [], MOCK_SKILLS, 'hi')
    expect(bare.omitted.map(o => o.field).sort()).toEqual(['date', 'first_time', 'people_reached', 'skills_built', 'standby'])
    expect(bare.metrics.hours_confirmed.total).toBe(0)
    expect(bare.footer).toBe(FOOTER.hi)
  })
  it('keeps the plan verdict only when a plan exists', () => {
    expect(buildMockImpact(mockTask, cards, mockVolunteers, [], MOCK_SKILLS, 'en', { ready: true, computed_at: 'x', stale: false }).metrics.standby?.ready).toBe(true)
  })
})

describe('csv and labels', () => {
  const rep = buildMockImpact(mockTask, cards, mockVolunteers, pathway, MOCK_SKILLS)
  it('has one row per confirmed contribution and a footer, and no names or ids', () => {
    const csv = buildCsv(rep)
    const lines = csv.trim().split('\n')
    expect(lines[0]).toBe('drive_id,drive,volunteer_label,source,role,confirmed_hours,first_time,home_district,skills_built')
    expect(lines).toHaveLength(1 + 4 + 1)
    expect(lines[lines.length - 1]).toContain('no AI')
    for (const v of mockVolunteers) { expect(csv).not.toContain(v.display_name); expect(csv).not.toMatch(new RegExp(`,${v.id},`)) }
    expect(JSON.stringify(rep)).not.toContain('Volunteer A')
  })
  it('quotes cells that contain a comma', () => {
    expect(buildCsv({ ...rep, rows: [{ ...rep.rows[0], role: 'Lead, east' }] })).toContain('"Lead, east"')
  })
  it('makes stable pseudonymous labels', () => {
    expect(pseudoLabel('Volunteer', 'v1')).toBe(pseudoLabel('Volunteer', 'v1'))
    expect(pseudoLabel('Volunteer', 'v1')).toMatch(/^Volunteer [0-9A-F]{4}$/)
    expect(pseudoLabel('Volunteer', 'v1')).not.toBe(pseudoLabel('Volunteer', 'v2'))
  })
})

describe('strings', () => {
  it('has the footer in both languages and every impact key filled', () => {
    for (const [k, v] of Object.entries(copy)) if (k.startsWith('impact')) { expect(v[0].trim(), k).not.toBe(''); expect(v[1].trim(), k).not.toBe('') }
    expect(FOOTER.en).toBe('Computed from host-confirmed records, no AI. All data synthetic.')
  })
})

describe('?mock=1 route', () => {
  let roleNow = 'organiser'
  beforeEach(() => { vi.resetModules(); roleNow = 'organiser'; vi.stubGlobal('location', { search: '?mock=1', pathname: '/' }); vi.stubGlobal('localStorage', { getItem: (k: string) => k === 'sewa-role' ? roleNow : null }); vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }) })
  it('reports only what the mock host confirmed, and is organiser only', async () => {
    const { mockHandler } = await import('./mock')
    const empty = await mockHandler('GET', '/impact/t1?lang=en', undefined) as ImpactReport
    expect(empty.metrics.hours_confirmed.total).toBe(0)
    await mockHandler('POST', '/evidence/draft', { task: {}, host_notes: '', attendance_rows: [], assignments: [] })
    await mockHandler('POST', '/evidence/c1/confirm', {})
    const rep = await mockHandler('GET', '/impact/t1?lang=hi', undefined) as ImpactReport
    expect(rep.metrics.hours_confirmed.total).toBe(5)           // c1 only; c2 (flagged) and c3 (draft) are excluded
    expect(rep.excluded_not_confirmed.total).toBe(2)
    expect(rep.footer).toBe(FOOTER.hi)
    expect(rep.omitted.map(o => o.field)).toContain('people_reached')
    roleNow = 'host'
    await expect(mockHandler('GET', '/impact/t1?lang=en', undefined)).rejects.toThrow(/403/)
  })
})
