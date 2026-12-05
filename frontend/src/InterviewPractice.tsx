import { useEffect, useRef, useState } from 'react'
import { errText, portal } from './portalApi'
import { aiAfterCoach, aiAfterOpen, aiAfterPolish, aiAfterScore, basisKind, appendTranscript, bandOf, deltaFor, history, loadAttempts, MAX_ANSWER_CHARS, practiseAgain, progress, recordResult, saveAttempts, signed, speechLocaleFor, SPEECH_LOCALES, aiBlockedLabel, T, type AiTip, type Attempt, type IQuestions, type IScore, type Lang } from './interviewLogic'
import './interview.css'

type Props = { youthId: string; oppId: string; lang: Lang; onClose: () => void }

// The browser's speech recogniser (Chrome, Edge, Safari). Absent in Firefox: the textarea is always there, so nothing depends on it.
/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
const speechCtor = (): any => (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition

/** Practise-an-interview panel for one opportunity. Private: nothing here touches matching, applying or the record; attempts stay in this tab. */
export default function InterviewPractice({ youthId, oppId, lang, onClose }: Props) {
  const t = T[lang]
  const [data, setData] = useState<IQuestions | null>(null)
  const [err, setErr] = useState('')
  const [qAi, setQAi] = useState<AiTip>('idle')                              // the polished question set: still coming, or the model did not reword them
  const [attempts, setAttempts] = useState<Attempt[]>(() => loadAttempts(youthId, oppId))
  const [answers, setAnswers] = useState<Record<string, string>>(() => { const a = loadAttempts(youthId, oppId); return Object.fromEntries(Object.entries(a[a.length - 1].results).map(([q, r]) => [q, r.answer])) })
  const [full, setFull] = useState<Record<string, IScore>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [ai, setAi] = useState<Record<string, 'pending' | 'none'>>({})        // per question: the coach's tips are still coming, or it did not answer
  const aiSeq = useRef<Record<string, number>>({})
  const aiCount = useRef(0)                                                  // never reset, so a stale answer can not match a later request
  const alive = useRef(true)
  const [listening, setListening] = useState<string | null>(null)
  const [micErr, setMicErr] = useState('')
  const [locale, setLocale] = useState<string>(speechLocaleFor(lang))
  const rec = useRef<{ stop: () => void } | null>(null)
  const root = useRef<HTMLElement>(null)
  const speech = !!speechCtor()
  const cur = attempts[attempts.length - 1]

  // Two phases: the rules questions (or the precomputed polished set) show at once; the polished set is fetched next and replaces them when it arrives.
  useEffect(() => {
    let live = true; setData(null); setErr(''); setQAi('idle')
    portal.interviewQuestions(youthId, oppId).then(d => {
      if (!live) return
      setData(d); setQAi(aiAfterOpen(d))
      if (!d.ai_pending) return
      portal.interviewQuestionsAi(youthId, oppId).then(p => { if (!live) return; const { tip, merge } = aiAfterPolish(p); if (merge) setData(p); setQAi(tip) }).catch(() => { if (live) setQAi('none') })
    }).catch(e => { if (live) setErr(errText(e)) })
    return () => { live = false }
  }, [youthId, oppId])
  useEffect(() => { root.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, [oppId])
  useEffect(() => saveAttempts(youthId, oppId, attempts), [youthId, oppId, attempts])
  useEffect(() => () => { try { rec.current?.stop() } catch { /* already stopped */ } }, [])
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])

  // Two phases: the rules score and rubric show at once; the AI coach's tips are fetched next and replace the rules tips when they arrive.
  // aiSeq makes a late answer harmless: it is dropped if the same question was scored again, "Practise again" was pressed, or the panel closed.
  const askCoach = async (qid: string, answer: string, seq: number) => {
    const current = () => alive.current && aiSeq.current[qid] === seq
    try {
      const s = await portal.interviewScoreAi(youthId, oppId, qid, answer, lang)
      if (!current()) return
      const { tip, merge } = aiAfterCoach(s)
      if (merge) { setFull(f => ({ ...f, [qid]: s })); setAttempts(a => recordResult(a, qid, answer, s)) }
      setAi(a => { const { [qid]: _gone, ...rest } = a; return tip === 'none' ? { ...rest, [qid]: tip } : rest })
    } catch { if (current()) setAi(a => ({ ...a, [qid]: aiAfterCoach(null).tip as 'none' })) }
  }
  const score = async (qid: string) => {
    const answer = (answers[qid] ?? '').trim()
    if (!answer) { setErr(t.empty); return }
    setBusy(qid); setErr('')
    const seq = aiSeq.current[qid] = ++aiCount.current
    setAi(a => { const { [qid]: _gone, ...rest } = a; return rest })
    try {
      const s = await portal.interviewScore(youthId, oppId, qid, answer, lang)
      setFull(f => ({ ...f, [qid]: s })); setAttempts(a => recordResult(a, qid, answer, s))
      if (aiAfterScore(s) === 'pending') { setAi(a => ({ ...a, [qid]: 'pending' })); void askCoach(qid, answer, seq) }
    } catch (e) { setErr(errText(e)) } finally { setBusy(null) }
  }
  const startMic = (qid: string) => {
    const R = speechCtor(); if (!R) return
    setMicErr('')
    try {
      const r = new R(); r.lang = locale; r.interimResults = false; r.continuous = false
      /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
      r.onresult = (e: any) => { let heard = ''; for (let i = e.resultIndex ?? 0; i < e.results.length; i++) if (e.results[i].isFinal !== false) heard += ' ' + e.results[i][0].transcript; if (heard.trim()) setAnswers(a => ({ ...a, [qid]: appendTranscript(a[qid] ?? '', heard) })) }
      r.onerror = () => setMicErr(t.micError)
      r.onend = () => setListening(null)
      rec.current = r; setListening(qid); r.start()
    } catch { setListening(null); setMicErr(t.micError) }
  }
  const stopMic = () => { try { rec.current?.stop() } catch { /* already stopped */ } setListening(null) }
  const again = () => { stopMic(); setAttempts(practiseAgain); setAnswers({}); setFull({}); setErr(''); aiSeq.current = {}; setAi({}) }

  const prog = progress(attempts)
  const scored = Object.keys(cur.results).length
  return <section ref={root} className="work-panel mi-panel" data-testid="mi-panel" data-opp={oppId} data-attempt={cur.n} aria-labelledby="mi-h">
    <div className="mi-head"><div><h2 id="mi-h">{t.title}{data ? `: ${data.opportunity.title}` : ''}</h2></div><button type="button" className="btn ghost" onClick={() => { stopMic(); onClose() }} data-testid="mi-close">{t.close}</button></div>
    <p className="callout mi-private" role="note" data-testid="mi-private">{t.private}</p>
    <div aria-live="polite">{err && <div className="callout bad" role="alert" data-testid="mi-error">{err}</div>}</div>
    {!data && !err && <p className="empty-state">{t.loading}</p>}
    {data && <>
      <p className="small-caveat" data-testid="mi-basis" data-ai-source={data.ai_source ?? 'rules'} data-ai-pending={qAi === 'pending'}>{t.basedOn} · {{ polishing: t.aiPolishing, ai: t.ai, aiSaved: t.aiSaved, rules: t.rules }[basisKind(data, qAi)]} · {data.has_record ? t.yourRecord : t.noRecord}</p>
      {data.ai_blocked && <p className="small-caveat" data-testid="mi-ai-blocked" data-code={data.ai_blocked.code}>{aiBlockedLabel(data.ai_blocked, lang)}</p>}
      <div className="mi-bar">
        <span className="mi-attempt" data-testid="mi-attempt">{t.attempt} {cur.n}</span>
        {speech ? <fieldset className="chips mi-lang"><legend>{t.micLang}</legend>{(Object.values(SPEECH_LOCALES)).map(l => <button type="button" key={l} className={`pick ${locale === l ? 'on' : ''}`} aria-pressed={locale === l} data-testid={`mi-lang-${l}`} onClick={() => setLocale(l)}>{l}</button>)}</fieldset>
          : <p className="small-caveat" data-testid="mi-nomic">{t.noMic}</p>}
      </div>
      {micErr && <p className="callout bad" role="alert" data-testid="mi-mic-error">{micErr}</p>}
      {prog.points.length > 0 && <div className="mi-progress" data-testid="mi-progress" data-change={prog.change ?? ''}><b>{t.progress}</b>
        {prog.points.map((p, i) => <span key={p.n}>{i > 0 && ' → '}{t.attempt} {p.n}: <b>{p.avg}</b></span>)}{prog.change !== null && <span className="mi-change"> ({t.change} {signed(prog.change)})</span>}</div>}
      <ol className="mi-questions">{data.questions.map(q => {
        const res = cur.results[q.id], f = full[q.id], d = deltaFor(attempts, q.id), h = history(attempts, q.id)
        return <li key={q.id} className="mi-q" data-testid="mi-q" data-qid={q.id} data-kind={q.kind}>
          <p className="mi-text" data-testid="mi-text">{q.text[lang]}</p>
          <p className="mi-source" data-testid="mi-source" data-source-kind={q.source.kind} data-field={q.source.field}>{t.from}: <b>{q.source.kind === 'record' ? t.fromRecord : t.fromPosting}</b> ({q.source.label[lang]}){q.source.quote && <> · <q>{q.source.quote}</q></>}{q.source.fact_id && <> · {q.source.fact_id}</>}</p>
          <label className="field"><span>{t.answerLabel}</span>
            <textarea rows={4} maxLength={MAX_ANSWER_CHARS} value={answers[q.id] ?? ''} data-testid="mi-answer" onChange={e => setAnswers(a => ({ ...a, [q.id]: e.target.value }))} /></label>
          <div className="mi-actions">
            {speech && (listening === q.id ? <button type="button" className="btn ghost" data-testid="mi-stop" onClick={stopMic}>{t.stop}</button> : <button type="button" className="btn ghost" data-testid="mi-mic" onClick={() => startMic(q.id)} disabled={listening !== null}>🎤 {t.mic}</button>)}
            <button type="button" className="btn" data-testid="mi-score" onClick={() => score(q.id)} disabled={busy !== null}>{busy === q.id ? t.scoring : t.score}</button>
          </div>
          {res && <div className={`mi-result band-${res.band}`} data-testid="mi-result" data-score={res.score} data-band={res.band} data-ai-state={ai[q.id] ?? 'idle'}>
            <p className="mi-score"><b data-testid="mi-score-value">{res.score}</b> <small>{t.outOf}</small> · <span className="mi-band">{t[bandOf(res.score)]}</span>
              {d !== null && <span className="mi-delta" data-testid="mi-delta" data-delta={d}> · {signed(d)} {t.was}: {h[h.length - 2].score}</span>}</p>
            {f && <ul className="mi-rubric" aria-label={t.rubricTitle}>{f.rubric.map(r => <li key={r.key}><span>{r.label[lang]}</span><i className="mi-meter"><i style={{ width: `${(r.score / r.max) * 100}%` }} /></i><b>{r.score}/{r.max}</b></li>)}</ul>}
            <h4>{t.tips}</h4>
            <ul className="mi-tips" data-testid="mi-tips">{res.tips.map((x, i) => <li key={i}>{x[lang]}</li>)}</ul>
            {(f?.ai_blocked ?? data.ai_blocked) && <p className="small-caveat" data-testid="mi-ai-waiting">{aiBlockedLabel(f?.ai_blocked ?? data.ai_blocked, lang)}</p>}
            {ai[q.id] === 'pending' && <p className="small-caveat mi-ai-wait" role="status" data-testid="mi-ai-pending">{t.aiWait}</p>}
            {ai[q.id] === 'none' && <p className="small-caveat" data-testid="mi-ai-none">{t.aiNone}</p>}
            {res.comment && <p className="small-caveat" data-testid="mi-comment" data-ai-source={res.ai_source ?? 'rules'}>{res.comment[lang]} · {res.ai_source === 'saved' ? t.fromModelSaved : t.fromModel}</p>}
          </div>}
        </li>
      })}</ol>
      <div className="mi-foot"><button type="button" className="btn" data-testid="mi-again" onClick={again} disabled={scored === 0}>{t.again}</button></div>
    </>}
  </section>
}
