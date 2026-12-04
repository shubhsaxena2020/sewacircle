import { describe, expect, it } from 'vitest'
import { debounce, headline, isEmptyAsk, signed, snapHours, toggleSkill, W } from './whatifLogic'

describe('signed numbers', () => {
  it('shows a plus, a true minus and a bare zero', () => {
    expect(signed(3)).toBe('+3'); expect(signed(-2)).toBe('\u22122'); expect(signed(0)).toBe('0'); expect(signed(-0.04)).toBe('0')
    expect(signed(6)).toBe('+6'); expect(signed(2.5)).toBe('+2.5'); expect(signed(6.04)).toBe('+6')
  })
})
describe('hours slider', () => {
  it('snaps to steps of 2 within 0 to 24', () => {
    expect(snapHours(7)).toBe(8); expect(snapHours(8)).toBe(8); expect(snapHours(-4)).toBe(0); expect(snapHours(99)).toBe(24); expect(snapHours(Number.NaN)).toBe(0)
  })
})
describe('headline', () => {
  const d = (opens: number, avg: number) => ({ delta: { open: opens, unlocked: opens, newly_strong: 0, opens, avg_top10: avg } })
  it('English: opens and average, singular and plural', () => {
    expect(headline(d(3, 6), 'en')).toBe('+3 open opportunities · average match +6 points')
    expect(headline(d(1, 0.5), 'en')).toBe('+1 open opportunity · average match +0.5 points')
    expect(headline(d(0, 0), 'en')).toBe('0 open opportunities · average match 0 points')
  })
  it('Hindi: Devanagari text with the same numbers', () => {
    const h = headline(d(3, 6), 'hi')
    expect(h).toBe('+3 अवसर खुलेंगे · औसत मेल +6 अंक')
    expect(h).toMatch(/[\u0900-\u097F]/)
  })
})
describe('ask state', () => {
  it('an empty ask (no skill, no hours) shows the prompt, anything else runs', () => {
    expect(isEmptyAsk([], 0)).toBe(true); expect(isEmptyAsk(['ms excel'], 0)).toBe(false); expect(isEmptyAsk([], 2)).toBe(false)
  })
  it('toggles skills in order and caps at 5', () => {
    expect(toggleSkill(['a'], 'b')).toEqual(['a', 'b']); expect(toggleSkill(['a', 'b'], 'a')).toEqual(['b'])
    expect(toggleSkill(['a', 'b', 'c', 'd', 'e'], 'f')).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
})
describe('debounce', () => {
  function fakeTimers() {
    let now = 0, nextId = 1
    const pending = new Map<number, { at: number; f: () => void }>()
    return {
      timers: { set: (f: () => void, ms: number) => { const id = nextId++; pending.set(id, { at: now + ms, f }); return id }, clear: (h: unknown) => { pending.delete(h as number) } },
      advance(ms: number) { now += ms; for (const [id, p] of [...pending]) if (p.at <= now) { pending.delete(id); p.f() } },
    }
  }
  it('fires once with the last arguments after the quiet period', () => {
    const ft = fakeTimers(), calls: number[] = []
    const run = debounce((n: number) => calls.push(n), 150, ft.timers)
    run(1); ft.advance(100); run(2); ft.advance(100); run(3)
    expect(calls).toEqual([])
    ft.advance(149); expect(calls).toEqual([])
    ft.advance(1); expect(calls).toEqual([3])
    ft.advance(1000); expect(calls).toEqual([3])
  })
  it('cancel drops the pending call', () => {
    const ft = fakeTimers(), calls: number[] = []
    const run = debounce((n: number) => calls.push(n), 150, ft.timers)
    run(1); run.cancel(); ft.advance(500)
    expect(calls).toEqual([])
  })
})
describe('Hindi strings', () => {
  it('every English panel string has a Hindi twin with Devanagari', () => {
    expect(Object.keys(W.hi).sort()).toEqual(Object.keys(W.en).sort())
    for (const [k, v] of Object.entries(W.hi)) {
      const s = typeof v === 'function' ? (v as (n: number) => string)(3) : v
      expect(s, k).toMatch(/[\u0900-\u097F]/)
    }
  })
  it('contains no test or placeholder words', () => {
    const all = [...Object.values(W.en), ...Object.values(W.hi)].map(v => (typeof v === 'function' ? (v as (n: number) => string)(3) : v)).join(' ')
    expect(all).not.toMatch(/\b(e2e|test|dummy|foo|zed|lorem)\b/i)
  })
})
