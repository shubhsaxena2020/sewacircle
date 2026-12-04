import { useCallback, useEffect, useState } from 'react'
import { api, type Application } from './api'
import { canConfirm, canWithdraw, computeTimeline, getYouthId, type StepKey } from './applyLogic'
import { Link } from 'react-router'
import { formatIst } from './pathwayLogic'
import { expectedLine } from './responseLogic'
import { useUi } from './ui-context'
import './apply.css'

const L = {
  en: {
    title: 'My applications', sub: 'Where each application stands. An organiser reads it, decides, then you confirm. Demo identity on this browser, not a login.', none: 'No applications yet. Apply to a project above.',
    steps: { applied: 'Applied', seen: 'Seen by organiser', confirmed: 'Confirmed', attended: 'Attended', host_confirmed: 'Host-confirmed' } as Record<string, string>,
    decision: { in_crew: 'In crew', standby: 'Standby', not_needed: 'Not needed this time' } as Record<string, string>,
    withdrawn: 'Withdrawn', withdraw: 'Withdraw', confirm: 'Confirm I will come', reasonLabel: 'Organiser says', busy: 'Working…', waiting: 'Waiting',
  },
  hi: {
    title: 'मेरे आवेदन', sub: 'हर आवेदन की स्थिति। आयोजक पढ़ता है, निर्णय लेता है, फिर आप पुष्टि करते हैं। यह इस ब्राउज़र की डेमो पहचान है, लॉगिन नहीं।', none: 'अभी कोई आवेदन नहीं। ऊपर किसी परियोजना में आवेदन करें।',
    steps: { applied: 'आवेदन किया', seen: 'आयोजक ने देखा', confirmed: 'पुष्टि की', attended: 'उपस्थित', host_confirmed: 'होस्ट ने पुष्टि की' } as Record<string, string>,
    decision: { in_crew: 'टीम में', standby: 'प्रतीक्षा सूची', not_needed: 'इस बार ज़रूरत नहीं' } as Record<string, string>,
    withdrawn: 'वापस लिया', withdraw: 'वापस लें', confirm: 'मैं आऊँगा/आऊँगी, पुष्टि करें', reasonLabel: 'आयोजक का कारण', busy: 'हो रहा है…', waiting: 'प्रतीक्षा',
  },
}

export default function MyApplications() {
  const { lang } = useUi()
  const t = L[lang]
  const [apps, setApps] = useState<Application[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const id = getYouthId()
  const refresh = useCallback(() => { api.myApplications(id).then(setApps).catch(e => setError((e as Error).message)) }, [id])
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 5000)   // organiser decisions arrive from another tab/role: poll gently
    window.addEventListener('sewa-apps-changed', refresh)
    return () => { clearInterval(timer); window.removeEventListener('sewa-apps-changed', refresh) }
  }, [refresh])
  const act = async (appId: string, fn: () => Promise<unknown>) => {
    setBusy(appId); setError('')
    try { await fn(); refresh() } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  const label = (key: StepKey, status: string) => key === 'decision' ? t.decision[status] : t.steps[key]
  return <section className="work-panel apps-panel" aria-labelledby="my-apps">
    <h2 id="my-apps">{t.title}</h2>
    <p className="small-caveat">{t.sub}</p>
    {error && <div className="callout bad" role="alert">{error}</div>}
    {apps.length === 0 ? <p className="empty-state">{t.none}</p> : <div className="apps-list">{apps.map(a => {
      const steps = computeTimeline(a.timeline, a.status)
      const closed = a.status === 'withdrawn'
      return <article className="app-item" key={a.id} data-status={a.status}>
        <div className="app-item-head"><div><h3>{a.task_title}</h3><small>{a.district} · {a.match?.percent ?? a.percent ?? 0}%</small></div>
          <span className={`app-pill ${a.status === 'not_needed' ? 'neg' : closed ? 'off' : ''}`}>{closed ? t.withdrawn : label(a.status === 'in_crew' || a.status === 'standby' || a.status === 'not_needed' ? 'decision' : (a.status as StepKey), a.status)}</span></div>
        <ol className="tl" aria-label={t.title}>{steps.map(s => <li key={s.key} className={s.state} data-step={s.key} data-state={s.state}>
          <b>{label(s.key, s.status)}</b>{s.state === 'current' && <small>{t.waiting}</small>}{s.at && <small>{formatIst(s.at, lang)}</small>}
          {s.state === 'negative' && s.note && <small>{t.reasonLabel}: {s.note}</small>}</li>)}</ol>
        {(() => { const e = expectedLine(a.expected_reply, a.status, lang); return e && <p className={`app-expected app-expected-${e.kind}`} data-testid="expected-reply" data-state={e.kind}>{e.text}{e.action && <> <Link to="/pathway">{e.action}</Link></>}</p> })()}
        <div className="app-actions">
          {canConfirm(a.status) && <button className="btn" disabled={busy === a.id} onClick={() => act(a.id, () => api.confirmApplication(a.id, id))}>{t.confirm}</button>}
          {canWithdraw(a.status) && <button className="btn ghost" disabled={busy === a.id} onClick={() => act(a.id, () => api.withdraw(a.id, id))}>{t.withdraw}</button>}
        </div>
      </article>
    })}</div>}
  </section>
}
