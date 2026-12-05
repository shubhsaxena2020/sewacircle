// Pure logic of the Pathway "What if..." panel: response types, number formatting, the debounce helper and the Hindi/English strings.
// Everything shown comes from POST /api/portal/whatif (or mockPortal in ?mock=1); nothing here scores anything.
import type { OppType } from './portalTypes'

export type Lang = 'en' | 'hi'
export const HOURS_MAX = 24
export const HOURS_STEP = 2
export const DEBOUNCE_MS = 150

export type WhatIfWay = { id: string; type: OppType; title: string; org_name: string; percent: number; free: boolean; why: string }
export type WhatIfSummary = { open: number; by_type: Record<string, number>; strong: number; avg_top10: number }
export type WhatIfResult = {
  youth_id: string; lang: Lang; as_of: string
  request: { add_skills: string[]; add_verified_hours: number; current_verified_hours: number }
  before: WhatIfSummary; after: WhatIfSummary
  delta: { open: number; unlocked: number; newly_strong: number; opens: number; avg_top10: number }
  unlocked: { id: string; type: OppType; title: string; org_name: string; was_locked: string; percent: number; strong: boolean }[]
  changed: { id: string; type: OppType; title: string; org_name: string; before: number; after: number; delta: number; crosses_strong: boolean; moved: { key: string; before: number; after: number; weight: number }[] }[]
  changed_total: number
  suggest: { skills: { skill: string; label: string; already_have: boolean; known: boolean; ways: WhatIfWay[] }[]; hours: WhatIfWay[] }
  rule: string; note: string
}
export type WhatIfChips = {
  youth_id: string; lang: Lang
  skills: { kind: 'skill'; skill: string; label: string; opens: number; total_gain: number }[]
  hours: { kind: 'hours'; add_verified_hours: number; opens: number; unlocked: number; avg_top10: number; reference_hours: number }
  current: WhatIfSummary; rule: string; note: string
}
export type SkillHit = { skill: string; label: string }

/** "+3", "-2" (true minus sign), "0". Decimals keep one place and drop a trailing .0. */
export function signed(n: number): string {
  const v = Math.round(n * 10) / 10
  if (v === 0) return '0'
  const s = Number.isInteger(v) ? String(Math.abs(v)) : Math.abs(v).toFixed(1)
  return (v > 0 ? '+' : '−') + s
}

/** The slider value as the backend accepts it: a multiple of 2 from 0 to 24. */
export const snapHours = (n: number) => Math.max(0, Math.min(HOURS_MAX, Math.round((Number.isFinite(n) ? n : 0) / HOURS_STEP) * HOURS_STEP))

export function headline(d: Pick<WhatIfResult, 'delta'>, lang: Lang): string {
  const o = d.delta.opens, a = d.delta.avg_top10
  return lang === 'hi'
    ? `${signed(o)} अवसर खुलेंगे · औसत मेल ${signed(a)} अंक`
    : `${signed(o)} open ${Math.abs(o) === 1 ? 'opportunity' : 'opportunities'} · average match ${signed(a)} points`
}

/** True when the request changes nothing (no skill, no hours): the panel then shows the prompt instead of a result. */
export const isEmptyAsk = (skills: string[], hours: number) => skills.length === 0 && hours <= 0

/** Trailing-edge debounce with cancel. The timer API is injectable so the test can drive it without real time. */
export function debounce<A extends unknown[]>(fn: (...a: A) => void, ms = DEBOUNCE_MS, timers: { set: (f: () => void, ms: number) => unknown; clear: (h: unknown) => void } = { set: (f, m) => setTimeout(f, m), clear: h => clearTimeout(h as number) }) {
  let handle: unknown = null
  const run = (...a: A) => { if (handle !== null) timers.clear(handle); handle = timers.set(() => { handle = null; fn(...a) }, ms) }
  run.cancel = () => { if (handle !== null) { timers.clear(handle); handle = null } }
  return run
}

/** Toggle a skill in the requested list, keeping order, at most 5 (the backend limit). */
export function toggleSkill(list: string[], skill: string, max = 5): string[] {
  return list.includes(skill) ? list.filter(s => s !== skill) : list.length >= max ? list : [...list, skill]
}

export const PART_NAME: Record<Lang, Record<string, string>> = {
  en: { skills: 'skills', schedule: 'start date', location: 'location', interests: 'interest', verified: 'verified record', availability: 'time', distance: 'distance' },
  hi: { skills: 'कौशल', schedule: 'शुरू होने की तारीख', location: 'स्थान', interests: 'रुचि', verified: 'सत्यापित रिकॉर्ड', availability: 'समय', distance: 'दूरी' },
}

export const W = {
  en: {
    kicker: 'What if', title: 'What if you learned something new?', sub: 'Pick a skill or add verified hours. We re-run the same match on a copy of your profile and show what would change. Nothing is saved.',
    chips: 'Try one', hoursChip: (n: number) => `+${n} verified hours`, opens: (n: number) => `${signed(n)} open`, skillBox: 'Add any skill', skillPh: 'e.g. Excel, Python, first aid', add: 'Add',
    hoursLabel: 'Extra verified hours', hoursHint: (cur: number) => `You have ${cur} now. Hours count only after a host confirms them.`, remove: 'Remove',
    prompt: 'Choose a skill or move the slider to see what would open up.', loading: 'Working it out…', err: 'Could not work this out.',
    unlockedH: 'Would unlock', changedH: 'Matches that would change', wasLocked: 'Locked now', none: 'Nothing new would open from this change.', noChange: 'No match would change.',
    getIt: 'Get it here', openCard: 'Open card', free: 'Free', alsoHave: 'You already have this skill.', noWay: 'No free workshop or drive on the platform builds this right now.',
    hoursWays: 'Earn the hours here', more: (n: number) => `${n} more not shown`, strong: 'strong match', before: 'now', after: 'then',
    beforeAfter: (n: number) => `${n} open now`, rowTop: 'Average of your top 10 open matches',
    unlockedN: (n: number) => `${n} would unlock`, strongN: (n: number) => `${n} would become a strong match (60% or more)`,
  },
  hi: {
    kicker: 'अगर ऐसा हो', title: 'अगर आप कुछ नया सीख लें तो?', sub: 'कोई कौशल चुनें या सत्यापित घंटे जोड़ें। हम आपकी प्रोफ़ाइल की कॉपी पर वही मेल दोबारा चलाकर दिखाते हैं कि क्या बदलेगा। कुछ भी सहेजा नहीं जाता।',
    chips: 'एक आज़माएँ', hoursChip: (n: number) => `+${n} सत्यापित घंटे`, opens: (n: number) => `${signed(n)} खुलेंगे`, skillBox: 'कोई भी कौशल जोड़ें', skillPh: 'जैसे एक्सेल, पायथन, प्राथमिक चिकित्सा', add: 'जोड़ें',
    hoursLabel: 'अतिरिक्त सत्यापित घंटे', hoursHint: (cur: number) => `अभी आपके पास ${cur} हैं। घंटे तभी गिने जाते हैं जब होस्ट उनकी पुष्टि कर दे।`, remove: 'हटाएँ',
    prompt: 'देखने के लिए कि क्या खुलेगा, कोई कौशल चुनें या स्लाइडर चलाएँ।', loading: 'हिसाब लगा रहे हैं…', err: 'हिसाब नहीं लग सका।',
    unlockedH: 'ये खुल जाएँगे', changedH: 'जिन मेल में बदलाव होगा', wasLocked: 'अभी लॉक', none: 'इस बदलाव से कुछ नया नहीं खुलेगा।', noChange: 'कोई मेल नहीं बदलेगा।',
    getIt: 'यहाँ से पाएँ', openCard: 'कार्ड खोलें', free: 'निःशुल्क', alsoHave: 'यह कौशल आपके पास पहले से है।', noWay: 'अभी प्लेटफ़ॉर्म पर कोई निःशुल्क कार्यशाला या अभियान यह नहीं सिखाता।',
    hoursWays: 'घंटे यहाँ कमाएँ', more: (n: number) => `${n} और नहीं दिखाए`, strong: 'मज़बूत मेल', before: 'अभी', after: 'तब',
    beforeAfter: (n: number) => `अभी ${n} खुले`, rowTop: 'आपके शीर्ष 10 खुले मेल का औसत',
    unlockedN: (n: number) => `${n} खुल जाएँगे`, strongN: (n: number) => `${n} मज़बूत मेल (60% या अधिक) बन जाएँगे`,
  },
}
