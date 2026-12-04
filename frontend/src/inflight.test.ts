import { describe, expect, it, vi } from 'vitest'
import { dedupeInflight } from './inflight'

describe('dedupeInflight', () => {
  it('runs one call for two simultaneous requests with the same key', async () => {
    let resolve!: (v: string) => void
    const start = vi.fn(() => new Promise<string>(r => { resolve = r }))
    const a = dedupeInflight('k', start), b = dedupeInflight('k', start)
    resolve('ok')
    expect(await a).toBe('ok'); expect(await b).toBe('ok')
    expect(start).toHaveBeenCalledTimes(1)
  })
  it('keeps different keys apart and starts fresh after the call settles', async () => {
    const start = vi.fn(async () => 'x')
    await Promise.all([dedupeInflight('a', start), dedupeInflight('b', start)])
    expect(start).toHaveBeenCalledTimes(2)
    await dedupeInflight('a', start)
    expect(start).toHaveBeenCalledTimes(3)
  })
  it('does not cache a failure', async () => {
    const bad = vi.fn(async () => { throw new Error('boom') })
    await expect(dedupeInflight('f', bad)).rejects.toThrow('boom')
    const ok = vi.fn(async () => 'fine')
    expect(await dedupeInflight('f', ok)).toBe('fine')
  })
})
