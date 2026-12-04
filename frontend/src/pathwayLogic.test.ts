import { describe, expect, it } from 'vitest'
import { atsBar, b64urlDecode, b64urlEncode, buildOppQuery, clampDays, emptyFilters, expiryFrom, groupByKind, parseLocked, parsePassportHash, passportUrl, permissionFor, simNow, stepClock } from './pathwayLogic'

describe('permission table', () => {
  it('adults: internships auto, fellowships one tap, paid programmes one tap', () => {
    expect(permissionFor('internship', 19)).toBe('auto')
    expect(permissionFor('fellowship', 19)).toBe('one_tap')
    expect(permissionFor('program', 19, true)).toBe('auto')
    expect(permissionFor('program', 19, false)).toBe('one_tap')
    expect(permissionFor('volunteer_drive', 18)).toBe('auto')
  })
  it('minors only get suggestions; jobs are hidden under 14', () => {
    expect(permissionFor('workshop', 17)).toBe('suggest_only')
    expect(permissionFor('job', 15)).toBe('suggest_only')
    expect(permissionFor('job', 13)).toBe('hidden')
  })
})
describe('simulated clock', () => {
  it('steps to 06:00 of the next simulated day', () => {
    expect(simNow(0)).toBe('2026-12-09T06:00:00+05:30')
    expect(simNow(1)).toBe('2026-12-10T06:00:00+05:30')
    expect(simNow(24)).toBe('2027-01-02T06:00:00+05:30')
    expect(stepClock(0)).toBe(1); expect(stepClock(-5)).toBe(1)
  })
})
describe('passport encoding', () => {
  const p = { passport_id: 'SP-1', claims: { label: 'Youth 3F2A', hours: 14, entries: [{ title: 'सेवा', role: null, hours: 14, skills: [], confirmed_at: '2026-12-08T09:00:00' }] }, issued_at: '2026-12-08T09:00:00', signature: 'abc' }
  it('base64url round trips unicode and has no padding or + /', () => {
    const e = b64urlEncode(JSON.stringify(p))
    expect(e).not.toMatch(/[+/=]/)
    expect(b64urlDecode(e)).toBe(JSON.stringify(p))
  })
  it('builds the verify url and parses it back; rejects junk', () => {
    const raw = '{"passport_id":"SP-1","claims":{"hours":8.0},"signature":"abc"}'   // 8.0 must survive: the signature covers the server's own text
    const url = passportUrl('http://x.test', p.passport_id, JSON.stringify(p))
    expect(url.startsWith('http://x.test/passport/SP-1#')).toBe(true)
    expect(parsePassportHash(url.slice(url.indexOf('#')))).toEqual({ passport: p, raw: JSON.stringify(p) })
    expect(parsePassportHash(passportUrl('http://x.test', 'SP-1', raw).split('#')[1])?.raw).toBe(raw)
    expect(parsePassportHash('#!!!')).toBeNull()
    expect(parsePassportHash('')).toBeNull()
  })
})
describe('filters to query', () => {
  it('is empty by default and repeats type', () => {
    expect(buildOppQuery(emptyFilters)).toBe('')
    expect(buildOppQuery({ types: ['job', 'workshop'], district: 'Kanpur Nagar', remoteOnly: true, minPay: 5000.4, q: ' data ' }))
      .toBe('type=job&type=workshop&district=Kanpur+Nagar&remote_only=true&min_pay=5000&q=data')
  })
})
describe('ATS bar', () => {
  it('rounds, clamps and reports delta', () => {
    expect(atsBar(0.333, 0.667)).toEqual({ before: 33, after: 67, delta: 34 })
    expect(atsBar(-1, 2)).toEqual({ before: 0, after: 100, delta: 100 })
    expect(atsBar(NaN, 0.5).before).toBe(0)
  })
})
describe('locked reason', () => {
  it('parses hours needed and remaining', () => {
    expect(parseLocked('Needs 12 verified hours, you have 4')).toEqual({ need: 12, have: 4, remaining: 8 })
    expect(parseLocked('Needs 12 verified hours, you have 7.5')?.remaining).toBe(4.5)
    expect(parseLocked('Age below 18')).toBeNull()
    expect(parseLocked(null)).toBeNull()
  })
})
describe('digest and mandate', () => {
  it('groups by kind in a fixed order and drops empties', () => {
    const g = groupByKind([{ kind: 'skipped' as const }, { kind: 'applied' as const }, { kind: 'applied' as const }])
    expect(g.map(x => [x.kind, x.items.length])).toEqual([['applied', 2], ['skipped', 1]])
  })
  it('caps expiry at 30 days', () => {
    expect(clampDays(99)).toBe(30); expect(clampDays(0)).toBe(1); expect(clampDays(7.4)).toBe(7)
    expect(expiryFrom('2026-12-09T06:00:00.000Z', 30)).toBe('2027-01-08T06:00:00.000Z')
  })
})
