import { useCallback, useEffect, useState } from 'react'
import { api, MOCK, type Applicant, type ApplicantsResult } from './api'
import { portal } from './portalApi'
import type { Opportunity } from './portalTypes'
import { computeTimeline } from './applyLogic'
import MatchBreakdown from './MatchBreakdown'
import { badgeFor, organiserNudge } from './responseLogic'
import { useUi } from './ui-context'
import Teams from './Teams'
import type { TaskSpec } from './types'
import './apply.css'

const L = {
  en: {
    kicker: 'For organisers and hosts', title: 'Who applied, and why they match.', sub: 'Each applicant is shown by pseudonym with the same transparent score the youth saw: skills 40, time 25, distance 20, interest 15. You decide; nothing is automatic.',
    note: 'Pseudonymous, synthetic: labels are derived from a demo id in the youth\'s browser, never a name. The role switch is a demo, not authentication.',
    drive: 'Drive or opportunity', drives: 'Volunteer drives', others: 'Other opportunities', passport: 'Seva Passport', valid: 'valid', invalid: 'not valid', hrs: 'verified hours', byAgent: 'sent by the youth agent', none: 'No applications for this drive yet.', band: 'Age band', skills: 'Skills', role: 'Best-fit role', check: 'host check needed', hostChecked: 'I checked this safety skill in person (host check)', travelOk: 'They confirmed they can travel this far',
    inCrew: 'In crew', standby: 'Standby', notNeeded: 'Not needed this time', reason: 'Reason (required for "Not needed")', reasonShown: 'Reason', attended: 'Mark attended', hostConfirm: 'Confirm contribution',
    respNote: 'This is your own reply score, shown to youth on every card of yours. Numbers marked sample are invented demo history.', readonly: 'This role can read applicants but not decide.', refresh: 'Refresh', blocked: 'This role may not read applicants. Switch the demo role to organiser or host.',
    status: { applied: 'Applied', seen: 'Seen', in_crew: 'In crew', standby: 'Standby', not_needed: 'Not needed', confirmed: 'Confirmed by youth', attended: 'Attended', host_confirmed: 'Host-confirmed', withdrawn: 'Withdrawn' } as Record<string, string>,
  },
  hi: {
    kicker: 'आयोजकों और होस्ट के लिए', title: 'किसने आवेदन किया और क्यों मेल खाता है।', sub: 'हर आवेदक छद्म नाम से दिखता है और वही पारदर्शी स्कोर जो युवा ने देखा: कौशल 40, समय 25, दूरी 20, रुचि 15। निर्णय आपका है, कुछ भी स्वचालित नहीं।',
    note: 'छद्म नाम, काल्पनिक डेटा: लेबल युवा के ब्राउज़र की डेमो आईडी से बनता है, नाम नहीं। रोल स्विच डेमो है, प्रमाणीकरण नहीं।',
    drive: 'अभियान या अवसर', drives: 'स्वयंसेवा अभियान', others: 'अन्य अवसर', passport: 'सेवा पासपोर्ट', valid: 'मान्य', invalid: 'मान्य नहीं', hrs: 'सत्यापित घंटे', byAgent: 'युवा के एजेंट द्वारा भेजा', none: 'इस अभियान के लिए अभी कोई आवेदन नहीं।', band: 'आयु वर्ग', skills: 'कौशल', role: 'सबसे उपयुक्त भूमिका', check: 'होस्ट जाँच ज़रूरी', hostChecked: 'मैंने यह सुरक्षा कौशल खुद जाँचा (होस्ट जाँच)', travelOk: 'उन्होंने पुष्टि की कि वे इतनी दूर आ सकते हैं',
    inCrew: 'टीम में', standby: 'प्रतीक्षा सूची', notNeeded: 'इस बार ज़रूरत नहीं', reason: 'कारण ("ज़रूरत नहीं" के लिए आवश्यक)', reasonShown: 'कारण', attended: 'उपस्थित दर्ज करें', hostConfirm: 'योगदान की पुष्टि करें',
    respNote: 'यह आपका अपना जवाब-स्कोर है, जो युवाओं को आपके हर कार्ड पर दिखता है। "नमूना" वाली संख्याएँ डेमो के लिए गढ़ा इतिहास हैं।', readonly: 'यह भूमिका आवेदक देख सकती है, निर्णय नहीं ले सकती।', refresh: 'ताज़ा करें', blocked: 'इस भूमिका को आवेदक देखने की अनुमति नहीं। रोल आयोजक या होस्ट चुनें।',
    status: { applied: 'आवेदन किया', seen: 'देखा गया', in_crew: 'टीम में', standby: 'प्रतीक्षा सूची', not_needed: 'ज़रूरत नहीं', confirmed: 'युवा ने पुष्टि की', attended: 'उपस्थित', host_confirmed: 'होस्ट ने पुष्टि की', withdrawn: 'वापस लिया' } as Record<string, string>,
  },
}

function ApplicantCard({ a, weights, can, busy, onDecide, onAttended, onHostConfirm }: {
  a: Applicant; weights: Record<string, number>; can: (action: string) => boolean; busy: boolean
  onDecide: (d: 'in_crew' | 'standby' | 'not_needed', reason: string, lifts: { host_checked: boolean; travel_confirmed: boolean }) => void; onAttended: () => void; onHostConfirm: () => void
}) {
  const { lang } = useUi()
  const t = L[lang]
  const [reason, setReason] = useState('')
  const [hostChecked, setHostChecked] = useState(false)
  const [travelOk, setTravelOk] = useState(false)
  // Same rules as the solver: no consent (or minors not allowed) blocks seating; a self-declared safety skill needs a ticked
  // host check; beyond the drive's travel limit needs the organiser to confirm the person can travel. Each tick is recorded.
  const blocks = a.crew_blocks ?? (a.crew_block ? [a.crew_block] : [])
  const has = (code: string) => blocks.some(b => b.code === code)
  const seatBlocked = blocks.some(b => !((b.code === 'needs_host_check' && hostChecked) || (b.code === 'beyond_travel_limit' && travelOk)))
  const lifts = { host_checked: hostChecked, travel_confirmed: travelOk }
  const steps = computeTimeline(a.timeline, a.status)
  const reachedLabel = (key: string, status: string) => key === 'decision' ? t.status[status] : t.status[key]
  return <article className="applicant match-card" data-applicant={a.id} data-status={a.status}>
    <div className="applicant-head"><div><h3>{a.label}</h3><small>{t.band} {a.age_band} · {a.district}</small></div><span className="app-pill">{t.status[a.status] ?? a.status}</span><strong className="match-pct">{a.percent}%</strong></div>
    <MatchBreakdown parts={a.parts} weights={weights} lang={lang} />
    {a.best_role && <p className="match-role"><span>{t.role}</span> {a.best_role}{a.host_check_needed && <em> · {t.check}</em>}</p>}
    <ul className="match-reasons">{a.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
    {a.skills.length > 0 && <p className="small-caveat">{t.skills}: {a.skills.join(', ')}</p>}
    {a.passport && <p className="small-caveat applicant-passport" data-testid="applicant-passport" data-valid={a.passport.valid ? 'true' : 'false'}>{t.passport} <b>{a.passport.passport_id}</b>: {a.passport.valid ? t.valid : `${t.invalid} (${a.passport.reason})`} · {a.passport.hours} {t.hrs}</p>}
    {a.submitted_by === 'agent' && <p className="small-caveat">{t.byAgent}</p>}
    <p className="small-caveat">{steps.filter(s => s.state === 'done' || s.state === 'negative').map(s => reachedLabel(s.key, s.status)).join(' → ')}{a.status === 'withdrawn' ? ` → ${t.status.withdrawn}` : ''}</p>
    {a.reason && <p className="small-caveat">{t.reasonShown}: {a.reason}</p>}
    {a.status === 'seen' && blocks.map(b => <p key={b.code} className="callout bad crew-block" data-testid="crew-block" data-code={b.code}>{b[lang]}</p>)}
    {a.status === 'seen' && can('decide_applicant') && has('needs_host_check') && <label className="check-row"><input type="checkbox" data-testid="host-checked" checked={hostChecked} onChange={e => setHostChecked(e.target.checked)} /> {t.hostChecked}</label>}
    {a.status === 'seen' && can('decide_applicant') && has('beyond_travel_limit') && <label className="check-row"><input type="checkbox" data-testid="travel-confirmed" checked={travelOk} onChange={e => setTravelOk(e.target.checked)} /> {t.travelOk}</label>}
    {a.status === 'seen' && can('decide_applicant') && <div className="applicant-decide">
      <button className="btn" disabled={busy || seatBlocked} onClick={() => onDecide('in_crew', reason, lifts)}>{t.inCrew}</button>
      <button className="btn" disabled={busy || seatBlocked} onClick={() => onDecide('standby', reason, lifts)}>{t.standby}</button>
      <button className="btn ghost" disabled={busy} onClick={() => onDecide('not_needed', reason, { host_checked: false, travel_confirmed: false })}>{t.notNeeded}</button>
      <input type="text" aria-label={t.reason} placeholder={t.reason} value={reason} onChange={e => setReason(e.target.value)} />
    </div>}
    {a.status === 'confirmed' && can('mark_attended') && <div className="applicant-decide"><button className="btn" disabled={busy} onClick={onAttended}>{t.attended}</button></div>}
    {a.status === 'attended' && can('host_confirm_application') && <div className="applicant-decide"><button className="btn" disabled={busy} onClick={onHostConfirm}>{t.hostConfirm}</button></div>}
  </article>
}

export default function Applicants() {
  const { lang, actions = [] } = useUi()
  const t = L[lang]
  const can = (action: string) => actions.includes(action)
  const [tasks, setTasks] = useState<TaskSpec[]>([])
  const [others, setOthers] = useState<Opportunity[]>([])
  const [taskId, setTaskId] = useState('')
  const [data, setData] = useState<ApplicantsResult | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { api.tasks().then(ts => { setTasks(ts); setTaskId(prev => prev || ts[0]?.id || '') }).catch(e => setError((e as Error).message)) }, [])
  useEffect(() => { if (!MOCK) portal.opportunities({ types: [], district: '', remoteOnly: false, minPay: 0, q: '' }).then(o => setOthers(o.filter(x => x.type !== 'volunteer_drive'))).catch(() => undefined) }, [])
  const load = useCallback(() => {
    if (!taskId) return
    const isDrive = tasks.some(x => x.id === taskId)
    ;(isDrive ? api.applicants(taskId) : api.opportunityApplicants(taskId)).then(d => { setData(d); setError('') }).catch(e => { setData(null); setError((e as { status?: number }).status === 403 ? t.blocked : (e as Error).message) })
  }, [taskId, tasks, t.blocked])
  useEffect(() => { load(); const id = setInterval(load, 5000); return () => clearInterval(id) }, [load])
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); setError(''); try { await fn(); load() } catch (e) { setError((e as Error).message) } finally { setBusy(false) } }
  return <div className="page-shell applicants-page">
    <div className="page-intro"><span className="kicker">{t.kicker}</span><h1>{t.title}</h1><p>{t.sub}</p><p className="small-caveat" data-testid="pseudonymous-note">{t.note}</p>{error && <div className="callout bad" role="alert">{error}</div>}</div>
    <section className="work-panel" aria-labelledby="ap-list">
      <div className="drive-pick">
        <label className="field"><span>{t.drive}</span><select aria-label={t.drive} value={taskId} onChange={e => setTaskId(e.target.value)}><optgroup label={t.drives}>{tasks.map(x => <option key={x.id} value={x.id}>{x.title} · {x.district}</option>)}</optgroup>{others.length > 0 && <optgroup label={t.others}>{others.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</optgroup>}</select></label>
        <button className="text-button" onClick={load}>{t.refresh}</button>
      </div>
      <h2 id="ap-list">{data?.task_title ?? (data as { title?: string } | null)?.title ?? t.drive}</h2>
      {(() => { const b = badgeFor(data?.org_response, lang), nudge = organiserNudge(data?.org_response, lang); return b && <div className="resp-head" data-testid="resp-head">
        <span className={`resp-badge resp-${b.tier}`} data-testid="resp-badge" data-tier={b.tier} title={b.tooltip} tabIndex={0}><i aria-hidden="true" />{b.text}</span>
        {nudge && <p className="resp-nudge" data-testid="resp-organiser-nudge" role="status">{nudge}</p>}
        <small className="small-caveat">{t.respNote}</small></div> })()}
      {!can('decide_applicant') && actions.length > 0 && <p className="small-caveat">{t.readonly}</p>}
      {data && data.applicants.length === 0 ? <p className="empty-state">{t.none}</p> : <div className="applicant-list">{data?.applicants.map(a => <ApplicantCard key={a.id} a={a} weights={data.weights} can={can} busy={busy}
        onDecide={(d, r, lifts) => run(() => api.decideApplicant(a.id, d, r, { lang, ...lifts }))} onAttended={() => run(() => api.markAttended(a.id))} onHostConfirm={() => run(() => api.hostConfirmApplication(a.id))} />)}</div>}
    </section>
    {can('form_teams') && <Teams opportunityId={taskId} />}
  </div>
}
