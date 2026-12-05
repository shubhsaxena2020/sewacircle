import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AI_WAITING, aiBlockedLabel, type IQuestions, type IScore } from './interviewLogic'
import type { Opportunity } from './portalTypes'

const OPP = { id: 'o1', title: 'Data intern', summary: 'Tidy sheets for a camp. Report weekly.', skills_required: ['excel'], mode: 'remote', type: 'internship' } as unknown as Opportunity
const ctx = (profile: object) => ({ opp: OPP, held: false, profile: { youth_id: 'y1', ...profile } as never, entries: [] })
const ANSWER = 'Last year our camp had 120 families and I made an Excel sheet, so we finished in 2 days.'

beforeEach(() => { vi.stubGlobal('location', { search: '?mock=1', pathname: '/' }); vi.stubGlobal('localStorage', { getItem: () => null }); vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }) })
afterEach(() => { vi.unstubAllGlobals() })

describe('waiting for guardian consent', () => {
  it('has the English label and a Hindi one, and shows nothing when the model may be used', () => {
    expect(aiBlockedLabel(AI_WAITING, 'en')).toBe('waiting for guardian consent')
    expect(aiBlockedLabel(AI_WAITING, 'hi')).toMatch(/[ऀ-ॿ]/)
    expect(aiBlockedLabel(null, 'en')).toBeNull()
    expect(aiBlockedLabel(undefined, 'hi')).toBeNull()
  })
  it('mock: an under-18 without consent is blocked, with the rules score kept and no AI wait', async () => {
    const { mockInterview } = await import('./mockInterview')
    const q = mockInterview('/portal/interview/questions', { youth_id: 'y1' }, ctx({ age: 16, guardian_consent: null })) as IQuestions
    expect(q.ai_blocked).toEqual(AI_WAITING)
    for (const defer_ai of [true, false]) {
      const s = mockInterview('/portal/interview/score', { youth_id: 'y1', opportunity_id: 'o1', question_id: 'q-motivation', answer: ANSWER, defer_ai }, ctx({ age: 16, guardian_consent: false })) as IScore
      expect(s.ai_blocked).toEqual(AI_WAITING)
      expect(s.ai_pending).toBe(false)
      expect(s.ai_source).toBe('rules')
      expect(s.score).toBeGreaterThan(0)
    }
  })
  it('mock: consent granted, or an adult, is not blocked', async () => {
    const { mockInterview } = await import('./mockInterview')
    expect((mockInterview('/portal/interview/questions', { youth_id: 'y1' }, ctx({ age: 16, guardian_consent: true })) as IQuestions).ai_blocked).toBeNull()
    expect((mockInterview('/portal/interview/questions', { youth_id: 'y1' }, ctx({ age: 19 })) as IQuestions).ai_blocked).toBeNull()
    const s = mockInterview('/portal/interview/score', { youth_id: 'y1', opportunity_id: 'o1', question_id: 'q-motivation', answer: ANSWER, defer_ai: true }, ctx({ age: 19 })) as IScore
    expect(s.ai_pending).toBe(true)
    expect(s.ai_blocked).toBeUndefined()
  })
})
