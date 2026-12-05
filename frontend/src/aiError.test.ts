import { describe, expect, it, vi } from 'vitest'
// a stand-in with the same shape as api.ts ApiError (that module reads window globals at import)
class ApiError extends Error { status: number; code?: string; technical?: string; constructor(status: number, message: string, code?: string, technical?: string) { super(message); this.status = status; this.code = code; this.technical = technical } }
import { aiErrorMessage, aiOfflineView, isAiOffline } from './aiError'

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

describe('AI client timeout', () => {
  it('applies only to POSTs to the model routes', async () => {
    const { aiTimeoutMs, AI_TIMEOUT_MS } = await import('./aiError')
    for (const p of ['/extract-roles', '/evidence/draft', '/portal/profile/resume', '/portal/profile/voice/extract', '/portal/interview/questions/ai', '/portal/interview/score/ai']) expect(aiTimeoutMs('POST', p)).toBe(AI_TIMEOUT_MS)
    for (const p of ['/portal/opportunities', '/roster', '/portal/interview/questions', '/evidence/draft/preview', '/portal/profile/voice/confirm']) expect(aiTimeoutMs('POST', p)).toBe(0)
    expect(aiTimeoutMs('GET', '/portal/opportunities')).toBe(0)
  })
  it('turns a model that never answers into the friendly offline error after the limit, and leaves fast answers alone', async () => {
    const { withTimeout } = await import('./aiError')
    vi.useFakeTimers()
    try {
      const never = (signal?: AbortSignal) => new Promise<string>((_, rej) => signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))))
      const p = withTimeout(45000, never, () => new ApiError(502, 'AI unavailable: no answer', 'model_unreachable', 'client timeout'))
      const caught = p.catch(e => e)
      await vi.advanceTimersByTimeAsync(44999); let settled = false; caught.then(() => { settled = true }); await Promise.resolve(); expect(settled).toBe(false)
      await vi.advanceTimersByTimeAsync(2)
      const e = await caught
      expect(isAiOffline(e)).toBe(true)
      expect(await withTimeout(45000, async () => 'ok', () => new Error('late'))).toBe('ok')
      await expect(withTimeout(45000, async () => { throw new Error('real failure') }, () => new Error('timeout'))).rejects.toThrow('real failure')
    } finally { vi.useRealTimers() }
  })
})

describe('pages show the friendly offline text for a timed-out AI call', () => {
  const timedOut = new ApiError(502, 'AI unavailable: no answer within 45 s', 'model_unreachable', 'client timeout: no answer from the model within 45 s')
  it('Profile resume / VoicePanel: friendly en + hi text, never the raw English message', () => {
    expect(aiErrorMessage(timedOut, 'en', 'raw')).toBe('AI is offline right now. Use a sample brief (saved answers) or enter roles manually.')
    expect(aiErrorMessage(timedOut, 'hi', 'raw')).toMatch(/AI अभी ऑफ़लाइन है/)
    expect(aiErrorMessage(timedOut, 'en', 'raw')).not.toMatch(/45 s/)
  })
  it('keeps the current message for every other error', () => {
    expect(aiErrorMessage(new ApiError(409, 'Already applied'), 'en', 'Already applied')).toBe('Already applied')
    expect(aiErrorMessage(new TypeError('Failed to fetch'), 'en', 'server not reachable')).toBe('server not reachable')
  })
  it('Console draft: the view carries the friendly text and the raw text only as technical details', () => {
    const v = aiOfflineView(timedOut, 'en')
    expect(v.text).not.toMatch(/45 s/); expect(v.technical).toMatch(/client timeout/)
  })
})
