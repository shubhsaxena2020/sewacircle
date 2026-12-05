import { describe, expect, it } from 'vitest'
import type { Profile, VoiceChip } from './portalTypes'
import { appendTranscript, unusedWords, defaultSpeechLang, getRecognitionCtor, keepGoodChips, mergeVoiceChips, micError, mockVoiceExtract, normalizeText, removeChip, selfReportedLabel, spanInText, transcriptFromResults, VOICE_L } from './voiceLogic'

const chip = (text: string, span: string, o: Partial<VoiceChip> = {}): VoiceChip => { const start = text.indexOf(span); return { kind: 'skill', value: span.toLowerCase(), span, start, end: start + span.length, ...o } }

describe('appendTranscript', () => {
  it('joins with one space, ignores empty speech', () => {
    expect(appendTranscript('', 'maine tuition padhaya')).toBe('maine tuition padhaya')
    expect(appendTranscript('I know Excel  ', ' and Tally ')).toBe('I know Excel and Tally')
    expect(appendTranscript('typed', '   ')).toBe('typed')
  })
})
describe('speech support', () => {
  it('finds the standard or the webkit constructor, else null (typing still works)', () => {
    class A {}
    expect(getRecognitionCtor({ SpeechRecognition: A })).toBe(A)
    expect(getRecognitionCtor({ webkitSpeechRecognition: A })).toBe(A)
    expect(getRecognitionCtor({})).toBeNull(); expect(getRecognitionCtor(undefined)).toBeNull()
  })
  it('splits settled and interim words', () => {
    const r = [{ isFinal: true, 0: { transcript: 'maine 2 saal' } }, { isFinal: true, 0: { transcript: 'tuition padhaya' } }, { isFinal: false, 0: { transcript: 'Excel aa' } }]
    expect(transcriptFromResults(r)).toEqual({ final: 'maine 2 saal tuition padhaya', interim: 'Excel aa' })
    expect(transcriptFromResults([])).toEqual({ final: '', interim: '' })
  })
  it('maps the error codes to what a youth can act on', () => {
    expect(micError('not-allowed')).toBe('denied'); expect(micError('service-not-allowed')).toBe('denied')
    expect(micError('no-speech')).toBe('none'); expect(micError('audio-capture')).toBe('none')
    expect(micError('network')).toBe('network'); expect(micError('aborted')).toBe('other'); expect(micError('')).toBe('other')
  })
  it('picks the speech language from the page language', () => { expect(defaultSpeechLang('hi')).toBe('hi-IN'); expect(defaultSpeechLang('en')).toBe('en-IN') })
})
describe('text normalisation', () => {
  it('NFC-folds the two encodings of a Devanagari nukta letter', () => {
    const a = 'पढ़ाया', b = 'पढ़ाया'
    expect(a.normalize('NFC') === b.normalize('NFC')).toBe(true); expect(normalizeText(b)).toBe(normalizeText(a))
  })
})
describe('span gate and removal', () => {
  const text = 'maine 2 saal tuition padhaya, Excel aata hai'
  it('keeps only chips whose span is literally at start..end', () => {
    const good = chip(text, 'Excel'), wrongPlace = { ...chip(text, 'Excel'), start: 3, end: 8 }, invented = { ...chip(text, 'Excel'), span: 'Python', end: 11 }
    expect(spanInText(text, good)).toBe(true)
    expect(keepGoodChips(text, [good, wrongPlace, invented])).toEqual([good])
    expect(spanInText(text, { ...good, span: '' })).toBe(false)
  })
  it('removes one chip by index and leaves the rest', () => {
    const cs = [chip(text, 'Excel'), chip(text, 'tuition'), chip(text, 'padhaya')]
    expect(removeChip(cs, 1).map(c => c.span)).toEqual(['Excel', 'padhaya']); expect(cs).toHaveLength(3)
    expect(removeChip([cs[0]], 0)).toEqual([])
  })
})
describe('strings', () => {
  it('Hindi has every key English has, and every chip kind', () => {
    expect(Object.keys(VOICE_L.hi).sort()).toEqual(Object.keys(VOICE_L.en).sort())
    expect(Object.keys(VOICE_L.hi.kind).sort()).toEqual(['education', 'experience', 'language', 'location', 'skill'])
    for (const k of Object.keys(VOICE_L.en) as (keyof typeof VOICE_L.en)[]) if (typeof VOICE_L.en[k] === 'string') expect(VOICE_L.hi[k]).not.toBe(VOICE_L.en[k])
  })
  it('labels self-reported facts, nothing else', () => {
    expect(selfReportedLabel({ source: 'voice' }, 'en')).toBe('self-reported (voice)')
    expect(selfReportedLabel({ source: 'typed' }, 'hi')).toContain('लिखकर')
    expect(selfReportedLabel({ source: null }, 'en')).toBeNull(); expect(selfReportedLabel({}, 'en')).toBeNull()
  })
})
describe('mock stand-in', () => {
  const text = 'maine 2 saal tuition padhaya, Excel aata hai, Kanpur mein rehta hoon'
  const profile: Profile = { youth_id: 'y', label: 'Youth 1', age: 19, district: 'Lucknow', lat: null, lon: null, education: 'class12', domicile_up: true, skills: [], interests: [], slots: [], target_roles: [], resume_lines: [], facts: [], guardian_consent: null }
  it('reads a few words and every span is literal', () => {
    const r = mockVoiceExtract(text)
    expect(r.source).toBe('rules')
    expect(r.chips.map(c => c.kind + ':' + c.value)).toEqual(expect.arrayContaining(['experience:tuition padhaya', 'skill:ms excel', 'location:Kanpur Nagar']))
    for (const c of r.chips) expect(text.slice(c.start, c.end)).toBe(c.span)
    expect(mockVoiceExtract('hello there').chips).toEqual([])
  })
  it('reads the Devanagari example the Hindi panel itself suggests, every span literal', () => {
    const hi = 'मैंने 2 साल ट्यूशन पढ़ाया, मुझे एक्सेल और टैली आता है, मैं लखनऊ में रहता हूँ'
    const r = mockVoiceExtract(hi, 'hi')
    expect(r.chips.map(c => c.kind + ':' + c.value)).toEqual(expect.arrayContaining(['skill:ms excel', 'skill:tally', 'skill:tutoring', 'location:Lucknow']))
    expect(r.chips.some(c => c.kind === 'experience' && c.duration === '2 साल')).toBe(true)
    for (const c of r.chips) expect(hi.slice(c.start, c.end)).toBe(c.span)
    expect(r.note).toContain('डेमो मोड')
    expect(mockVoiceExtract('मैं कानपुर देहात में रहता हूँ').chips.map(c => c.value)).toEqual(['Kanpur Dehat'])
  })
  it('merges only the chips given, as self-reported, never verified', () => {
    const chips = mockVoiceExtract(text).chips.filter(c => c.value !== 'ms excel')
    const p = mergeVoiceChips(profile, chips, 'voice')
    expect(p.facts.map(f => f.text)).toEqual(expect.arrayContaining(['tuition padhaya (2 saal)', 'tutoring']))
    expect(p.facts.some(f => /excel/i.test(f.text)) || p.skills.includes('ms excel')).toBe(false)
    expect(p.facts.every(f => f.source === 'voice' && f.verified === false && f.source_lines.length === 0 && !!f.quote)).toBe(true)
    expect(p.district).toBe('Kanpur Nagar'); expect(p.education).toBe('class12')
    expect(mergeVoiceChips(p, chips, 'typed').facts).toHaveLength(p.facts.length)           // twice adds nothing
    expect(profile.facts).toHaveLength(0)                                                  // the input is not mutated
  })
  it('education only goes up', () => {
    const c: VoiceChip = { kind: 'education', value: 'Class 10', canonical: 'class10', span: 'class 10', start: 0, end: 8 }
    expect(mergeVoiceChips(profile, [c], 'typed').education).toBe('class12')
    expect(mergeVoiceChips({ ...profile, education: 'none' }, [c], 'typed').education).toBe('class10')
  })
})

describe('unusedWords (the "Not used" line)', () => {
  const t = 'mujhe gaadi chalana aata hai aur main pilot hoon, Lucknow me, 2 saal'
  it('lists content words no chip covers and skips stop words, numbers and covered words', () => {
    const chips = [chip(t, 'gaadi chalana', { value: 'driving' }), chip(t, 'Lucknow me', { kind: 'location', value: 'Lucknow' })]
    expect(unusedWords(t, chips)).toEqual(['pilot'])
  })
  it('lists every word when nothing was read, once each, in the order said', () => {
    expect(unusedWords('main pilot hoon aur pilot bhi, Devanagari: मैं पायलट हूँ', [])).toEqual(['pilot', 'Devanagari', 'पायलट'])
  })
  it('is empty when every content word is covered, and caps the list', () => {
    const s = 'main nurse hoon'
    expect(unusedWords(s, [chip(s, 'nurse')])).toEqual([])
    expect(unusedWords('alpha beta gamma delta', [], 2)).toEqual(['alpha', 'beta'])
  })
  it('a chip that only overlaps part of a word still covers it', () => {
    const s = 'kaam karta hoon bazaar'
    expect(unusedWords(s, [{ start: 17, end: 20 }])).toEqual(['kaam'])
  })
})
