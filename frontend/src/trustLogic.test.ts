import { describe, expect, it } from 'vitest'
import { badgeKind, canDo, profileKey, strengthScore, withSuggestion } from './trustLogic'
import type { YouthProfile } from './api'

const base: YouthProfile = { age: 19, lat: 26.4, lon: 80.3, district: 'Kanpur Dehat', skills: [], interests: [], available_slots: [] }

describe('badgeKind', () => {
  it('maps the three public states', () => {
    expect(badgeKind({ verified_by: 'District Youth Office, X (demo verification)', held: false, hold_reason: null })).toBe('verified')
    expect(badgeKind({ verified_by: null, held: false, hold_reason: null })).toBe('unverified')
    expect(badgeKind({ verified_by: 'x', held: true, hold_reason: 'On hold' })).toBe('held')
    expect(badgeKind(undefined)).toBe('unknown')
  })
})

describe('canDo', () => {
  it('reads the capability menu', () => {
    expect(canDo(['read_reports'], 'read_reports')).toBe(true)
    expect(canDo(['read_eval'], 'read_reports')).toBe(false)
    expect(canDo(undefined, 'read_reports')).toBe(false)
  })
})

describe('strengthScore', () => {
  it('is monotonic as fields are added and caps at 100', () => {
    const steps = [{ ...base, district: '' }, base, { ...base, skills: ['a'] }, { ...base, skills: ['a', 'b', 'c'] },
      { ...base, skills: ['a', 'b', 'c'], interests: ['health'] }, { ...base, skills: ['a', 'b', 'c'], interests: ['health'], available_slots: ['sat_morning'] },
      { ...base, skills: ['a', 'b', 'c'], interests: ['health'], available_slots: ['sat_morning', 'sun_morning'] }]
    const scores = steps.map(strengthScore)
    expect(scores).toEqual([...scores].sort((a, b) => a - b))
    expect(scores[0]).toBe(0)
    expect(scores.at(-1)).toBe(100)
    expect(strengthScore({ ...base, skills: ['a', 'b', 'c', 'd', 'e'] })).toBe(strengthScore({ ...base, skills: ['a', 'b', 'c'] }))
  })
})

describe('withSuggestion', () => {
  it('adds a slot, interest or skill once and never mutates', () => {
    const p = withSuggestion(base, 'slot', 'sun_morning')
    expect(p.available_slots).toEqual(['sun_morning'])
    expect(base.available_slots).toEqual([])
    expect(withSuggestion(p, 'slot', 'sun_morning')).toBe(p)
    expect(withSuggestion(base, 'interest', 'health').interests).toEqual(['health'])
    expect(withSuggestion(base, 'skill', 'first_aid').skills).toEqual(['first_aid'])
  })
})

describe('profileKey', () => {
  it('ignores order and tracks language', () => {
    expect(profileKey({ ...base, skills: ['a', 'b'] }, 'en')).toBe(profileKey({ ...base, skills: ['b', 'a'] }, 'en'))
    expect(profileKey(base, 'en')).not.toBe(profileKey(base, 'hi'))
  })
})
