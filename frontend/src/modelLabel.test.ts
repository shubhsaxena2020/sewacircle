import { describe, expect, it } from 'vitest'
import { modelLabel } from './modelLabel'

describe('modelLabel', () => {
  it('drops the gateway route and spells out a Claude id', () => {
    expect(modelLabel('cc/claude-sonnet-5-5')).toBe('Claude Sonnet 5.5')
    expect(modelLabel('claude-opus-5')).toBe('Claude Opus 5')
  })
  it('leaves other ids as given (minus a route prefix)', () => {
    expect(modelLabel('gpt-5.1-mini')).toBe('gpt-5.1-mini')
    expect(modelLabel('openai/gpt-5.1')).toBe('gpt-5.1')
    expect(modelLabel('mock')).toBe('mock')
  })
  it('is empty for no model', () => {
    expect(modelLabel(null)).toBe('')
    expect(modelLabel(undefined)).toBe('')
  })
})
