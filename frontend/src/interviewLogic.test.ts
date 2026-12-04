import { describe, expect, it } from 'vitest'
import { appendTranscript, attemptAverage, bandOf, deltaFor, history, loadAttempts, MAX_ANSWER_CHARS, newAttempt, practiseAgain, practiseFrom, practiseLabel, practiseLink, progress, recordResult, saveAttempts, signed, speechLocaleFor, T } from './interviewLogic'

const s = (score: number) => ({ score, band: bandOf(score), tips: [{ en: 'tip', hi: 'सुझाव' }] })

describe('labels and links', () => {
  it('names the opportunity type in both languages', () => {
    expect(practiseLabel('internship', 'en')).toBe('Practise for this internship')
    expect(practiseLabel('internship', 'hi')).toBe('इस इंटर्नशिप के लिए अभ्यास करें')
    expect(practiseLabel('volunteer_drive', 'en')).toBe('Practise for this volunteer drive')
    expect(practiseLabel('mystery', 'en')).toBe('Practise for this opportunity')
  })
  it('round-trips the opportunity id through the Pathway link', () => {
    expect(practiseLink('opp-intern-data')).toBe('/pathway?practise=opp-intern-data')
    expect(practiseFrom('?practise=opp-intern-data')).toBe('opp-intern-data')
    expect(practiseFrom(practiseLink('a b&c').split('?')[1])).toBe('a b&c')                    // no leading "?" is still parsed
    expect(practiseFrom('?practise=a%20b%26c')).toBe('a b&c')
    expect(practiseFrom('')).toBeNull()
  })
})

describe('bands', () => {
  it('follow the backend cut-offs', () => { expect(bandOf(0)).toBe('needs_work'); expect(bandOf(39)).toBe('needs_work'); expect(bandOf(40)).toBe('getting_there'); expect(bandOf(69)).toBe('getting_there'); expect(bandOf(70)).toBe('strong') })
})

describe('speech helpers', () => {
  it('picks the recognition locale from the language', () => { expect(speechLocaleFor('en')).toBe('en-IN'); expect(speechLocaleFor('hi')).toBe('hi-IN') })
  it('appends a transcript to typed text with one space and no doubles', () => {
    expect(appendTranscript('', '  hello   there ')).toBe('hello there')
    expect(appendTranscript('I used Excel. ', 'and made a sheet')).toBe('I used Excel. and made a sheet')
    expect(appendTranscript('typed', '   ')).toBe('typed')
    expect(appendTranscript('मैंने', 'एक्सेल  बनाई')).toBe('मैंने एक्सेल बनाई')
  })
  it('never exceeds the answer limit', () => { expect(appendTranscript('a'.repeat(MAX_ANSWER_CHARS - 2), 'bbbbbb').length).toBe(MAX_ANSWER_CHARS) })
})

describe('attempts and improvement', () => {
  it('records a result into the current attempt only', () => {
    let a = [newAttempt(1)]
    a = recordResult(a, 'q1', 'weak', s(30))
    expect(a[0].results.q1.score).toBe(30); expect(a[0].results.q1.answer).toBe('weak'); expect(a).toHaveLength(1)
  })
  it('"practise again" keeps history, opens attempt 2 and ignores a click on an empty attempt', () => {
    let a = [newAttempt(1)]
    expect(practiseAgain(a)).toBe(a)                                                           // nothing scored yet: no empty attempts pile up
    a = recordResult(a, 'q1', 'weak', s(30))
    a = practiseAgain(a)
    expect(a.map(x => x.n)).toEqual([1, 2]); expect(Object.keys(a[1].results)).toEqual([]); expect(a[0].results.q1.score).toBe(30)
    a = recordResult(a, 'q1', 'strong answer', s(80))
    expect(history(a, 'q1')).toEqual([{ n: 1, score: 30 }, { n: 2, score: 80 }])
    expect(deltaFor(a, 'q1')).toBe(50); expect(deltaFor(a, 'q2')).toBeNull()
  })
  it('re-scoring inside one attempt replaces that question, not the history', () => {
    let a = recordResult([newAttempt(1)], 'q1', 'x', s(20))
    a = recordResult(a, 'q1', 'xx', s(25))
    expect(history(a, 'q1')).toEqual([{ n: 1, score: 25 }])
  })
  it('averages per attempt and reports the change from first to last', () => {
    let a = recordResult([newAttempt(1)], 'q1', 'a', s(20)); a = recordResult(a, 'q2', 'a', s(40))
    expect(attemptAverage(a[0])).toBe(30); expect(attemptAverage(newAttempt(2))).toBeNull()
    a = practiseAgain(a); a = recordResult(a, 'q1', 'b', s(70)); a = recordResult(a, 'q2', 'b', s(90))
    expect(progress(a)).toEqual({ points: [{ n: 1, avg: 30 }, { n: 2, avg: 80 }], change: 50 })
    expect(progress([newAttempt(1)])).toEqual({ points: [], change: null })
  })
  it('writes signed deltas with a real minus', () => { expect(signed(5)).toBe('+5'); expect(signed(-5)).toBe('−5'); expect(signed(0)).toBe('0') })
})

describe('session storage', () => {
  it('round-trips and survives a broken store', () => {
    const mem: Record<string, string> = {}
    const store = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v } }
    expect(loadAttempts('y', 'o', store)).toEqual([newAttempt(1)])
    const a = recordResult([newAttempt(1)], 'q1', 'x', s(55))
    saveAttempts('y', 'o', a, store)
    expect(loadAttempts('y', 'o', store)).toEqual(a); expect(loadAttempts('y', 'other', store)).toEqual([newAttempt(1)])
    expect(loadAttempts('y', 'o', { getItem: () => '{not json' })).toEqual([newAttempt(1)])
    expect(() => saveAttempts('y', 'o', a, { setItem: () => { throw new Error('full') } })).not.toThrow()
  })
})

describe('strings', () => {
  it('have the same keys in English and Hindi, and say that practice is private', () => {
    expect(Object.keys(T.hi).sort()).toEqual(Object.keys(T.en).sort())
    expect(T.en.private).toMatch(/private/i); expect(T.hi.private).toContain('केवल आपके लिए')
  })
})

describe('live vs saved AI answers', () => {
  it('keeps ai_source on a recorded result and has saved wording in both languages', () => {
    const a = recordResult([], 'q1', 'my answer', { score: 50, band: 'getting_there', tips: [], comment: { en: 'ok', hi: 'ठीक' }, ai_source: 'saved' })
    expect(a[0].results.q1.ai_source).toBe('saved')
    expect(T.en.aiSaved).toMatch(/saved earlier/); expect(T.en.fromModelSaved).toMatch(/saved earlier/)
    expect(T.hi.aiSaved).toContain('सहेजे'); expect(T.hi.fromModelSaved).toContain('सहेजे')
  })
})
