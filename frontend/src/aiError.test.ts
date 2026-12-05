import { describe, expect, it } from 'vitest'
// a stand-in with the same shape as api.ts ApiError (that module reads window globals at import)
class ApiError extends Error { status: number; code?: string; technical?: string; constructor(status: number, message: string, code?: string, technical?: string) { super(message); this.status = status; this.code = code; this.technical = technical } }
import { aiOfflineView, isAiOffline } from './aiError'

const raw = 'model endpoint unreachable (http://127.0.0.1:9): [WinError 10061] actively refused'

describe('aiError', () => {
  it('recognises the three backend codes on a 502, and nothing else', () => {
    for (const code of ['model_unreachable', 'replay_cache_miss', 'llm_unavailable']) expect(isAiOffline(new ApiError(502, 'AI unavailable: x', code, 'x'))).toBe(true)
    expect(isAiOffline(new ApiError(502, 'bad gateway'))).toBe(false)
    expect(isAiOffline(new ApiError(409, 'x', 'model_unreachable'))).toBe(false)
    expect(isAiOffline(new ApiError(404, 'x', 'on_hold'))).toBe(false)
    expect(isAiOffline(new Error('model endpoint unreachable'))).toBe(false)
  })
  it('shows the friendly line in both languages and keeps the raw text out of it', () => {
    const e = new ApiError(502, 'AI unavailable: ' + raw, 'model_unreachable', raw)
    const en = aiOfflineView(e, 'en'), hi = aiOfflineView(e, 'hi')
    expect(en.text).toBe('AI is offline right now. Use a sample brief (saved answers) or enter roles manually.')
    expect(hi.text).toMatch(/AI अभी ऑफ़लाइन है/)
    for (const v of [en, hi]) { expect(v.text).not.toMatch(/WinError|127\.0\.0\.1|http/); expect(v.technical).toBe(raw) }
  })
  it('says "offline" only when the model did not answer; a reachable model with no usable roles gets its own line', () => {
    for (const code of ['model_unreachable', 'replay_cache_miss']) {
      const v = aiOfflineView(new ApiError(502, 'x', code, 'x'), 'en')
      expect(v.title).toBe('AI offline'); expect(v.text).toMatch(/^AI is offline right now\./)
    }
    const en = aiOfflineView(new ApiError(502, 'AI unavailable: model returned no roles', 'llm_unavailable', 'model returned no roles'), 'en')
    const hi = aiOfflineView(new ApiError(502, 'AI unavailable: model returned no roles', 'llm_unavailable', 'model returned no roles'), 'hi')
    expect(en.title).toBe('No AI roles')
    expect(en.text).toBe("AI couldn't produce roles for this brief. Use a sample brief or enter roles manually.")
    for (const v of [en, hi]) expect(`${v.title} ${v.text}`).not.toMatch(/offline|बंद/i)
  })
  it('falls back to the message when the server sent no technical text', () => {
    expect(aiOfflineView(new ApiError(502, 'AI unavailable: x', 'llm_unavailable'), 'en').technical).toBe('AI unavailable: x')
  })
})
