// Scam shield, offline mirror (?mock=1). The real detector is backend/app/portal/scamshield.py; this is a smaller port of the same
// signals and weights so the mock demo behaves alike. Pure functions, no React, so vitest can test them.
import type { Opportunity } from './portalTypes'

export type ScamCode = 'fee' | 'too_good' | 'whatsapp_only' | 'urgency_pressure'
export type ScamSignal = { code: ScamCode; evidence: string; en: string; hi: string }
export type ScamVerdict = { flagged: boolean; score: number; signals: ScamSignal[] }

export const FLAG_AT = 40
export const WEIGHTS: Record<ScamCode, number> = { fee: 60, too_good: 40, whatsapp_only: 25, urgency_pressure: 20 }
export const INTERNSHIP_MAX_MONTH = 50_000
export const FELLOWSHIP_MAX_MONTH = 100_000
export const JOB_MAX_MONTH = 50_000
export const EXPLAIN: Record<ScamCode, [string, string]> = {
  fee: ['It asks the applicant for money.', 'इसमें आवेदक से पैसे माँगे गए हैं।'],
  too_good: ['The pay is far above what this kind of opportunity pays.', 'वेतन इस तरह के अवसर के सामान्य वेतन से बहुत ज़्यादा है।'],
  whatsapp_only: ['The only contact is WhatsApp or a personal number.', 'संपर्क सिर्फ़ WhatsApp या निजी नंबर है।'],
  urgency_pressure: ['It pressures people to pay or decide at once.', 'यह तुरंत पैसे देने या फ़ैसला लेने का दबाव डालता है।'],
}
export const HOLD_REASON = { en: 'On hold: SevaSetu is checking this posting. Never pay anyone to apply.', hi: 'रोक पर: SevaSetu इस पोस्टिंग की जाँच कर रहा है। आवेदन के लिए किसी को पैसे न दें।' }
export const HOLD_TITLE = { en: 'Posting on hold for review', hi: 'जाँच के लिए रोकी गई पोस्टिंग' }

/** True for the lock text of a scam-shield hold (English or Hindi); the card then hides the "how to unlock" button. */
export const isScamHold = (locked: string | null | undefined) => locked === HOLD_REASON.en || locked === HOLD_REASON.hi

const FEE_WORDS = '(?:fee|fees|charge|charges|amount|money|payment)'
const FEE_RES = [
  new RegExp(`\\bregistration\\s+${FEE_WORDS}\\b`), /\b(?:security|refundable|caution)\s+(?:deposit|money|amount)\b/,
  new RegExp(`\\b(?:processing|joining|kit|id\\s*card|uniform|verification|document|laptop|booking|activation)\\s+${FEE_WORDS}\\b`),
  new RegExp(`\\b(?:training|admission|application|enrol+ment|certificate|course)\\s+${FEE_WORDS}\\b`),   // index 3: normal for a paid programme
  /\bpay\b[^.!?\n]{0,15}?\bto\s+(?:confirm|book|reserve|secure|activate)\b/,
  /\b(?:pay|deposit|send|transfer|submit)\b[^.!?\n]{0,25}?\d[\d]*[^.!?\n]{0,25}?\b(?:to\s+(?:confirm|book|reserve|join|activate|secure|get|register)|for\s+(?:registration|confirmation|verification|kit|id\s*card))/,
  /\b(?:panjikaran|registration|prashikshan|training|kit)\s+(?:shulk|shulka|fees?)\b/, /\b(?:jama|jamaa|suraksha|security)\s+(?:rashi|raashi|raasi)\b/,
]
const FEE_DEV = ['पंजीकरण शुल्क', 'पंजीकरण फीस', 'रजिस्ट्रेशन फीस', 'रजिस्ट्रेशन शुल्क', 'जमा राशि', 'सिक्योरिटी डिपॉज़िट', 'प्रशिक्षण शुल्क', 'किट शुल्क']
const NEG_LATIN = /\b(no|nil|zero|without|never|not|free|bina|nahi|nahin|waived|exempt)\b/
const NEG_DEV = ['मुफ्त', 'मुफ़्त', 'निःशुल्क', 'बिना', 'नहीं', 'फ्री']
const CLAUSE = /[.;!?\n]| but | however | except /g
const PHONE = /(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)/
const CHAT = /\b(?:whats\s?app|telegram|wa\.me)\b/
const CHAT_ONLY = /\b(?:contact|apply|message|msg|reach|register|dm|call)\b[^.!?\n]{0,30}?\b(?:only\s+)?(?:on|via|through|at|to)\s+(?:our\s+)?(?:whats\s?app|telegram)\b|\bonly\s+(?:on\s+)?(?:whats\s?app|telegram)\b|\b(?:whats\s?app|telegram)\s+(?:only|number)\b/
const OFFICIAL = /@[\w.-]+\.\w+|https?:\/\/|www\.|\.(?:com|in|org|gov)\b|\bportal\b|\bwebsite\b|\bemail\b|\be-mail\b|\boffice\b|\bhelpdesk\b/
const URGENCY = [/\bpay\s+(?:today|now|immediately|asap|within\s+\d+\s*(?:hours?|hrs?|minutes?|mins?))\b/, /\boffer\s+(?:is\s+)?valid\s+(?:only\s+)?(?:for|till|until|upto|up to)\s+(?:the\s+next\s+)?(?:today|\d+\s*(?:hours?|hrs?|minutes?|mins?))/,
  /\b(?:limited|only\s+\d+|last\s+few|few)\s+seats?\b[^.!?\n]{0,40}?\b(?:pay|deposit|fee|confirm|book|transfer)\b/, /\b(?:pay|deposit|fee|transfer)\b[^.!?\n]{0,40}?\b(?:limited|only\s+\d+|last\s+few|few)\s+seats?\b/]
const MONEY = '(?:rs\\.?|inr|rupees?)\\s*(\\d+(?:\\.\\d+)?)\\s*(k|lakh|lakhs)?'
const EARN = new RegExp(`\\bearn\\w*\\s+(?:up\\s*to\\s+|upto\\s+|around\\s+)?${MONEY}\\s*(?:/-)?\\s*(?:/|per\\s+|a\\s+|every\\s+)?(day|daily|week|weekly)\\b`, 'g')
const MONTHLY = new RegExp(`${MONEY}\\s*(?:/-)?\\s*(?:/|per\\s+|a\\s+)?(?:month|monthly|mth|pm)\\b`, 'g')

const norm = (s: string) => s.toLowerCase().replace(/₹/g, ' rs ').replace(/rs\./g, 'rs ').replace(/(?<=\d),(?=\d{2,3}\b)/g, '').replace(/[ \t]+/g, ' ')
const amount = (n: string, unit?: string) => { const v = Number(n); return Math.round(unit === 'k' ? v * 1000 : unit?.startsWith('lakh') ? v * 100000 : v) }

function negated(text: string, start: number, end: number): boolean {
  const ends = [...text.matchAll(CLAUSE)]
  const before = ends.filter(m => m.index! + m[0].length <= start).map(m => m.index! + m[0].length).pop() ?? 0
  const after = ends.find(m => m.index! >= end)?.index ?? text.length
  const around = text.slice(Math.max(before, start - 30), start) + ' ' + text.slice(end, Math.min(after, end + 30))
  return NEG_LATIN.test(around) || NEG_DEV.some(w => around.includes(w))
}
function findFee(text: string, type: string): string | null {
  for (const [n, re] of FEE_RES.entries()) {
    if (n === 3 && ['program', 'workshop', 'volunteer_drive'].includes(type)) continue
    for (const m of text.matchAll(new RegExp(re.source, 'g'))) if (!negated(text, m.index!, m.index! + m[0].length)) return m[0].trim()
  }
  for (const w of FEE_DEV) { let i = text.indexOf(w); while (i !== -1) { if (!negated(text, i, i + w.length)) return w; i = text.indexOf(w, i + 1) } }
  return null
}
function monthly(o: Pick<Opportunity, 'pay' | 'duration_weeks'>): number {
  const p = o.pay
  if (!p || p.kind === 'free' || p.kind === 'fee') return 0
  const a = p.amount_max || p.amount_min
  return p.period === 'month' ? a : p.period === 'year' ? Math.floor(a / 12) : p.period === 'hour' ? a * 160 : Math.floor(a / Math.max(1, Math.floor((o.duration_weeks ?? 4) / 4)))
}
function tooGood(text: string, o: Pick<Opportunity, 'type' | 'pay' | 'duration_weeks' | 'education_min'>): string | null {
  const cap = o.type === 'internship' ? INTERNSHIP_MAX_MONTH : o.type === 'fellowship' ? FELLOWSHIP_MAX_MONTH : o.type === 'job' && o.education_min !== 'graduate' ? JOB_MAX_MONTH : null
  if (o.pay && (o.pay.kind === 'stipend' || o.pay.kind === 'salary')) {
    if (o.pay.period === 'hour' && (o.pay.amount_max || o.pay.amount_min) > 1000) return `pay Rs ${o.pay.amount_max} an hour`
    if (cap && monthly(o) > cap) return `pay Rs ${monthly(o)} a month`
  }
  for (const m of text.matchAll(EARN)) { const a = amount(m[1], m[2]); if ((['day', 'daily'].includes(m[3]) ? a : a / 7) >= 1000) return m[0].trim() }
  if (cap) for (const m of text.matchAll(MONTHLY)) if (amount(m[1], m[2]) > cap) return m[0].trim()
  return null
}
function whatsappOnly(text: string): string | null {
  if (OFFICIAL.test(text)) return null
  const m = CHAT_ONLY.exec(text)
  if (m) return m[0].trim()
  const p = PHONE.exec(text)
  return CHAT.test(text) && p ? 'WhatsApp and phone number ' + p[0].trim() : null
}

export type Scannable = Pick<Opportunity, 'type' | 'title' | 'summary' | 'keywords' | 'pay' | 'duration_weeks' | 'education_min'>
export function scanPosting(o: Scannable): ScamVerdict {
  const text = norm([o.title, o.summary, ...o.keywords].join(' . '))
  const found: Partial<Record<ScamCode, string>> = {}
  const fee = findFee(text, o.type)
  if (fee) found.fee = fee
  else if (o.pay?.kind === 'fee' && ['internship', 'job', 'fellowship'].includes(o.type)) found.fee = 'pay field says the applicant pays a fee'
  const tg = tooGood(text, o); if (tg) found.too_good = tg
  const wa = whatsappOnly(text); if (wa) found.whatsapp_only = wa
  const ug = URGENCY.map(re => re.exec(text)).find(Boolean); if (ug) found.urgency_pressure = ug[0].trim()
  const signals = (Object.keys(found) as ScamCode[]).map(code => ({ code, evidence: found[code]!.slice(0, 120), en: EXPLAIN[code][0], hi: EXPLAIN[code][1] }))
  const score = Math.min(100, signals.reduce((s, x) => s + WEIGHTS[x.code], 0))
  return { flagged: score >= FLAG_AT, score, signals }
}
