import { aiErrorMessage } from './aiError'
import { useEffect, useRef, useState } from 'react'
import { useUi } from './ui-context'
import { errText, portal } from './portalApi'
import type { Profile, VoiceChip, VoiceExtract } from './portalTypes'
import { appendTranscript, defaultSpeechLang, getRecognitionCtor, keepGoodChips, micError, normalizeText, removeChip, SPEECH_LANGS, transcriptFromResults, unusedWords, VOICE_L, MAX_TEXT } from './voiceLogic'
import type { MicError, RecognitionLike, SpeechLang } from './voiceLogic'

type Read = Omit<VoiceExtract, 'chips'> & { text: string; chips: VoiceChip[] }

/** "Tell us about yourself": speak (Web Speech API, optional) or type, press Read my words, review the chips, press Confirm.
 *  The typed box is always there; the microphone only fills it. Nothing leaves the browser until "Read my words" and nothing is saved until Confirm. */
export default function VoicePanel({ youthId, profile, onProfile }: { youthId: string; profile: Profile | null; onProfile: (p: Profile) => void }) {
  const { lang } = useUi()
  const t = VOICE_L[lang]
  const [text, setText] = useState('')
  const [usedMic, setUsedMic] = useState(false)
  const [speechLang, setSpeechLang] = useState<SpeechLang>(defaultSpeechLang(lang))
  const [listening, setListening] = useState(false)
  const [micErr, setMicErr] = useState<MicError | null>(null)
  const [read, setRead] = useState<Read | null>(null)
  const [busy, setBusy] = useState<'' | 'read' | 'confirm'>('')
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const rec = useRef<RecognitionLike | null>(null)
  const Ctor = getRecognitionCtor(typeof window === 'undefined' ? undefined : window)
  useEffect(() => () => { rec.current?.abort() }, [])

  const edit = (v: string) => { setText(v.slice(0, MAX_TEXT)); setRead(null); setMsg('') }       // chips belong to the words they were read from
  const speak = () => {
    if (!Ctor) return
    if (rec.current) { rec.current.stop(); return }
    setMicErr(null); setMsg('')
    const r = new Ctor()
    const base = text
    r.lang = speechLang; r.interimResults = true; r.continuous = false
    r.onresult = e => { const { final, interim } = transcriptFromResults(e.results); const heard = [final, interim].filter(Boolean).join(' '); if (heard) { setUsedMic(true); setText(appendTranscript(base, heard).slice(0, MAX_TEXT)); setRead(null) } }
    r.onerror = e => setMicErr(micError(e.error))
    r.onend = () => { rec.current = null; setListening(false) }
    rec.current = r
    try { r.start(); setListening(true) } catch { rec.current = null; setMicErr('other') }
  }
  const extract = async () => {
    setBusy('read'); setError(''); setMsg('')
    try {
      const words = normalizeText(text.trim())
      const out = await portal.voiceExtract({ youth_id: youthId, text: words, lang })
      setRead({ ...out, text: words, chips: keepGoodChips(words, out.chips) })
    } catch (e) { setError(aiErrorMessage(e, lang, errText(e))) } finally { setBusy('') }
  }
  const confirm = async () => {
    if (!read) return
    setBusy('confirm'); setError('')
    try {
      onProfile(await portal.voiceConfirm({ youth_id: youthId, text: read.text, lang, chips: read.chips, input: usedMic ? 'voice' : 'typed' }))
      setRead(null); setText(''); setUsedMic(false); setMsg(t.added)
    } catch (e) { setError(errText(e)) } finally { setBusy('') }
  }
  const notUsed = read ? unusedWords(read.text, read.chips) : []
  const micMsg = !Ctor ? t.micOff : micErr === 'denied' ? t.micDenied : micErr === 'none' ? t.micNone : micErr === 'network' ? t.micNetwork : micErr ? t.micOther : ''

  return <section className="work-panel pf-voice" aria-labelledby="pf-v" data-testid="voice-panel">
    <h2 id="pf-v">{t.title}</h2><p className="small-caveat">{t.sub}</p>
    <div className="vp-bar">
      <fieldset className="vp-langs" aria-label={t.speakLang}><legend>{t.speakLang}</legend>
        {SPEECH_LANGS.map(l => <button type="button" key={l} className={`pick ${speechLang === l ? 'on' : ''}`} aria-pressed={speechLang === l} data-testid={`voice-lang-${l}`} disabled={listening} onClick={() => setSpeechLang(l)}>{l === 'hi-IN' ? 'हिन्दी' : 'English'}</button>)}</fieldset>
      {Ctor && <button type="button" className={`btn ghost ${listening ? 'vp-live' : ''}`} onClick={speak} aria-pressed={listening} data-testid="voice-mic">{listening ? t.stop : t.speak}</button>}
      {listening && <span className="vp-status" role="status" data-testid="voice-listening">{t.listening}</span>}
    </div>
    <div aria-live="polite">{micMsg && <p className="callout" role="status" data-testid="voice-mic-msg">{micMsg}</p>}</div>
    {Ctor && <p className="small-caveat">{t.micPrivacy}</p>}
    <label className="field"><span>{t.textLbl}</span>
      <textarea rows={4} maxLength={MAX_TEXT} value={text} placeholder={t.placeholder} onChange={e => edit(e.target.value)} data-testid="voice-text" lang={speechLang === 'hi-IN' ? 'hi' : 'en'} /></label>
    <div className="pw-actions"><button type="button" className="btn" onClick={extract} disabled={busy !== '' || !text.trim()} data-testid="voice-extract">{busy === 'read' ? t.reading : t.read}</button></div>
    <div aria-live="polite">{error && <div className="callout bad" role="alert">{error}</div>}{msg && <p className="callout" role="status" data-testid="voice-added">{msg}</p>}</div>

    {read && <div className="vp-read" data-testid="voice-result" data-source={read.source}>
      <h3>{t.chips}</h3><p className="small-caveat">{t.chipsHint}</p>
      <p className="small-caveat" data-testid="voice-note" data-ai-source={read.ai_source ?? read.source}>{read.ai_source === 'saved' && <><span className="tag" data-testid="voice-saved-tag">{t.savedTag}</span> </>}{read.note}{read.redactions > 0 ? ` (${read.redactions} ${t.hidden})` : ''}{read.dropped > 0 ? ` (${read.dropped} ${t.dropped})` : ''}</p>
      {notUsed.length > 0 && <p className="small-caveat" data-testid="voice-unused" title={t.notUsedHint}>{t.notUsed}: {notUsed.join(', ')}</p>}
      {read.chips.length === 0 ? <p className="empty-state" data-testid="voice-empty">{t.empty}</p> :
        <ul className="vp-chips" data-testid="voice-chips">{read.chips.map((c, i) => <li key={`${c.kind}:${c.start}:${c.value}`} className="vp-chip" data-testid="voice-chip" data-kind={c.kind} data-value={c.value}>
          <span className="vp-kind">{t.kind[c.kind] ?? c.kind}</span> <b>{c.value}</b>{c.duration ? <span className="vp-dur"> · {c.duration}</span> : null}
          <q className="vp-span" data-testid="voice-span" lang={speechLang === 'hi-IN' ? 'hi' : 'en'}>{c.span}</q>
          <button type="button" className="vp-x" onClick={() => setRead(r => r && { ...r, chips: removeChip(r.chips, i) })} aria-label={`${t.remove}: ${c.value}`} data-testid="voice-chip-remove">×</button></li>)}</ul>}
      <div className="pw-actions"><button type="button" className="btn" onClick={confirm} disabled={busy !== '' || read.chips.length === 0 || !profile} data-testid="voice-confirm">{busy === 'confirm' ? t.confirming : t.confirm}</button>
        <button type="button" className="btn ghost" onClick={() => setRead(null)} disabled={busy !== ''}>{t.again}</button></div>
      {!profile && <p className="small-caveat">{t.needProfile}</p>}
    </div>}
  </section>
}
