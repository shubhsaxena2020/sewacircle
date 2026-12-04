// Pure logic of the scheme eligibility checker: response types, grouping, the session-only answers and the Hindi/English strings.
// The real answer comes from POST /api/portal/schemes/check (backend/app/portal/schemes.py). evaluateAll below is the SAME rules in TypeScript,
// used only by mock mode (?mock=1) and by the unit tests; both read data/schemes.json, so the rules and the explanations cannot drift apart.
import type { Education } from './portalTypes'

export type Lang = 'en' | 'hi'
export type Verdict = 'eligible' | 'need_info' | 'not_eligible'
export type RuleStatus = 'pass' | 'fail' | 'unknown'
export const FIELDS = ['income_band', 'category', 'gender', 'student', 'bank_account'] as const
export type FieldKey = (typeof FIELDS)[number]
export type Declared = Partial<Record<FieldKey, string>>

export type RuleResult = { type: string; status: RuleStatus; text: string; confidence: 'high' | 'medium' | 'low'; approximate: boolean; note: string; needs: FieldKey | null }
export type SchemeResult = { id: string; name: string; kind: string; summary: string; verdict: Verdict; rules: RuleResult[]; missing_fields: FieldKey[]; documents: string[]; source_url: string; source_page: string; checked: boolean; checked_on: string; status_note: string | null }
export type Question = { field: FieldKey; label: string; options: { value: string; label: string }[]; needed_by: string[] }
export type SchemeCheck = { youth_id: string; lang: Lang; disclaimer: string; privacy: string; counts: Record<Verdict, number>; schemes: SchemeResult[]; questions: Question[]; stored: false }

export const VERDICTS: Verdict[] = ['eligible', 'need_info', 'not_eligible']

export const S = {
  en: {
    kicker: 'Schemes', title: 'Which government schemes might suit you?', sub: 'Your profile is checked against a few well-known skilling, apprenticeship, volunteering and self-employment schemes, rule by rule.',
    noProfile: 'Add your profile first so we can check the rules.', toProfile: 'Go to My profile', loading: 'Checking…', err: 'Could not check schemes:',
    groups: { eligible: 'Look eligible', need_info: 'Need more information', not_eligible: 'Not eligible' } as Record<Verdict, string>,
    groupHint: { eligible: 'Every rule we check is met.', need_info: 'No rule failed, but a fact is missing. Answer a question below to settle it.', not_eligible: 'At least one rule is not met.' } as Record<Verdict, string>,
    none: 'None right now.', rules: 'Rules checked', approx: 'approximate', docs: 'Keep these ready', site: 'Official website', unchecked: 'Some rules not confirmed on the official page', checkedOn: (d: string) => `Rules read on the official page, ${d}`, pageLink: 'Page read',
    askH: 'Tell us more (only if you want a firmer answer)', askSub: 'These answers stay on this page for this visit. They are not saved to your profile, not used for matching and not shared with organisers.',
    clear: 'Clear my answers', status: { pass: 'ok', fail: 'not met', unknown: 'check' } as Record<RuleStatus, string>, forScheme: (n: number) => `helps settle ${n} scheme${n === 1 ? '' : 's'}`,
    count: (n: number) => `${n}`,
  },
  hi: {
    kicker: 'योजनाएँ', title: 'कौन-सी सरकारी योजनाएँ आपके लिए हो सकती हैं?', sub: 'आपकी प्रोफ़ाइल को कौशल, प्रशिक्षुता, स्वयंसेवा और स्वरोज़गार की कुछ जानी-मानी योजनाओं के नियमों से, एक-एक नियम करके जाँचा जाता है।',
    noProfile: 'पहले अपनी प्रोफ़ाइल जोड़ें ताकि हम नियम जाँच सकें।', toProfile: 'मेरी प्रोफ़ाइल पर जाएँ', loading: 'जाँच हो रही है…', err: 'योजनाएँ नहीं जाँच सके:',
    groups: { eligible: 'पात्र लगते हैं', need_info: 'और जानकारी चाहिए', not_eligible: 'पात्र नहीं' } as Record<Verdict, string>,
    groupHint: { eligible: 'हमारे जाँचे गए सभी नियम पूरे हैं।', need_info: 'कोई नियम विफल नहीं हुआ, पर एक तथ्य नहीं पता। नीचे का सवाल भरकर तय करें।', not_eligible: 'कम से कम एक नियम पूरा नहीं है।' } as Record<Verdict, string>,
    none: 'अभी कोई नहीं।', rules: 'जाँचे गए नियम', approx: 'अनुमानित', docs: 'ये तैयार रखें', site: 'आधिकारिक वेबसाइट', unchecked: 'कुछ नियम आधिकारिक पेज पर पुष्ट नहीं हुए', checkedOn: (d: string) => `नियम आधिकारिक पेज पर पढ़े गए, ${d}`, pageLink: 'पढ़ा गया पेज',
    askH: 'थोड़ा और बताइए (केवल यदि पक्का उत्तर चाहिए)', askSub: 'ये उत्तर इस विज़िट में इसी पेज पर रहते हैं। ये आपकी प्रोफ़ाइल में सहेजे नहीं जाते, मैचिंग में इस्तेमाल नहीं होते और आयोजकों को नहीं दिखते।',
    clear: 'मेरे उत्तर हटाएँ', status: { pass: 'ठीक', fail: 'पूरा नहीं', unknown: 'जाँचें' } as Record<RuleStatus, string>, forScheme: (n: number) => `${n} योजना तय करने में मदद`,
    count: (n: number) => `${n}`,
  },
}

export const groupSchemes = (list: SchemeResult[]): Record<Verdict, SchemeResult[]> =>
  ({ eligible: list.filter(s => s.verdict === 'eligible'), need_info: list.filter(s => s.verdict === 'need_info'), not_eligible: list.filter(s => s.verdict === 'not_eligible') })

/** Choosing the same option again clears it; the answers are only ever held in the page. */
export const setAnswer = (d: Declared, field: FieldKey, value: string): Declared => {
  const next = { ...d }
  if (next[field] === value) delete next[field]; else next[field] = value
  return next
}
export const cleanDeclared = (d: Declared): Declared => Object.fromEntries(Object.entries(d).filter(([k, v]) => (FIELDS as readonly string[]).includes(k) && v)) as Declared

// ---- the same rules in TypeScript (mock mode and unit tests) ----
type L2 = { en: string; hi: string }
type Opt = { value: string; en: string; hi: string }
export type SchemeRule = { type: string; confidence: 'high' | 'medium' | 'low'; checked?: boolean; note?: string; min?: number; max?: number; level?: string; state?: string; districts?: string[]; band?: string; categories?: string[]; or_gender?: string; required?: string | boolean }
export type SchemeData = {
  disclaimer: L2; privacy: L2; education: Record<string, L2>
  fields: Record<FieldKey, { label: L2; options: Opt[] }>
  templates: Record<string, Record<string, L2>>
  schemes: { id: string; name: L2; kind: string; summary: L2; documents: { en: string[]; hi: string[] }; source_url: string; source_page: string; checked: boolean; checked_on: string; status_note?: L2; rules: SchemeRule[] }[]
}
export type SchemeProfile = { youth_id: string; age: number; district: string; education: Education; domicile_up: boolean }
const EDU: Education[] = ['none', 'class10', 'class12', 'ug_student', 'graduate']
const fill = (s: string, v: Record<string, string | number | undefined>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))

export function evaluateRule(data: SchemeData, rule: SchemeRule, p: SchemeProfile, d: Declared, lang: Lang): RuleResult {
  const tpl = data.templates[rule.type]
  const label = (field: FieldKey, value: string | undefined) => data.fields[field].options.find(o => o.value === value)?.[lang] ?? ''
  let status: RuleStatus, needs: FieldKey | null = null
  const rec = (st: RuleStatus, tx: string): RuleResult => ({ type: rule.type, status: st, text: tx, confidence: rule.confidence, approximate: rule.confidence !== 'high', note: rule.note ?? '', needs })
  switch (rule.type) {
    case 'age_range': {
      const lo = rule.min, hi = rule.max
      status = (lo === undefined || p.age >= lo) && (hi === undefined || p.age <= hi) ? 'pass' : 'fail'
      if (lo !== undefined && hi !== undefined) return rec(status, fill(tpl[status][lang], { age: p.age, range: fill(tpl.range_both[lang], { min: lo, max: hi }) }))
      return rec(status, fill(tpl[`${status}_${lo !== undefined ? 'min' : 'max'}`][lang], { age: p.age, min: lo, max: hi })) // open ended: "meets the minimum of 14"
    }
    case 'education_min': {
      status = EDU.indexOf(p.education) >= EDU.indexOf(rule.level as Education) ? 'pass' : 'fail'
      return rec(status, fill(tpl[status][lang], { need: data.education[rule.level as string][lang], have: data.education[p.education][lang] }))
    }
    case 'domicile': status = p.domicile_up ? 'pass' : 'fail'; return rec(status, fill(tpl[status][lang], { state: lang === 'hi' && rule.state === 'Uttar Pradesh' ? 'उत्तर प्रदेश' : rule.state }))
    case 'district_in': {
      const dist = p.district.trim()
      status = !dist ? 'unknown' : (rule.districts ?? []).some(x => x.toLowerCase() === dist.toLowerCase()) ? 'pass' : 'fail'
      return rec(status, fill(tpl[status][lang], { list: (rule.districts ?? []).join(', '), district: dist }))
    }
    case 'income_max': {
      const bands = data.fields.income_band.options.map(o => o.value), have = d.income_band
      const limit = label('income_band', rule.band)
      if (!have || !bands.includes(have)) { needs = 'income_band'; return rec('unknown', fill(tpl.unknown[lang], { limit })) }
      status = bands.indexOf(have) <= bands.indexOf(rule.band as string) ? 'pass' : 'fail'
      return rec(status, fill(tpl[status][lang], { limit, have: label('income_band', have) }))
    }
    case 'category_in': {
      const cats = rule.categories ?? [], g = rule.or_gender, cat = d.category, gender = d.gender
      const list = [...cats.map(c => label('category', c)), ...(g ? [tpl.or_women[lang]] : [])].join(', ')
      if ((cat && cats.includes(cat)) || (g && gender === g)) { status = 'pass' }
      else if (cat && (!g || gender)) { status = 'fail' }
      else { needs = cat ? 'gender' : 'category'; return rec('unknown', fill(tpl.unknown[lang], { list })) }
      const have = !(cat && cats.includes(cat)) && g && gender === g ? label('gender', gender) : label('category', cat)
      return rec(status, fill(tpl[status][lang], { list, have }))
    }
    case 'student_status': {
      const wantStudent = rule.required === 'student'
      const s = d.student === 'yes' ? true : d.student === 'no' ? false : p.education === 'ug_student' ? true : null
      if (s === null) { needs = 'student'; return rec('unknown', tpl['unknown_' + rule.required][lang]) }
      status = s === wantStudent ? 'pass' : 'fail'
      return rec(status, tpl[`${status}_${rule.required}`][lang])
    }
    default: {
      const have = d.bank_account
      if (have !== 'yes' && have !== 'no') { needs = 'bank_account'; return rec('unknown', tpl.unknown[lang]) }
      status = have === 'yes' ? 'pass' : 'fail'
      return rec(status, tpl[status][lang])
    }
  }
}

const ruleFields = (r: SchemeRule): FieldKey[] =>
  r.type === 'income_max' ? ['income_band'] : r.type === 'category_in' ? (r.or_gender ? ['category', 'gender'] : ['category']) : r.type === 'student_status' ? ['student'] : r.type === 'bank_account' ? ['bank_account'] : []

export function evaluateAll(data: SchemeData, p: SchemeProfile, declared: Declared, lang: Lang): SchemeCheck {
  const d = cleanDeclared(declared)
  const schemes: SchemeResult[] = data.schemes.map(s => {
    const rules = s.rules.map(r => evaluateRule(data, r, p, d, lang))
    const verdict: Verdict = rules.some(r => r.status === 'fail') ? 'not_eligible' : rules.some(r => r.status === 'unknown') ? 'need_info' : 'eligible'
    const missing = verdict !== 'need_info' ? [] : FIELDS.filter(f => rules.some(r => r.needs === f))
    return { id: s.id, name: s.name[lang], kind: s.kind, summary: s.summary[lang], verdict, rules, missing_fields: missing, documents: [...s.documents[lang]], source_url: s.source_url, source_page: s.source_page, checked: s.checked, checked_on: s.checked_on, status_note: s.status_note?.[lang] ?? null }
  })
  // asked: a still-undecided scheme waits for it; answered fields stay listed (needed_by empty) so the answer can be changed or cleared
  const used = new Set(data.schemes.flatMap(s => s.rules.flatMap(ruleFields)))
  const questions: Question[] = FIELDS.filter(f => schemes.some(s => s.missing_fields.includes(f)) || (d[f] && used.has(f))).map(f =>
    ({ field: f, label: data.fields[f].label[lang], options: data.fields[f].options.map(o => ({ value: o.value, label: o[lang] })), needed_by: schemes.filter(s => s.missing_fields.includes(f)).map(s => s.id) }))
  const counts = Object.fromEntries(VERDICTS.map(v => [v, schemes.filter(s => s.verdict === v).length])) as Record<Verdict, number>
  return { youth_id: p.youth_id, lang, disclaimer: data.disclaimer[lang], privacy: data.privacy[lang], counts, schemes, questions, stored: false }
}
