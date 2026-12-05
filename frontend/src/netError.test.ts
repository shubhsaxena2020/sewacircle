import { describe, expect, it } from 'vitest'
// a stand-in with the same shape as api.ts ApiError (that module reads window globals at import)
class ApiError extends Error { status: number; code?: string; constructor(status: number, message: string, code?: string) { super(message); this.status = status; this.code = code } }
import { ageOk, errorText, isNetworkError, unreachableText } from './netError'

describe('errorText (red-team B6)', () => {
  it('replaces a fetch network failure with the friendly line', () => {
    const e = new TypeError('Failed to fetch')
    expect(isNetworkError(e)).toBe(true)
    expect(errorText(e, 'Cannot reach the server')).toBe('Cannot reach the server')
  })
  it('keeps the API message for an HTTP error', () => {
    const e = new ApiError(409, 'Crew gate: host check missing', 'crew_gate')
    expect(isNetworkError(e)).toBe(false)
    expect(errorText(e, 'Cannot reach the server')).toBe('Crew gate: host check missing')
  })
})

describe('ageOk (red-team B8)', () => {
  it.each([16, 19, 14, 35])('accepts %i', a => expect(ageOk(a)).toBe(true))
  it.each([-5, 0, 13, 36, 200, 19.5, Number.NaN])('rejects %s', a => expect(ageOk(a)).toBe(false))
})

describe('unreachableText (red-team 3)', () => {
  it('is friendly, never the raw fetch error, in both languages', () => {
    const store: Record<string, string> = {}
    ;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => store[k] ?? null }
    expect(unreachableText()).toMatch(/Cannot reach/)
    store['sewa-lang'] = 'hi'
    expect(unreachableText()).toMatch(/बैकएंड/)
    expect(unreachableText()).not.toMatch(/Failed to fetch/)
  })
})
