// Pure logic of the mock interview (no React, no network), so it can be unit-tested. Mirrors backend/app/portal/interview.py in shape.
// Practice is private: attempts live only in this browser session (sessionStorage) and are never sent anywhere except to be scored.
import type { AiSource } from './portalTypes'
export type Lang = 'en' | 'hi'
export type Bi = { en: string; hi: string }
/** Why no AI answer is shown: an under-18 profile whose guardian has not agreed. The server sends this; the mock sends the same words. */
export type AiBlocked = { code: 'guardian_consent' } & Bi
export const AI_WAITING: AiBlocked = { code: 'guardian_consent', en: 'waiting for guardian consent', hi: 'अभिभावक की सहमति का इंतज़ार' }
/** The line that stands where an AI answer would be, or null when the model may be used. */
export const aiBlockedLabel = (b: AiBlocked | null | undefined, lang: Lang): string | null => b ? b[lang] : null
export type QSource = { kind: 'posting' | 'record'; field: string; ref: string | null; quote: string; label: Bi; fact_id?: string; hours?: number }
export type IQuestion = { id: string; kind: string; text: Bi; source: QSource }
export type IQuestions = { opportunity: { id: string; type: string; title: string }; questions: IQuestion[]; has_record: boolean; generated_by: 'rules' | 'rules+ai'; ai_source?: AiSource; ai_pending?: boolean; ai_blocked?: AiBlocked | null; private: boolean; note: Bi; rubric: { key: string; max: number; label: Bi }[] }
export type IScore = { question_id: string; score: number; band: 'needs_work' | 'getting_there' | 'strong'; rubric: { key: string; score: number; max: number; label: Bi }[]; tips: Bi[]; words: number; feedback_by: 'rules' | 'rules+ai'; ai_source?: AiSource; ai_blocked?: AiBlocked | null; model?: string | null; comment?: Bi | null; private: boolean; ai_pending?: boolean }
/** One run through all the questions. results is keyed by question id; answer is what was scored. */
export type Attempt = { n: number; results: Record<string, { score: number; band: IScore['band']; tips: Bi[]; answer: string; comment?: Bi | null; ai_source?: AiSource }> }

export const MAX_ANSWER_CHARS = 2000
export const BAND_AT = { strong: 70, getting_there: 40 } as const
export const bandOf = (score: number): IScore['band'] => score >= BAND_AT.strong ? 'strong' : score >= BAND_AT.getting_there ? 'getting_there' : 'needs_work'

const TYPE_ONE: Record<string, Bi> = {
  volunteer_drive: { en: 'volunteer drive', hi: 'स्वयंसेवा अभियान' }, workshop: { en: 'workshop', hi: 'कार्यशाला' }, program: { en: 'programme', hi: 'कार्यक्रम' },
  internship: { en: 'internship', hi: 'इंटर्नशिप' }, fellowship: { en: 'fellowship', hi: 'फ़ेलोशिप' }, job: { en: 'job', hi: 'नौकरी' },
}
/** "Practise for this internship" / "इस इंटर्नशिप के लिए अभ्यास करें" */
export const practiseLabel = (type: string, lang: Lang): string => {
  const ty = (TYPE_ONE[type] ?? { en: 'opportunity', hi: 'अवसर' })[lang]
  return lang === 'hi' ? `इस ${ty} के लिए अभ्यास करें` : `Practise for this ${ty}`
}
export const practiseLink = (oppId: string) => `/pathway?practise=${encodeURIComponent(oppId)}`
export const practiseFrom = (search: string): string | null => new URLSearchParams(search).get('practise') || null

// ---- two-phase score: the rules result first, the AI coach's tips after ----
/** What a question's AI-tip line shows: nothing, "coming" (phase 1 said the coach was asked), or "did not answer" (phase 2 came back as rules). */
export type AiTip = 'idle' | 'pending' | 'none'
/** After phase 1 (rules score + rubric, shown at once): pending only when the server says the coach was asked. */
export const aiAfterScore = (s: Pick<IScore, 'ai_pending'>): AiTip => s.ai_pending ? 'pending' : 'idle'
/** After phase 2: the coach's tips replace the rules tips only when the model really answered (feedback_by rules+ai); otherwise say it did not. The label comes from ai_source, as before. */
export const aiAfterCoach = (s: Pick<IScore, 'feedback_by'> | null): { tip: AiTip; merge: boolean } => s && s.feedback_by === 'rules+ai' ? { tip: 'idle', merge: true } : { tip: 'none', merge: false }

// ---- two-phase open: the rules questions first, the AI-polished set after ----
/** After phase 1 of the open: pending only when the server says the polished set is still to come from interviewQuestionsAi. */
export const aiAfterOpen = (q: Pick<IQuestions, 'ai_pending'>): AiTip => q.ai_pending ? 'pending' : 'idle'
/** After phase 2: the polished set replaces the rules questions only when the model really reworded them (generated_by rules+ai); otherwise keep the rules questions and their rules label. */
export const aiAfterPolish = (q: Pick<IQuestions, 'generated_by'> | null): { tip: AiTip; merge: boolean } => q && q.generated_by === 'rules+ai' ? { tip: 'idle', merge: true } : { tip: 'none', merge: false }
/** Which basis line the panel shows. "polishing" only while phase 2 is running; the AI labels only once the AI answer is what is on screen. */
export const basisKind = (q: Pick<IQuestions, 'generated_by' | 'ai_source'>, tip: AiTip): 'polishing' | 'ai' | 'aiSaved' | 'rules' =>
  q.generated_by === 'rules+ai' ? (q.ai_source === 'saved' ? 'aiSaved' : 'ai') : tip === 'pending' ? 'polishing' : 'rules'

// ---- speech: the mic only fills the textarea; typing always works ----
export const SPEECH_LOCALES = { en: 'en-IN', hi: 'hi-IN' } as const
export type SpeechLocale = typeof SPEECH_LOCALES[Lang]
export const speechLocaleFor = (lang: Lang): SpeechLocale => SPEECH_LOCALES[lang]
/** Add a recognised phrase to what is already typed: one space between, no doubled spaces, capped at the answer limit. */
export function appendTranscript(current: string, heard: string): string {
  const add = heard.replace(/\s+/g, ' ').trim()
  if (!add) return current
  const base = current.replace(/\s+$/, '')
  return (base ? `${base} ${add}` : add).slice(0, MAX_ANSWER_CHARS)
}

// ---- attempts and improvement ----
export const newAttempt = (n: number): Attempt => ({ n, results: {} })
export function recordResult(attempts: Attempt[], qid: string, answer: string, s: Pick<IScore, 'score' | 'band' | 'tips'> & { comment?: Bi | null; ai_source?: AiSource }): Attempt[] {
  const cur = attempts[attempts.length - 1] ?? newAttempt(1)
  const next: Attempt = { ...cur, results: { ...cur.results, [qid]: { score: s.score, band: s.band, tips: s.tips, answer, comment: s.comment ?? null, ai_source: s.ai_source } } }
  return [...attempts.slice(0, -1), next]
}
/** "Practise again": keep every earlier attempt and open a fresh one (only when the current one has at least one score). */
export const practiseAgain = (attempts: Attempt[]): Attempt[] => {
  const cur = attempts[attempts.length - 1]
  return !cur ? [newAttempt(1)] : Object.keys(cur.results).length ? [...attempts, newAttempt(cur.n + 1)] : attempts
}
export const attemptAverage = (a: Attempt): number | null => {
  const v = Object.values(a.results).map(r => r.score)
  return v.length ? Math.round(v.reduce((x, y) => x + y, 0) / v.length) : null
}
/** Scores for one question across attempts, oldest first: [{n, score}] */
export const history = (attempts: Attempt[], qid: string) => attempts.filter(a => qid in a.results).map(a => ({ n: a.n, score: a.results[qid].score }))
/** Latest minus the one before it for this question (null with fewer than two scores). */
export function deltaFor(attempts: Attempt[], qid: string): number | null {
  const h = history(attempts, qid)
  return h.length < 2 ? null : h[h.length - 1].score - h[h.length - 2].score
}
/** Progress strip across attempts: each attempt's average, the change from the first scored one to the last. */
export function progress(attempts: Attempt[]): { points: { n: number; avg: number }[]; change: number | null } {
  const points = attempts.map(a => ({ n: a.n, avg: attemptAverage(a) })).filter((p): p is { n: number; avg: number } => p.avg !== null)
  return { points, change: points.length < 2 ? null : points[points.length - 1].avg - points[0].avg }
}
export const signed = (n: number) => n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0'

// ---- session storage (private to this browser tab; a failure just means nothing is remembered) ----
const KEY = (youthId: string, oppId: string) => `sewa-interview:${youthId}:${oppId}`
export function loadAttempts(youthId: string, oppId: string, store: Pick<Storage, 'getItem'> = sessionStorage): Attempt[] {
  try {
    const raw = store.getItem(KEY(youthId, oppId))
    const v = raw ? JSON.parse(raw) : null
    return Array.isArray(v) && v.length ? v : [newAttempt(1)]
  } catch { return [newAttempt(1)] }
}
export function saveAttempts(youthId: string, oppId: string, attempts: Attempt[], store: Pick<Storage, 'setItem'> = sessionStorage) {
  try { store.setItem(KEY(youthId, oppId), JSON.stringify(attempts)) } catch { /* private mode: not remembered */ }
}

// ---- strings (EN + HI) ----
export const T = {
  en: {
    title: 'Practise the interview', close: 'Close', loading: 'Preparing your questions…', again: 'Practise again', score: 'Score my answer', scoring: 'Scoring…', attempt: 'Attempt',
    private: 'Practice is private to you. It does not change your matches, your applications or your verified record, and no organiser sees it.',
    answerLabel: 'Your answer (type here, or use the mic to fill it in)', mic: 'Speak', stop: 'Stop', micLang: 'Speaking language', noMic: 'This browser has no voice input. Type your answer instead; everything still works.',
    micError: 'The microphone did not work. Type your answer instead.', from: 'From', fromPosting: 'the posting', fromRecord: 'your verified record', tips: 'How to improve', was: 'before', outOf: 'out of 100',
    progress: 'Your progress', change: 'change', needs_work: 'Needs work', getting_there: 'Getting there', strong: 'Strong', fromModel: 'Tips from the AI coach, score from the rules', fromModelSaved: 'Tips from the AI coach (saved earlier), score from the rules', basedOn: 'Questions made from this posting',
    aiSaved: 'Questions polished by AI (saved earlier)', ai: 'Questions polished by AI', rules: 'Questions made by fixed rules', aiPolishing: 'AI is polishing these questions… For now they are made by fixed rules.', yourRecord: 'Using your verified record', noRecord: 'You have no verified hours yet, so every question comes from the posting.', empty: 'Write or speak an answer first.',
    rubricTitle: 'Score breakdown', aiWait: 'AI coach tip coming… The score and these tips are from the rules for now.', aiNone: 'The AI coach did not answer this time. The tips above are from the rules.',
  },
  hi: {
    title: 'इंटरव्यू का अभ्यास', close: 'बंद करें', loading: 'आपके सवाल तैयार हो रहे हैं…', again: 'फिर से अभ्यास करें', score: 'मेरा उत्तर जाँचें', scoring: 'जाँच हो रही है…', attempt: 'प्रयास',
    private: 'यह अभ्यास केवल आपके लिए है। इससे आपके मेल, आवेदन या सत्यापित रिकॉर्ड पर कोई असर नहीं पड़ता, और कोई संस्था इसे नहीं देखती।',
    answerLabel: 'आपका उत्तर (यहाँ लिखें, या माइक से भरें)', mic: 'बोलें', stop: 'रोकें', micLang: 'बोलने की भाषा', noMic: 'इस ब्राउज़र में आवाज़ से इनपुट नहीं है। अपना उत्तर लिखें; बाकी सब कुछ काम करता है।',
    micError: 'माइक काम नहीं कर रहा। कृपया उत्तर लिखें।', from: 'स्रोत', fromPosting: 'पोस्टिंग', fromRecord: 'आपका सत्यापित रिकॉर्ड', tips: 'कैसे सुधारें', was: 'पहले', outOf: '100 में से',
    progress: 'आपकी प्रगति', change: 'बदलाव', needs_work: 'और मेहनत चाहिए', getting_there: 'ठीक रास्ते पर', strong: 'मज़बूत', fromModel: 'सुझाव एआई कोच के, अंक नियमों से', fromModelSaved: 'एआई कोच के पहले सहेजे गए सुझाव, अंक नियमों से', basedOn: 'इस पोस्टिंग से बने सवाल',
    aiSaved: 'एआई से पहले निखारे गए (सहेजे) सवाल', ai: 'एआई से निखारे गए सवाल', rules: 'तय नियमों से बने सवाल', aiPolishing: 'एआई इन सवालों को निखार रहा है… अभी ये तय नियमों से बने हैं।', yourRecord: 'आपका सत्यापित रिकॉर्ड इस्तेमाल हुआ', noRecord: 'अभी आपके कोई सत्यापित घंटे नहीं हैं, इसलिए सभी सवाल पोस्टिंग से हैं।', empty: 'पहले उत्तर लिखें या बोलें।',
    rubricTitle: 'अंकों का ब्योरा', aiWait: 'एआई कोच का सुझाव आ रहा है… अभी अंक और ये सुझाव नियमों से हैं।', aiNone: 'इस बार एआई कोच जवाब नहीं दे सका। ऊपर के सुझाव नियमों से हैं।',
  },
}
