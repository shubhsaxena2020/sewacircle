// Pure helpers for the apply loop (B2 timeline, B4 guard messages). No React, no network: unit-tested in applyLogic.test.ts.
export type TimelineEvent = { status: string; at: string; by_role: string; note: string }
export type StepKey = 'applied' | 'seen' | 'decision' | 'confirmed' | 'attended' | 'host_confirmed'
export type StepState = 'done' | 'current' | 'pending' | 'skipped' | 'negative'
export type TimelineStep = { key: StepKey; status: string; state: StepState; at?: string; note?: string }

const DECISIONS = ['in_crew', 'standby', 'not_needed']
const ORDER: [StepKey, string[]][] = [
  ['applied', ['applied']], ['seen', ['seen']], ['decision', DECISIONS], ['confirmed', ['confirmed']],
  ['attended', ['attended']], ['host_confirmed', ['host_confirmed']],
]

/** Turn an application's event list into the six display steps. A step is `done` when its event exists, `current` when it is next,
 *  `negative` for "not needed this time", and `skipped` for steps that can no longer happen (after not_needed or withdrawn). */
export function computeTimeline(events: TimelineEvent[], status: string): TimelineStep[] {
  const closed = status === 'withdrawn' || status === 'not_needed'
  let nextFound = false
  return ORDER.map(([key, statuses]) => {
    const ev = events.find(e => statuses.includes(e.status))
    if (ev) return { key, status: ev.status, state: ev.status === 'not_needed' ? 'negative' : 'done', at: ev.at, note: ev.note || undefined } as TimelineStep
    const fallback = key === 'decision' ? 'in_crew' : key
    if (closed) return { key, status: fallback, state: 'skipped' } as TimelineStep
    if (!nextFound) { nextFound = true; return { key, status: fallback, state: 'current' } as TimelineStep }
    return { key, status: fallback, state: 'pending' } as TimelineStep
  })
}

export const canWithdraw = (status: string) => !['attended', 'host_confirmed', 'withdrawn'].includes(status)
export const canConfirm = (status: string) => status === 'in_crew' || status === 'standby'
export const isActive = (status: string) => !['withdrawn', 'not_needed'].includes(status)

/** A demo identity kept in localStorage. NOT authentication: anyone who knows the id can act as that youth. */
export function getYouthId(): string {
  const key = 'sewa-youth-id'
  try {
    let id = localStorage.getItem(key)
    if (!id) { id = 'demo-' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); localStorage.setItem(key, id) }
    return id
  } catch { return 'demo-session-only' }
}
