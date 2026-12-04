import { describe, expect, it } from 'vitest'
import { consentAction, isMinor, mockGuardianSummary, pick, STATUS_TONE } from './guardianLogic'
import type { AgentAction, Opportunity, Profile } from './portalTypes'

const prof = (o: Partial<Profile> = {}): Profile => ({ youth_id: 'y', label: 'Youth AAAA', age: 16, district: '', lat: null, lon: null, education: 'none', domicile_up: true, skills: [], interests: [], slots: [], target_roles: [], resume_lines: [], facts: [], guardian_consent: true, ...o })
const opp = (o: Partial<Opportunity> = {}): Opportunity => ({
  id: 'o1', type: 'workshop', org_id: 'org', title: 'Sample workshop', summary: 'Call 9876543210', district: 'Kanpur Nagar', lat: null, lon: null, mode: 'onsite', skills_required: ['excel'], skills_nice: [], interests: [], keywords: [],
  min_age: 14, max_age: null, education_min: 'none', domicile_up_required: false, min_verified_hours: 0, pay: { kind: 'free', amount_min: 0, amount_max: 0, period: 'total' }, duration_weeks: 2, start_date: '2026-12-20', end_date: null,
  slot: 'sat_morning', seats: null, seats_taken: 0, deadline: null, hazardous: false, sample: true, modelled_on: null, posted_at: '2026-12-01T09:00:00', ...o,
})
const act = (id: string, oid: string, o: Partial<AgentAction> = {}): AgentAction => ({ id, youth_id: 'y', at: '2026-12-08T00:00:00', opportunity_id: oid, kind: 'queued_for_approval', reason: 'x', tailored_resume_id: null, application_id: null, withdrawn: false, approved: false, approves: null, ...o })
const build = (p: Profile, actions: AgentAction[], opps: Opportunity[], log: { action: 'granted' | 'revoked'; at: string }[] = []) => mockGuardianSummary(p, actions, opps, id => 'Org ' + id, log)

describe('guardian logic', () => {
  it('offers revoke only while consent is on', () => {
    expect(consentAction('granted')).toBe('revoke'); expect(consentAction('not_given')).toBe('grant'); expect(consentAction('revoked')).toBe('grant')
  })
  it('isMinor is under 18 only', () => { expect([isMinor(17), isMinor(18), isMinor(undefined)]).toEqual([true, false, false]) })
  it('pick chooses the language', () => { expect(pick({ en: 'a', hi: 'b' }, 'hi')).toBe('b') })
  it('lists queued and consent-skipped actions, drops withdrawn, hazardous and approved-copies', () => {
    const opps = [opp(), opp({ id: 'o2' }), opp({ id: 'o3', hazardous: true }), opp({ id: 'o4' })]
    const actions = [act('a1', 'o1'), act('a2', 'o2', { kind: 'skipped', reason: 'guardian consent needed' }), act('a3', 'o3'), act('a4', 'o4', { withdrawn: true }), act('a5', 'o1', { kind: 'enrolled', approves: 'a1' })]
    const g = build(prof(), actions, opps)
    expect(g.opportunities.map(o => o.opportunity_id)).toEqual(['o1', 'o2'])
    expect(g.opportunities.every(o => o.status === 'queued')).toBe(true)
  })
  it('without consent every line waits for the guardian; an approved one stays sent', () => {
    const g = build(prof({ guardian_consent: null }), [act('a1', 'o1'), act('a2', 'o2', { approved: true })], [opp(), opp({ id: 'o2' })])
    expect(g.consent.state).toBe('not_given')
    expect(g.opportunities.map(o => o.status)).toEqual(['waiting_consent', 'sent'])
    expect(g.opportunities.map(o => STATUS_TONE[o.status])).toEqual(['stop', 'ok'])
  })
  it('revoked needs a revoke in the log; the timestamp shows only for the state it set', () => {
    const log = [{ action: 'revoked' as const, at: '2026-12-08T10:00:00Z' }]
    expect(build(prof({ guardian_consent: false }), [], [], log).consent).toMatchObject({ state: 'revoked', at: '2026-12-08T10:00:00Z' })
    expect(build(prof({ guardian_consent: false }), [], []).consent).toMatchObject({ state: 'not_given', at: null })
    expect(build(prof({ guardian_consent: true }), [], [], log).consent.at).toBeNull()
  })
  it('money line is always present: fee, stipend, none, free; EN and HI both set', () => {
    const pay = (kind: 'fee' | 'stipend', a: number, b: number) => ({ kind, amount_min: a, amount_max: b, period: 'month' as const })
    const opps = [opp({ id: 'f', pay: pay('fee', 500, 500) }), opp({ id: 's', type: 'internship', pay: pay('stipend', 3000, 4000) }), opp({ id: 'n', pay: null }), opp({ id: 'z' })]
    const g = build(prof(), opps.map((o, i) => act('a' + i, o.id)), opps)
    const m = Object.fromEntries(g.opportunities.map(o => [o.opportunity_id, o.money]))
    expect(m.f.en).toContain('Costs money: Rs 500 a month'); expect(m.s.en).toBe('No fee. It pays Rs 3,000 to Rs 4,000 a month.')
    expect(m.n.en).toBe('No fee is listed.'); expect(m.z.code).toBe('free')
    expect(g.opportunities.every(o => o.money.en && o.money.hi && o.scam_check.en && o.scam_check.hi)).toBe(true)
  })
  it('never copies free text or contact details', () => {
    expect(JSON.stringify(build(prof(), [act('a1', 'o1')], [opp()]))).not.toMatch(/9876543210/)
  })
  it('mandate has six rules in both languages, Hindi in Devanagari', () => {
    const g = build(prof(), [], [])
    expect(g.mandate.en).toHaveLength(6); expect(g.mandate.hi).toHaveLength(6); expect(g.mandate.hi.join('')).toMatch(/[ऀ-ॿ]/)
  })
})
