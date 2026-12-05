// Pure logic of the "Tell us about yourself" panel on the Profile page: speech plumbing, the client-side span gate, the Hindi/English strings, and the
// simple stand-in the ?mock=1 mode uses for the two voice endpoints. The real reading is backend/app/portal/voice.py; nothing here sends or saves anything.
import type { Education, Fact, Profile, VoiceChip, VoiceExtract } from './portalTypes'
import { EDUCATION_ORDER } from './portalTypes'

export type Lang = 'en' | 'hi'
export type SpeechLang = 'hi-IN' | 'en-IN'
export const SPEECH_LANGS: SpeechLang[] = ['hi-IN', 'en-IN']
export const MAX_TEXT = 2000

/** NFC, because a Devanagari nukta letter has two encodings; the server normalises the same way before it reads or compares spans. */
export const normalizeText = (s: string) => s.normalize('NFC')
/** The speech language that goes with the page language: a first guess the youth can flip. */
export const defaultSpeechLang = (lang: Lang): SpeechLang => (lang === 'hi' ? 'hi-IN' : 'en-IN')

/** Adds a spoken piece after what is already typed, with one space between them. */
export function appendTranscript(base: string, add: string): string {
  const a = add.trim()
  if (!a) return base
  return base.trim() ? base.replace(/\s+$/, '') + ' ' + a : a
}

// ---- Web Speech API (not in lib.dom for every TS version): the least we need from it
type SpeechResultLike = { isFinal: boolean; 0: { transcript: string } }
export type RecognitionLike = {
  lang: string; interimResults: boolean; continuous: boolean
  onresult: ((e: { results: ArrayLike<SpeechResultLike> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void; stop: () => void; abort: () => void
}
export type RecognitionCtor = new () => RecognitionLike

/** The browser's SpeechRecognition (Chrome and Edge ship it as webkitSpeechRecognition), or null: then only the textarea is offered. */
export function getRecognitionCtor(w: unknown): RecognitionCtor | null {
  const x = w as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor } | null | undefined
  return x?.SpeechRecognition ?? x?.webkitSpeechRecognition ?? null
}

/** What the recogniser has heard so far in this session: settled words and the still-changing tail. */
export function transcriptFromResults(results: ArrayLike<SpeechResultLike>): { final: string; interim: string } {
  let final = '', interim = ''
  for (let i = 0; i < results.length; i++) { const r = results[i]; if (r.isFinal) final += r[0].transcript + ' '; else interim += r[0].transcript }
  return { final: final.trim(), interim: interim.trim() }
}

export type MicError = 'denied' | 'none' | 'network' | 'other'
/** SpeechRecognition error codes -> the four things worth telling a youth. Whatever the code, typing still works. */
export function micError(code: string): MicError {
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'denied'
  if (code === 'no-speech' || code === 'audio-capture') return 'none'
  if (code === 'network') return 'network'
  return 'other'
}

// ---- chips
/** The same gate the server applies, as a second line of defence: a chip stays only if its span is literally in the text at the given place. */
export const spanInText = (text: string, c: VoiceChip) => c.span.length > 0 && text.slice(c.start, c.end) === c.span
export const keepGoodChips = (text: string, chips: VoiceChip[]) => chips.filter(c => spanInText(text, c))
export const removeChip = (chips: VoiceChip[], i: number) => chips.filter((_, k) => k !== i)
/** Everyday Hindi / Hinglish / English function words and fillers: never worth reporting as "not used". */
const STOP = new Set(('aur main mai mein me mei mujhe mujhko mera meri mere hum hoon hun hu hai hain ho tha thi the se ka ki ke ko ne bhi toh to par pe lekin phir ' +
  'kar karta karti karte kiya raha rahi rahe rehta rehti rehte aata aati aate aur saal sal mahine mahina year years month months ' +
  'ek do teen kuch bahut thoda thodi accha acchi achha nahi nahin na ya ' +
  'i am is are was were be a an the and or of in at on to for with my me we you it this that have has had do does can also from ' +
  'मैं मैं मे में मुझे मुझको मेरा मेरी मेरे हम हूँ हूं है हैं हो था थी थे से का की के को ने भी तो पर पे लेकिन फिर और या ' +
  'कर करता करती करते किया रहा रही रहे रहता रहती रहते आता आती आते साल महीने महीना एक दो तीन कुछ बहुत थोड़ा थोड़ी अच्छा अच्छी नहीं ना').split(/\s+/))
const WORD = /[\p{L}\p{M}][\p{L}\p{M}\p{N}'’-]*/gu
/** Content words of ``text`` that no chip covers, in the order said, each once (max ``limit``). Stop words, numbers and one-letter words are skipped.
 *  This is what the voice panel shows as "Not used", so a word the reader could not use is never silently dropped. */
export function unusedWords(text: string, chips: Pick<VoiceChip, 'start' | 'end'>[], limit = 8): string[] {
  const out: string[] = [], seen = new Set<string>()
  for (const m of text.matchAll(WORD)) {
    const w = m[0], k = w.toLowerCase().normalize('NFC'), a = m.index ?? 0, b = a + w.length
    if ([...k].length < 2 || STOP.has(k) || seen.has(k) || chips.some(c => a < c.end && c.start < b)) continue
    seen.add(k); out.push(w)
    if (out.length >= limit) break
  }
  return out
}
export const chipKey = (c: VoiceChip) => `${c.kind}:${c.start}:${c.value}`

// ---- strings
export const VOICE_L = {
  en: {
    title: 'Tell us about yourself', sub: 'Speak or type in Hindi, Hinglish or English, for example "maine 2 saal tuition padhaya, Excel aata hai, Kanpur mein rehta hoon". Nothing is sent until you press Read my words, and nothing is saved until you press Confirm.',
    textLbl: 'Your words', placeholder: 'Type here, or press Speak and talk', speakLang: 'Speaking language', speak: 'Speak', stop: 'Stop', listening: 'Listening…',
    micOff: "This browser cannot listen to speech here. Type your words in the box.", micDenied: 'The microphone is blocked. Allow it in the browser, or type your words in the box.',
    micNone: 'We heard nothing. Try again, or type your words in the box.', micNetwork: 'The speech service could not be reached. Type your words in the box.', micOther: 'The microphone stopped. You can type your words in the box.',
    micPrivacy: "The microphone uses your browser's own speech service, which may process your voice outside this app. This app receives only text, and only when you press Read my words.",
    read: 'Read my words', reading: 'Reading…', chips: 'What we understood', chipsHint: 'Each chip shows your own words under it. Remove anything that is wrong.', remove: 'Remove', empty: 'No chips left, so nothing will be saved.',
    savedTag: 'saved', hidden: 'private details hidden before the AI model', dropped: 'AI suggestions refused because their words were not in yours',
    confirm: 'Confirm and add to my profile', confirming: 'Adding…', added: 'Added to your profile as things you told us (self-reported, not verified).', needProfile: 'Save your details or upload a resume first, then you can confirm.',
    notUsed: 'Not used', notUsedHint: 'We could not use these words. Add them in another way if they matter.',
    again: 'Start again', selfVoice: 'self-reported (voice)', selfTyped: 'self-reported (typed)', youSaid: 'You said',
    kind: { skill: 'Skill', experience: 'Experience', location: 'Place', education: 'Education', language: 'Language' } as Record<string, string>,
  },
  hi: {
    title: 'अपने बारे में बताइए', sub: 'हिंदी, हिंग्लिश या अंग्रेज़ी में बोलें या लिखें, जैसे "मैंने 2 साल ट्यूशन पढ़ाया, मुझे एक्सेल आता है, मैं कानपुर में रहता हूँ"। "मेरे शब्द पढ़ें" दबाने तक कुछ नहीं भेजा जाता, और "पक्का करें" दबाने तक कुछ सहेजा नहीं जाता।',
    textLbl: 'आपके शब्द', placeholder: 'यहाँ लिखें, या "बोलिए" दबाकर बोलें', speakLang: 'बोलने की भाषा', speak: 'बोलिए', stop: 'रुकिए', listening: 'सुन रहे हैं…',
    micOff: 'यह ब्राउज़र यहाँ बोली नहीं सुन सकता। अपने शब्द डिब्बे में लिखें।', micDenied: 'माइक्रोफ़ोन बंद है। ब्राउज़र में अनुमति दें, या अपने शब्द डिब्बे में लिखें।',
    micNone: 'कुछ सुनाई नहीं दिया। फिर कोशिश करें, या अपने शब्द डिब्बे में लिखें।', micNetwork: 'बोली सेवा तक नहीं पहुँच सके। अपने शब्द डिब्बे में लिखें।', micOther: 'माइक्रोफ़ोन रुक गया। आप अपने शब्द डिब्बे में लिख सकते हैं।',
    micPrivacy: 'माइक्रोफ़ोन आपके ब्राउज़र की अपनी बोली सेवा से चलता है, जो आपकी आवाज़ इस ऐप के बाहर संसाधित कर सकती है। यह ऐप केवल लिखित पाठ पाता है, और तब ही जब आप "मेरे शब्द पढ़ें" दबाएँ।',
    read: 'मेरे शब्द पढ़ें', reading: 'पढ़ रहे हैं…', chips: 'हमने यह समझा', chipsHint: 'हर चिप के नीचे आपके अपने शब्द दिखते हैं। जो ग़लत हो उसे हटा दें।', remove: 'हटाएँ', empty: 'कोई चिप नहीं बची, इसलिए कुछ सहेजा नहीं जाएगा।',
    savedTag: 'सहेजा हुआ', hidden: 'AI मॉडल से पहले छिपाई गई निजी जानकारी', dropped: 'AI के सुझाव जो नकारे गए क्योंकि उनके शब्द आपके शब्दों में नहीं थे',
    confirm: 'पक्का करें और प्रोफ़ाइल में जोड़ें', confirming: 'जोड़ रहे हैं…', added: 'आपकी प्रोफ़ाइल में जोड़ा गया, जैसा आपने बताया (स्वयं बताया, सत्यापित नहीं)।', needProfile: 'पहले अपना विवरण सहेजें या रिज़्यूमे अपलोड करें, फिर पक्का कर सकते हैं।',
    notUsed: 'इस्तेमाल नहीं हुए', notUsedHint: 'ये शब्द हम समझ नहीं पाए। ज़रूरी हों तो दूसरे तरीके से जोड़ें।',
    again: 'फिर से शुरू करें', selfVoice: 'स्वयं बताया (आवाज़)', selfTyped: 'स्वयं बताया (लिखकर)', youSaid: 'आपने कहा',
    kind: { skill: 'कौशल', experience: 'अनुभव', location: 'जगह', education: 'शिक्षा', language: 'भाषा' } as Record<string, string>,
  },
}

/** Badge text for a fact that came from this panel, or null for resume and verified facts. */
export function selfReportedLabel(f: Pick<Fact, 'source'>, lang: Lang): string | null {
  return f.source === 'voice' ? VOICE_L[lang].selfVoice : f.source === 'typed' ? VOICE_L[lang].selfTyped : null
}

// ---- ?mock=1 stand-in (a few fixed words; the real thing is voice.py)
const MOCK_SKILLS: Record<string, string> = { excel: 'ms excel', tally: 'tally', python: 'python', typing: 'typing', photoshop: 'photoshop', canva: 'canva', tuition: 'tutoring', 'एक्सेल': 'ms excel', 'टैली': 'tally', 'टाइपिंग': 'typing', 'पायथन': 'python', 'कैनवा': 'canva', 'ट्यूशन': 'tutoring' }
const MOCK_PLACES: Record<string, string> = { 'kanpur dehat': 'Kanpur Dehat', kanpur: 'Kanpur Nagar', lucknow: 'Lucknow', varanasi: 'Varanasi', gorakhpur: 'Gorakhpur', 'कानपुर देहात': 'Kanpur Dehat', 'कानपुर': 'Kanpur Nagar', 'लखनऊ': 'Lucknow', 'वाराणसी': 'Varanasi', 'गोरखपुर': 'Gorakhpur' }
export function mockVoiceExtract(raw: string, lang: Lang = 'en'): VoiceExtract {
  const text = normalizeText(raw), chips: VoiceChip[] = []
  const add = (kind: VoiceChip['kind'], value: string, m: RegExpExecArray, extra: Partial<VoiceChip> = {}) => chips.push({ kind, value, canonical: null, span: m[0], start: m.index, end: m.index + m[0].length, ...extra })
  for (const m of text.matchAll(/(\d+)\s*(saal|years?|months?|mahine|साल|महीने?)\s+([\p{L}\p{M}]+(?:\s+[\p{L}\p{M}]+)?)/giu)) add('experience', m[3], m as unknown as RegExpExecArray, { duration: `${m[1]} ${m[2]}` })
  for (const [w, v] of Object.entries(MOCK_SKILLS)) for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${w}(?![\\p{L}\\p{M}\\p{N}])`, 'giu'))) add('skill', v, m as unknown as RegExpExecArray)
  for (const [w, v] of Object.entries(MOCK_PLACES)) for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${w}(?![\\p{L}\\p{M}\\p{N}])(?:\\s+(?:mein|me|main|में|मे))?(?:\\s+(?:reh|रह)[\\p{L}\\p{M}]*)?`, 'giu'))) if (/reh|रह/i.test(m[0])) add('location', v, m as unknown as RegExpExecArray, { canonical: v })
  chips.sort((a, b) => a.start - b.start)
  const seen = new Set<string>()
  const uniq = chips.filter(c => { const k = c.kind + c.value; if (seen.has(k)) return false; seen.add(k); return true })
  const note = lang === 'hi' ? 'डेमो मोड: कुछ तय शब्दों से पढ़ा। हर चिप आपके अपने शब्दों का हवाला देता है।' : 'Demo mode: read with a few fixed words. Every chip quotes your own words.'
  return { chips: uniq, source: 'rules', note, redactions: 0, dropped: 0 }
}

/** Merge for the mock server: same effect as voice.confirm on the real one (self-reported facts, district, education only goes up). */
export function mergeVoiceChips(p: Profile, chips: VoiceChip[], input: 'voice' | 'typed'): Profile {
  const facts = [...p.facts], skills = [...p.skills]
  let n = Math.max(0, ...facts.map(f => Number(/^F(\d+)$/.exec(f.id)?.[1] ?? 0)))
  let district = p.district, education: Education = p.education
  for (const c of chips) {
    if (c.kind === 'location') { district = c.canonical ?? c.value; continue }
    if (c.kind === 'education' && c.canonical && EDUCATION_ORDER.indexOf(c.canonical as Education) > EDUCATION_ORDER.indexOf(education)) education = c.canonical as Education
    const text = c.kind === 'experience' && c.duration ? `${c.value} (${c.duration})` : c.value
    if (c.kind === 'skill' || c.kind === 'language') { const t = c.value.toLowerCase(); if (!skills.includes(t)) skills.push(t) }
    if (facts.some(f => f.kind === c.kind && f.text.toLowerCase() === text.toLowerCase())) continue
    facts.push({ id: `F${++n}`, kind: c.kind, text, skills: c.kind === 'skill' ? [c.value] : [], numbers: c.span.match(/\d+/g) ?? [], orgs: [], dates: [], source_lines: [], verified: false, source: input, quote: c.span })
  }
  return { ...p, district, education, skills, facts }
}
