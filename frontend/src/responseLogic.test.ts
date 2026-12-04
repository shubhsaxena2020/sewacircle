import { describe, expect, it } from 'vitest'
import { badgeFor, daysOf, expectedLine, organiserNudge, pct, type ExpectedReply, type OrgResponse } from './responseLogic'

const base: OrgResponse = { org_id: 'o', n: 30, n_sample: 30, n_live: 0, basis: 'sample history', tier: 'green', median_first_hours: 24, median_decision_hours: 48, within_48h_share: 0.94, answered_share: 1, waiting: 0, nudge: 0, sample_note: 'x' }
const tier = (t: OrgResponse['tier'], o: Partial<OrgResponse> = {}): OrgResponse => ({ ...base, tier: t, ...o })

describe('badge tiers', () => {
  it('green: replies within 2 days with the share', () => {
    expect(badgeFor(base, 'en')).toMatchObject({ tier: 'green', text: 'Replies within 2 days · 94%' })
    expect(badgeFor(base, 'hi')?.text).toBe('2 दिन के भीतर जवाब · 94%')
  })
  it('amber: usual reply time in whole days, rounded up, at least one', () => {
    const a = tier('amber', { within_48h_share: 0.5, median_first_hours: 100 })
    expect(badgeFor(a, 'en')?.text).toBe('Usually replies in about 5 days')
    expect(badgeFor(a, 'hi')?.text).toBe('आमतौर पर लगभग 5 दिन में जवाब')
    expect(badgeFor(tier('amber', { median_first_hours: 3 }), 'en')?.text).toBe('Usually replies in about 1 day')
    expect(daysOf(24)).toBe(1); expect(daysOf(24.1)).toBe(2); expect(daysOf(null)).toBe(1)
  })
  it('red: often does not reply, with the 2-day share', () => {
    const r = tier('red', { within_48h_share: 0.306 })
    expect(badgeFor(r, 'en')?.text).toBe("Often doesn't reply · 31% answered in 2 days")
    expect(badgeFor(r, 'hi')?.text).toBe('अक्सर जवाब नहीं देते · 2 दिन में 31% को जवाब')
  })
  it('new organiser: no number, in both languages', () => {
    const n = tier('new', { n: 3, n_sample: 0, n_live: 3, basis: 'live', within_48h_share: null, median_first_hours: null })
    expect(badgeFor(n, 'en')?.text).toBe('New organiser, no reply history yet')
    expect(badgeFor(n, 'hi')?.text).toBe('नया आयोजक, अभी जवाब का इतिहास नहीं')
    expect(badgeFor(n, 'en')?.text).not.toMatch(/\d%/)
  })
  it('no stats, no badge', () => { expect(badgeFor(undefined, 'en')).toBeNull(); expect(badgeFor(null, 'hi')).toBeNull() })
  it('tooltip says sample data is sample data (and live is live)', () => {
    expect(badgeFor(base, 'en')?.tooltip).toContain('sample history (invented sample data')
    expect(badgeFor(tier('green', { n: 33, n_live: 3 }), 'en')?.tooltip).toContain('plus 3 live')
    expect(badgeFor(base, 'hi')?.tooltip).toContain('नमूना')
    expect(badgeFor(tier('amber', { n_sample: 0, n_live: 6, n: 6, basis: 'live' }), 'en')?.tooltip).toBe('Based on 6 live applications in this demo.')
  })
  it('pct rounds', () => { expect(pct(0.9449)).toBe(94); expect(pct(0.945)).toBe(95); expect(pct(null)).toBe(0) })
})

describe('organiser nudge', () => {
  it('names how many wait; green keeps, others improve; singular and Hindi', () => {
    expect(organiserNudge(tier('green', { waiting: 3 }), 'en')).toBe('Reply to 3 waiting applicants to keep your badge green')
    expect(organiserNudge(tier('green', { waiting: 1 }), 'en')).toBe('Reply to 1 waiting applicant to keep your badge green')
    expect(organiserNudge(tier('red', { waiting: 2 }), 'en')).toBe('Reply to 2 waiting applicants to improve your badge')
    expect(organiserNudge(tier('green', { waiting: 2 }), 'hi')).toBe('अपना बैज हरा रखने के लिए 2 प्रतीक्षारत आवेदकों को जवाब दें')
  })
  it('nobody waiting, nothing to nudge', () => { expect(organiserNudge(base, 'en')).toBeNull(); expect(organiserNudge(undefined, 'en')).toBeNull() })
})

describe('expected reply line', () => {
  const exp: ExpectedReply = { state: 'expected', expected_by: '2026-12-10T00:00:00+05:30', days: 5, median_hours: 100, n: 40, basis: 'sample history' }
  it('expected: IST date and where it comes from, English and Hindi', () => {
    expect(expectedLine(exp, 'applied', 'en')).toEqual({ kind: 'expected', text: "Expected reply by 10 Dec 2026 (based on this organiser's history)" })
    expect(expectedLine(exp, 'seen', 'hi')?.text).toBe('जवाब की अपेक्षित तिथि 10 दिसंबर 2026 (इस आयोजक के पिछले इतिहास के आधार पर)')
  })
  it('overdue: says so and offers a gentle action', () => {
    const o: ExpectedReply = { ...exp, state: 'overdue' }
    expect(expectedLine(o, 'applied', 'en')).toEqual({ kind: 'overdue', text: "Overdue: this organiser hasn't replied yet", action: 'Explore similar opportunities' })
    expect(expectedLine(o, 'applied', 'hi')?.action).toBe('मिलते-जुलते अवसर देखें')
  })
  it('new organiser: no reply history yet', () => {
    expect(expectedLine({ state: 'none' }, 'applied', 'en')?.text).toBe('No reply history yet')
    expect(expectedLine({ state: 'none' }, 'applied', 'hi')?.text).toBe('अभी जवाब का इतिहास नहीं')
  })
  it('after a reply (or withdrawal) nothing is expected any more', () => {
    for (const st of ['in_crew', 'standby', 'not_needed', 'confirmed', 'withdrawn']) expect(expectedLine(exp, st, 'en')).toBeNull()
    expect(expectedLine({ state: 'answered' }, 'applied', 'en')).toBeNull()
    expect(expectedLine(undefined, 'applied', 'en')).toBeNull()
  })
})
