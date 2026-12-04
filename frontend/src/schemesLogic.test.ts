import { describe, expect, it } from 'vitest'
import raw from '../../backend/app/portal/data/schemes.json'
import { cleanDeclared, evaluateAll, evaluateRule, groupSchemes, setAnswer, type SchemeData, type SchemeProfile, type SchemeRule } from './schemesLogic'

const data = raw as unknown as SchemeData
const me = (o: Partial<SchemeProfile> = {}): SchemeProfile => ({ youth_id: 'y', age: 19, district: 'Kanpur Dehat', education: 'class12', domicile_up: true, ...o })
const run = (rule: SchemeRule, p = me(), d = {}, lang: 'en' | 'hi' = 'en') => evaluateRule(data, rule, p, d, lang)
const scheme = (id: string) => data.schemes.find(s => s.id === id)!
const verdictOf = (id: string, p: SchemeProfile, d = {}) => evaluateAll({ ...data, schemes: [scheme(id)] }, p, d, 'en').schemes[0]

describe('data file', () => {
  it('every scheme has a read date and page, a checked flag that agrees with its rules, an https link and only known rule types', () => {
    expect(data.schemes.length).toBeGreaterThanOrEqual(8)
    for (const s of data.schemes) {
      expect(s.checked).toBe(s.rules.every(r => r.checked === true)); expect(s.checked_on).toBe('2026-12-05'); expect(s.source_page).toMatch(/^https:\/\//)
      expect(s.source_url).toMatch(/^https:\/\//); expect(s.name.hi).toBeTruthy()
      for (const r of s.rules) { expect(data.templates[r.type]).toBeTruthy(); expect(['high', 'medium', 'low']).toContain(r.confidence); expect(r.checked || r.confidence !== 'high').toBe(true) }
    }
    expect(data.schemes.filter(s => !s.checked).map(s => s.id)).toEqual(['nss-volunteering', 'up-skill-development-mission', 'up-cm-yuva', 'pm-mudra', 'ddu-gky'])
    expect(data.disclaimer.en).toBe('Simplified demo rules, not an official eligibility decision. Always confirm on the official site.')
    expect(data.disclaimer.hi).toMatch(/[ऀ-ॿ]/)
  })
})

describe('rule types', () => {
  it('age range, both ends and open ended', () => {
    const r: SchemeRule = { type: 'age_range', min: 15, max: 29, confidence: 'high' }
    expect([14, 15, 29, 30].map(age => run(r, me({ age })).status)).toEqual(['fail', 'pass', 'pass', 'fail'])
    expect(run(r, me({ age: 19 })).text).toBe('Age 19 is within 15 to 29: ok')
    expect(run({ type: 'age_range', min: 18, confidence: 'medium' }, me({ age: 17 })).status).toBe('fail')
    expect(run({ type: 'age_range', min: 18, confidence: 'medium' }, me({ age: 18 }), {}, 'hi').text).toContain('न्यूनतम सीमा 18 वर्ष पूरी करती है')
    expect(run({ type: 'age_range', min: 14, confidence: 'medium' }, me({ age: 19 })).text).toBe('Age 19 meets the minimum of 14: ok')
    expect(run({ type: 'age_range', min: 18, confidence: 'medium' }, me({ age: 17 })).text).toBe('Age 17 is below the minimum of 18: not met')
    expect(run({ type: 'age_range', max: 30, confidence: 'medium' }, me({ age: 31 })).text).toBe('Age 31 is above the maximum of 30: not met')
  })
  it('the age bounds are the ones read on the official pages (2026-12-05)', () => {
    const b = Object.fromEntries(data.schemes.map(s => [s.id, s.rules.filter(r => r.type === 'age_range').map(r => [r.min, r.max])[0]]))
    expect(b).toEqual({ 'naps-apprenticeship': [14, undefined], 'pmkvy-short-term': [15, 45], 'pm-internship': [18, 25], 'nss-volunteering': undefined, 'mybharat-nyks': [15, 29],
      'up-skill-development-mission': [14, 35], 'up-cm-yuva': [21, 40], 'pm-mudra': [18, undefined], 'standup-india': [18, undefined], 'ddu-gky': [15, 35] })
    expect(scheme('pm-internship').rules.find(r => r.type === 'income_max')!.band).toBe('8l_to_12l')
    expect(verdictOf('standup-india', me()).status_note).toContain('31.03.2025')
  })
  it('education minimum names what you have', () => {
    const r: SchemeRule = { type: 'education_min', level: 'class10', confidence: 'medium' }
    expect(['none', 'class10', 'graduate'].map(education => run(r, me({ education: education as SchemeProfile['education'] })).status)).toEqual(['fail', 'pass', 'pass'])
    expect(run(r, me({ education: 'class12' })).text).toBe('Needs Class 10: you have Class 12: ok')
  })
  it('domicile and district', () => {
    expect(run({ type: 'domicile', state: 'Uttar Pradesh', confidence: 'high' }, me({ domicile_up: false })).status).toBe('fail')
    expect(run({ type: 'domicile', state: 'Uttar Pradesh', confidence: 'high' }, me(), {}, 'hi').text).toContain('उत्तर प्रदेश')       // the state is named in Hindi on a Hindi screen
    const d: SchemeRule = { type: 'district_in', districts: ['Lucknow'], confidence: 'low' }
    expect([run(d, me({ district: 'lucknow' })).status, run(d, me({ district: 'Agra' })).status, run(d, me({ district: ' ' })).status]).toEqual(['pass', 'fail', 'unknown'])
  })
  it('income band: ordered bands, unknown when not given', () => {
    const r: SchemeRule = { type: 'income_max', band: '2_5l_to_8l', confidence: 'medium' }
    expect(['up_to_2_5l', '2_5l_to_8l', '8l_to_12l', 'above_12l'].map(income_band => run(r, me(), { income_band }).status)).toEqual(['pass', 'pass', 'fail', 'fail'])
    const u = run(r)
    expect(u.status).toBe('unknown'); expect(u.needs).toBe('income_band'); expect(u.text).toContain('not given yet')
  })
  it('category with the women alternative', () => {
    const r: SchemeRule = { type: 'category_in', categories: ['sc', 'st'], or_gender: 'female', confidence: 'medium' }
    expect(run(r, me(), { category: 'sc' }).status).toBe('pass')
    expect(run(r, me(), { gender: 'female' }).status).toBe('pass')
    expect(run(r, me(), { category: 'general', gender: 'male' }).status).toBe('fail')
    expect(run(r, me(), { category: 'general' })).toMatchObject({ status: 'unknown', needs: 'gender' })
    expect(run(r, me(), { gender: 'male' })).toMatchObject({ status: 'unknown', needs: 'category' })
    expect(run(r).status).toBe('unknown')
  })
  it('student status: own answer wins, an undergraduate course counts as studying', () => {
    const need: SchemeRule = { type: 'student_status', required: 'student', confidence: 'medium' }
    expect(run(need, me(), { student: 'yes' }).status).toBe('pass')
    expect(run(need, me(), { student: 'no' }).status).toBe('fail')
    expect(run(need)).toMatchObject({ status: 'unknown', needs: 'student' })
    expect(run(need, me({ education: 'ug_student' })).status).toBe('pass')
    expect(run(need, me({ education: 'ug_student' }), { student: 'no' }).status).toBe('fail')
    expect(run({ ...need, required: 'not_student' }, me(), { student: 'no' }).status).toBe('pass')
  })
  it('bank account', () => {
    const r: SchemeRule = { type: 'bank_account', required: true, confidence: 'medium' }
    expect([run(r, me(), { bank_account: 'yes' }).status, run(r, me(), { bank_account: 'no' }).status, run(r).status]).toEqual(['pass', 'fail', 'unknown'])
  })
})

describe('roll-up', () => {
  it('unknown facts mean need info, never not eligible', () => {
    const s = verdictOf('pm-internship', me({ age: 22 }))
    expect(s.verdict).toBe('need_info'); expect(s.rules.map(r => r.status)).toEqual(['pass', 'pass', 'unknown', 'unknown']); expect(s.missing_fields).toEqual(['income_band', 'student'])
  })
  it('one failed rule is not eligible and asks nothing more', () => {
    const s = verdictOf('pm-internship', me({ age: 30 }))
    expect(s.verdict).toBe('not_eligible'); expect(s.missing_fields).toEqual([])
  })
  it('answering the questions settles the verdict', () => {
    expect(verdictOf('pm-internship', me({ age: 22 }), { income_band: '2_5l_to_8l', student: 'no' }).verdict).toBe('eligible')
    expect(verdictOf('pm-internship', me({ age: 22 }), { income_band: 'above_12l', student: 'no' }).verdict).toBe('not_eligible')
    expect(verdictOf('pm-internship', me({ age: 22 }), { income_band: '8l_to_12l', student: 'no' }).verdict).toBe('eligible')
  })
  it('whole check: groups add up, questions only for undecided schemes, nothing is stored', () => {
    const out = evaluateAll(data, me(), {}, 'en')
    expect(out.stored).toBe(false)
    const g = groupSchemes(out.schemes)
    expect(g.eligible.length + g.need_info.length + g.not_eligible.length).toBe(data.schemes.length)
    expect(out.counts.need_info).toBe(g.need_info.length)
    for (const q of out.questions) for (const id of q.needed_by) expect(g.need_info.map(s => s.id)).toContain(id)
    const done = evaluateAll(data, me(), { bank_account: 'yes', student: 'no', income_band: 'up_to_2_5l', category: 'sc', gender: 'female' }, 'en')
    expect(done.counts.need_info).toBe(0); expect(done.questions.map(q => q.field)).toEqual(['income_band', 'category', 'gender', 'student', 'bank_account']); expect(done.questions.every(q => q.needed_by.length === 0)).toBe(true)
  })
  it('Hindi names, explanations and documents', () => {
    const s = evaluateAll(data, me(), {}, 'hi').schemes.find(x => x.id === 'mybharat-nyks')!
    expect(s.name).toMatch(/[ऀ-ॿ]/); expect(s.rules[0].text).toMatch(/[ऀ-ॿ]/); expect(s.documents[0]).toMatch(/[ऀ-ॿ]/)
  })
})

describe('session answers', () => {
  it('choosing an option sets it, choosing it again clears it, unknown keys and blanks are dropped', () => {
    const a = setAnswer({}, 'student', 'no')
    expect(a).toEqual({ student: 'no' }); expect(setAnswer(a, 'student', 'no')).toEqual({}); expect(setAnswer(a, 'student', 'yes')).toEqual({ student: 'yes' })
    expect(cleanDeclared({ student: 'no', income_band: '', religion: 'x' } as never)).toEqual({ student: 'no' })
  })
})
