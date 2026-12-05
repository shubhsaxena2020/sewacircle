// ?mock=1 stand-in for POST /api/portal/interview/{questions,score}. A smaller cousin of backend/app/portal/interview.py: same response shapes,
// same refusals (no profile, unknown or held posting), same grounding rule (every question cites a posting field or a verified-record entry),
// and a simpler rubric (relevance, example, structure, length). Reads only what mockPortal hands it; stores nothing.
import { ApiError } from './api'
import { AI_WAITING, bandOf, type IQuestion, type IQuestions, type IScore } from './interviewLogic'
import type { Opportunity, Profile, VerifiedEntry } from './portalTypes'
import { modeLabel, skillLabel } from './teamsLogic'

export type MockInterviewCtx = { opp: Opportunity | undefined; held: boolean; profile: Profile | undefined; entries: VerifiedEntry[] }
const NOTE = { en: 'Practice is private to you. It does not change your matches, your applications or your verified record, and no organiser sees it.', hi: 'यह अभ्यास केवल आपके लिए है। इससे आपके मेल, आवेदन या सत्यापित रिकॉर्ड पर कोई असर नहीं पड़ता, और कोई संस्था इसे नहीं देखती।' }
const DIMS = { relevance: [40, 'Relevance to the question', 'सवाल से मेल'], example: [25, 'Concrete example', 'ठोस उदाहरण'], structure: [20, 'Situation, action, result', 'स्थिति, कार्य, नतीजा'], length: [15, 'Length', 'लंबाई'] } as const
const label = (field: string) => ({ title: ['posting title', 'पोस्टिंग का शीर्षक'], summary: ['posting description', 'पोस्टिंग का विवरण'], skills_required: ['skill the posting requires', 'पोस्टिंग में ज़रूरी कौशल'], mode: ['posting work mode', 'पोस्टिंग का कार्य-तरीका'], verified_entry: ['your verified record', 'आपका सत्यापित रिकॉर्ड'] } as Record<string, string[]>)[field]
const src = (field: string, quote: string, extra: object = {}) => ({ kind: field === 'verified_entry' ? 'record' as const : 'posting' as const, field, ref: null, quote, label: { en: label(field)[0], hi: label(field)[1] }, ...extra })
const words = (s: string) => s.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(w => w.length >= 4)

type Q = IQuestion & { terms: string[] }
function build(o: Opportunity, entries: VerifiedEntry[]): Q[] {
  const qs: Q[] = [{ id: 'q-motivation', kind: 'motivation', text: { en: `Why do you want "${o.title}"? What draws you to it?`, hi: `आप "${o.title}" क्यों करना चाहते हैं? इसमें आपको क्या अच्छा लगता है?` }, source: src('title', o.title), terms: [...words(o.title), 'want', 'learn', 'interest', 'chahta', 'चाहता', 'सीखना'] }]
  const sk = o.skills_required[0]
  if (sk) qs.push({ id: `q-skill-${sk.replace(/\W+/g, '-')}`, kind: 'skill', text: { en: `This role needs ${sk.replace(/_/g, ' ')}. Tell us about a time you used it, or something close to it.`, hi: `इस भूमिका में ${skillLabel(sk, 'hi')} चाहिए। कोई ऐसा समय बताइए जब आपने इसका उपयोग किया।` }, source: src('skills_required', sk, { ref: sk }), terms: [sk.replace(/_/g, ' '), ...words(sk)] })
  const e = entries[0]
  if (e) qs.push({ id: `q-record-${e.opportunity_id}`, kind: 'record', text: { en: `Your verified record shows ${e.hours} hours${e.role ? ` as ${e.role}` : ''} on "${e.title}". What did you do there and what did you learn?`, hi: `आपके सत्यापित रिकॉर्ड में "${e.title}" पर ${e.hours} घंटे दर्ज हैं। वहाँ आपने क्या किया और क्या सीखा?` }, source: src('verified_entry', `${e.hours} hours${e.role ? ` as ${e.role}` : ''} on ${e.title}`, { ref: e.opportunity_id, fact_id: 'V1', hours: e.hours }), terms: [...words(e.title), ...words(e.role ?? ''), 'learn', 'seekha', 'सीखा'] })
  if (o.summary.trim()) { const s1 = (o.summary.match(/^.+?[.!?।](?=\s|$)/)?.[0] ?? o.summary).slice(0, 140); qs.push({ id: 'q-summary', kind: 'scenario', text: { en: `The posting describes the work like this: "${s1}" How would you approach your first days?`, hi: `पोस्टिंग में काम का वर्णन है: "${s1}" शुरुआती दिनों में आप इसे कैसे सँभालेंगे?` }, source: src('summary', s1), terms: [...words(s1).slice(0, 8), 'first', 'plan', 'ask', 'पहले'] }) }
  qs.push({ id: 'q-logistics', kind: 'logistics', text: { en: `This is ${o.mode}. How will you manage your time and travel for it?`, hi: `यह ${modeLabel(o.mode, 'hi')} तरीके से है। आप अपना समय और आना-जाना कैसे सँभालेंगे?` }, source: src('mode', o.mode), terms: ['time', 'travel', 'bus', 'schedule', 'study', 'samay', 'समय', 'पढ़ाई'] })
  return qs.slice(0, 6)
}
const has = (text: string, cues: string[]) => cues.some(c => text.includes(c))
function score(q: Q, answer: string): IScore {
  const t = answer.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim(); const n = t ? t.split(' ').length : 0
  const hit = q.terms.filter(w => t.includes(w)).length
  const num = /[0-9०-९]/.test(answer), story = has(t, ['once', 'for example', 'last ', 'when i', 'maine', 'jab', 'मैंने', 'जब', 'पिछले', 'एक बार'])
  const s = has(t, ['when', 'problem', 'there was', 'jab', 'जब', 'समस्या']), a = has(t, ['i made', 'i helped', 'i organis', 'i led', 'maine', 'मैंने', 'banaya', 'बनाया']), r = has(t, ['result', 'so ', 'finally', 'learn', 'natija', 'seekha', 'इससे', 'सीखा'])
  const parts = { relevance: n ? Math.round(40 * Math.min(1, hit / 3)) : 0, example: (num ? 10 : 0) + (story ? 15 : 0), structure: (s ? 6 : 0) + (a ? 7 : 0) + (r ? 7 : 0), length: n < 6 ? 0 : n < 15 ? 4 : n < 30 ? 8 : n < 60 ? 12 : n <= 150 ? 15 : 10 }
  const total = Object.values(parts).reduce((x, y) => x + y, 0)
  const tips: IScore['tips'] = []
  if (!n) tips.push({ en: 'Write or say at least two or three sentences. An empty answer cannot be scored.', hi: 'कम से कम दो-तीन वाक्य लिखें या बोलें। खाली उत्तर का अंक नहीं बन सकता।' })
  else {
    if (parts.relevance < 40) tips.push({ en: `Answer the question asked and use its own words, for example "${q.terms[0]}".`, hi: `जो पूछा गया है उसी का उत्तर दें और उसके शब्द इस्तेमाल करें, जैसे "${q.terms[0]}"।` })
    if (!num) tips.push({ en: 'Add a number: how many people, hours or days.', hi: 'एक संख्या जोड़ें: कितने लोग, घंटे या दिन।' })
    if (!story) tips.push({ en: 'Tell one real moment: "Once, when I..." is better than a general statement.', hi: 'एक असली घटना बताइए: "एक बार, जब मैंने..." सामान्य बात से बेहतर है।' })
    if (!r) tips.push({ en: 'Finish with the result or what you learned.', hi: 'नतीजे या सीख के साथ खत्म करें।' })
    if (n < 30) tips.push({ en: 'Too short: aim for 3 to 5 sentences, about 30 to 60 words.', hi: 'बहुत छोटा: 3 से 5 वाक्य, लगभग 30 से 60 शब्द रखें।' })
  }
  if (!tips.length) tips.push({ en: 'Strong answer. Practise saying it aloud in about a minute.', hi: 'बढ़िया उत्तर। इसे लगभग एक मिनट में ज़ोर से बोलने का अभ्यास करें।' })
  return { question_id: q.id, score: total, band: bandOf(total), rubric: (Object.keys(DIMS) as (keyof typeof DIMS)[]).map(k => ({ key: k, score: parts[k], max: DIMS[k][0], label: { en: DIMS[k][1], hi: DIMS[k][2] } })), tips: tips.slice(0, 3), words: n, feedback_by: 'rules', comment: null, private: true }
}

export function mockInterview(path: string, b: { youth_id?: string; opportunity_id?: string; question_id?: string; answer?: string; defer_ai?: boolean }, ctx: MockInterviewCtx): IQuestions | IScore {
  if (!ctx.profile) throw new ApiError(404, 'no profile for this youth_id: upload a resume first')
  if (!ctx.opp) throw new ApiError(404, 'unknown opportunity')
  if (ctx.held) throw new ApiError(404, 'this posting is on hold for review')
  const qs = build(ctx.opp, ctx.entries)
  const blocked = ctx.profile.age < 18 && ctx.profile.guardian_consent !== true ? AI_WAITING : null   // same rule as the server: no AI for an under-18 without guardian consent
  if (path.endsWith('/questions')) return { opportunity: { id: ctx.opp.id, type: ctx.opp.type, title: ctx.opp.title }, questions: qs.map(({ terms: _t, ...q }) => q), has_record: ctx.entries.length > 0, generated_by: 'rules', ai_blocked: blocked, private: true, note: NOTE,
    rubric: (Object.keys(DIMS) as (keyof typeof DIMS)[]).map(k => ({ key: k, max: DIMS[k][0], label: { en: DIMS[k][1], hi: DIMS[k][2] } })) }
  const q = qs.find(x => x.id === b.question_id)
  if (!q) throw new ApiError(404, 'unknown question for this opportunity')
  // Same two phases as the real endpoints. The mock has no model, so phase 2 answers with the rules result (feedback_by "rules"): the UI shows
  // "AI coach tip coming…" and then "did not answer", never a made-up AI tip.
  const s = score(q, b.answer ?? '')
  if (blocked) return { ...s, ai_source: 'rules', ai_pending: false, ai_blocked: blocked }
  return b.defer_ai ? { ...s, ai_pending: (b.answer ?? '').trim().length > 0 } : s
}
