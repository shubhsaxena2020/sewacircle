import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aiAfterCoach, aiAfterScore, recordResult, T, newAttempt, type IScore } from './interviewLogic'
import type { Opportunity } from './portalTypes'
import { copy, tr } from './i18n'

const OPP = { id: 'o1', title: 'Data intern', summary: 'Tidy sheets for a camp. Report weekly.', skills_required: ['excel'], mode: 'remote', type: 'internship' } as unknown as Opportunity
const CTX = { opp: OPP, held: false, profile: { youth_id: 'y1' } as never, entries: [] }
const ANSWER = 'Last year our camp had 120 families and I made an Excel sheet, so we finished in 2 days.'

beforeEach(() => { vi.stubGlobal('location', { search: '?mock=1', pathname: '/' }); vi.stubGlobal('localStorage', { getItem: () => null }); vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }) })
afterEach(() => { vi.unstubAllGlobals() })
const loadMock = async () => (await import('./mockInterview')).mockInterview

describe('interview score, two phases (UI state)', () => {
  it('shows the pending line only when phase 1 says the coach was asked', () => {
    expect(aiAfterScore({ ai_pending: true })).toBe('pending')
    expect(aiAfterScore({ ai_pending: false })).toBe('idle')
    expect(aiAfterScore({})).toBe('idle')
  })
  it('merges the coach only when the model really answered; otherwise says it did not', () => {
    expect(aiAfterCoach({ feedback_by: 'rules+ai' })).toEqual({ tip: 'idle', merge: true })
    expect(aiAfterCoach({ feedback_by: 'rules' })).toEqual({ tip: 'none', merge: false })
    expect(aiAfterCoach(null)).toEqual({ tip: 'none', merge: false })          // the follow-up request failed
  })
  it('keeps the rules score when the coach result is merged in, and takes the label from ai_source', () => {
    const rules = { score: 44, band: 'getting_there' as const, tips: [{ en: 'rule tip', hi: 'नियम सुझाव' }] }
    let a = recordResult([newAttempt(1)], 'q1', ANSWER, rules)
    expect(a[0].results.q1.comment).toBeNull()
    expect(a[0].results.q1.ai_source).toBeUndefined()
    a = recordResult(a, 'q1', ANSWER, { ...rules, tips: [{ en: 'coach tip', hi: 'कोच सुझाव' }], comment: { en: 'Good', hi: 'अच्छा' }, ai_source: 'saved' })
    expect(a[0].results.q1.score).toBe(44)
    expect(a[0].results.q1.tips[0].en).toBe('coach tip')
    expect(a[0].results.q1.ai_source).toBe('saved')
  })
  it('has English and Hindi text for the pending and did-not-answer lines', () => {
    for (const k of ['aiWait', 'aiNone'] as const) {
      expect(T.en[k].length).toBeGreaterThan(10)
      expect(T.hi[k]).toMatch(/[ऀ-ॿ]/)
    }
    expect(T.en.aiWait).toMatch(/coming/)
  })
})

describe('mock interview (?mock=1) follows the same two phases and never invents an AI answer', () => {
  it('phase 1 is the rules score with ai_pending, phase 2 is rules-labelled', async () => {
    const mockInterview = await loadMock()
    const fast = mockInterview('/portal/interview/score', { youth_id: 'y1', opportunity_id: 'o1', question_id: 'q-motivation', answer: ANSWER, defer_ai: true }, CTX) as IScore
    expect(fast.ai_pending).toBe(true)
    expect(fast.feedback_by).toBe('rules')
    expect(fast.rubric.length).toBe(4)
    const second = mockInterview('/portal/interview/score', { youth_id: 'y1', opportunity_id: 'o1', question_id: 'q-motivation', answer: ANSWER }, CTX) as IScore
    expect(second.score).toBe(fast.score)
    expect(second.feedback_by).toBe('rules')
    expect(second.ai_pending).toBeUndefined()
    expect(second.comment).toBeNull()
  })
  it('an empty answer is not pending', async () => {
    const mockInterview = await loadMock()
    const r = mockInterview('/portal/interview/score', { youth_id: 'y1', opportunity_id: 'o1', question_id: 'q-motivation', answer: '  ', defer_ai: true }, CTX) as IScore
    expect(r.ai_pending).toBe(false)
  })
})

describe('mock routes', () => {
  it('the evidence preview is rules-marked and stores nothing', async () => {
    const { mockHandler } = await import('./mock')
    const prev = await mockHandler('POST', '/evidence/draft/preview', {}) as { drafted_by: string; status: string }[]
    expect(prev.length).toBe(3)
    expect(prev.every(c => c.drafted_by === 'human' && c.status === 'draft')).toBe(true)
    expect(await mockHandler('GET', '/evidence/cards', undefined)).toEqual([])
  })
  it('the real mock draft still lands after the preview', async () => {
    const { mockHandler } = await import('./mock')
    const cards = await mockHandler('POST', '/evidence/draft', {}) as { drafted_by: string }[]
    expect(cards.length).toBe(3)
    expect(cards.every(c => c.drafted_by === 'ai')).toBe(true)
  })
})

describe('evidence preview copy', () => {
  it('is honest in both languages: not saved, not confirmable, AI still writing', () => {
    expect(tr('en', 'draftPreviewNote')).toMatch(/not saved/)
    expect(copy.draftPreviewNote[1]).toMatch(/[ऀ-ॿ]/)
    expect(copy.draftPreviewTag[1]).toMatch(/[ऀ-ॿ]/)
  })
})
