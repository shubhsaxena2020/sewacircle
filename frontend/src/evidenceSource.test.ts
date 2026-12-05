import { describe, expect, it } from 'vitest'
import { draftAiSource } from './evidenceSource'

const c = (status: string, drafted_by: 'ai' | 'human', ai_source?: 'live' | 'saved' | 'rules' | null) => ({ status, drafted_by, ai_source }) as never

describe('draftAiSource', () => {
  it('labels a saved model answer as saved and a live call as live', () => {
    expect(draftAiSource([c('draft', 'ai', 'saved'), c('flagged', 'ai', 'saved')])).toBe('saved')
    expect(draftAiSource([c('draft', 'ai', 'live'), c('flagged', 'ai', 'live')])).toBe('live')
  })
  it('never calls a live answer saved when a batch holds both', () => {
    expect(draftAiSource([c('draft', 'ai', 'saved'), c('draft', 'ai', 'live')])).toBe('live')
  })
  it('shows no AI label for rules cards, decided cards, old cards without a source, or no cards', () => {
    expect(draftAiSource([c('draft', 'human', 'rules')])).toBeNull()
    expect(draftAiSource([c('confirmed', 'ai', 'saved')])).toBeNull()
    expect(draftAiSource([c('draft', 'ai', null), c('draft', 'ai')])).toBeNull()
    expect(draftAiSource([])).toBeNull()
  })
})
