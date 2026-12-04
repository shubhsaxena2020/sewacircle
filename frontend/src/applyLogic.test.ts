import { describe, expect, it } from 'vitest'
import { canConfirm, canWithdraw, computeTimeline, isActive, type TimelineEvent } from './applyLogic'

const ev = (status: string, note = ''): TimelineEvent => ({ status, at: '2026-12-05T10:00:00+00:00', by_role: 'x', note })
const states = (events: TimelineEvent[], status: string) => computeTimeline(events, status).map(s => s.state)

describe('computeTimeline', () => {
  it('a fresh application is Applied, waiting for the organiser', () => {
    expect(states([ev('applied')], 'applied')).toEqual(['done', 'current', 'pending', 'pending', 'pending', 'pending'])
  })
  it('in crew makes Confirmed the current step', () => {
    const steps = computeTimeline([ev('applied'), ev('seen'), ev('in_crew')], 'in_crew')
    expect(steps.map(s => s.state)).toEqual(['done', 'done', 'done', 'current', 'pending', 'pending'])
    expect(steps[2].status).toBe('in_crew')
  })
  it('standby keeps its own label on the decision step', () => {
    expect(computeTimeline([ev('applied'), ev('seen'), ev('standby')], 'standby')[2].status).toBe('standby')
  })
  it('not needed is negative, carries the reason and closes the later steps', () => {
    const steps = computeTimeline([ev('applied'), ev('seen'), ev('not_needed', 'crew is full')], 'not_needed')
    expect(steps.map(s => s.state)).toEqual(['done', 'done', 'negative', 'skipped', 'skipped', 'skipped'])
    expect(steps[2].note).toBe('crew is full')
  })
  it('withdrawn skips everything not yet reached', () => {
    expect(states([ev('applied'), ev('withdrawn')], 'withdrawn')).toEqual(['done', 'skipped', 'skipped', 'skipped', 'skipped', 'skipped'])
  })
  it('a fully confirmed application has no current step', () => {
    const all = ['applied', 'seen', 'in_crew', 'confirmed', 'attended', 'host_confirmed'].map(s => ev(s))
    expect(states(all, 'host_confirmed')).toEqual(Array(6).fill('done'))
  })
})

describe('action guards', () => {
  it('withdraw is allowed only before attendance', () => {
    expect(['applied', 'seen', 'in_crew', 'standby', 'not_needed', 'confirmed'].every(canWithdraw)).toBe(true)
    expect(['attended', 'host_confirmed', 'withdrawn'].some(canWithdraw)).toBe(false)
  })
  it('confirm is allowed from in crew or standby only', () => {
    expect(canConfirm('in_crew') && canConfirm('standby')).toBe(true)
    expect(['applied', 'seen', 'not_needed', 'confirmed'].some(canConfirm)).toBe(false)
  })
  it('withdrawn and not needed applications are inactive', () => {
    expect(isActive('withdrawn') || isActive('not_needed')).toBe(false)
    expect(isActive('standby')).toBe(true)
  })
})
