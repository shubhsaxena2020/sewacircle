// Organiser panel: form balanced teams for a community project, read why each person was placed, lock or swap people and re-solve, confirm.
import { useEffect, useRef, useState } from 'react'
import { ApiError } from './api'
import { useUi } from './ui-context'
import { teamsApi } from './teamsApi'
import { EXPERIENCED_HOURS, metricLines, modeLabel, skillName, swapChoices, TEAM_SIZES, TL, type TeamOpp, type TeamsView } from './teamsLogic'
import './teams.css'

export default function Teams({ opportunityId }: { opportunityId?: string }) {
  const { lang } = useUi()
  const t = TL[lang]
  const [opps, setOpps] = useState<TeamOpp[]>([])
  const [oppId, setOppId] = useState('')
  const [size, setSize] = useState(4)
  const [view, setView] = useState<TeamsView | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const lastProp = useRef('')

  useEffect(() => { teamsApi.opportunities().then(r => setOpps(r.opportunities)).catch(e => setError((e as Error).message)) }, [])
  // follow the page's own drive picker, but only when IT changes (a refreshed list must not undo the organiser's choice here)
  useEffect(() => { if (opportunityId && opportunityId !== lastProp.current && opps.some(o => o.id === opportunityId)) { lastProp.current = opportunityId; setOppId(opportunityId) } }, [opportunityId, opps])
  useEffect(() => { if (!oppId && opps.length) setOppId(opps[0].id) }, [oppId, opps])
  const formed = opps.find(o => o.id === oppId)?.formed ?? false
  useEffect(() => {
    if (!oppId) return
    if (!formed) { setView(null); setError(''); return }   // nothing formed yet: ask for no view, so no 404 on every Applicants page
    let live = true
    teamsApi.get(oppId).then(v => { if (live) { setView(v); setSize(v.target_size) } }).catch(e => { if (live && !(e instanceof ApiError && e.status === 404)) setError(e.message) })
    return () => { live = false }
  }, [oppId, formed])

  const run = async (fn: () => Promise<TeamsView>) => {
    setBusy(true); setError('')
    try { setView(await fn()); teamsApi.opportunities().then(r => setOpps(r.opportunities)).catch(() => undefined) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const cur = opps.find(o => o.id === oppId)
  const title = (o: TeamOpp) => `${o.title} (${o.applicants} ${t.applicants})`

  return <section className="work-panel teams-panel" aria-labelledby="teams-h" data-testid="teams-panel">
    <span className="kicker">{t.kicker}</span>
    <h2 id="teams-h">{t.title}</h2>
    <p className="small-caveat">{t.sub}</p>
    {error && <div className="callout bad" role="alert">{error}</div>}
    <div className="teams-bar">
      <label className="field"><span>{t.pick}</span><select data-testid="teams-select" value={oppId} onChange={e => setOppId(e.target.value)}>{opps.map(o => <option key={o.id} value={o.id}>{title(o)}</option>)}</select></label>
      <label className="field"><span>{t.size}</span><select data-testid="teams-size" value={size} onChange={e => setSize(Number(e.target.value))}>{TEAM_SIZES.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <button className="btn" data-testid="teams-form" disabled={busy || !oppId} onClick={() => run(() => teamsApi.form(oppId, size))}>{busy ? t.busy : view ? t.resolve : t.form}</button>
    </div>
    {cur && cur.applicants === 0 && <p className="empty-state">{t.none}</p>}
    {!view && cur && cur.applicants > 0 && <p className="empty-state">{t.notFormed}</p>}
    {view && <>
      <p className="teams-rule" data-testid="teams-rule" data-rule={view.rule}><b>{t.rule}:</b> {view.rule_text[lang]} <small>({modeLabel(view.mode, lang)})</small></p>
      <dl className="teams-metrics" data-testid="teams-metrics" aria-label={t.metrics}>{metricLines(view.metrics, lang).map(m => <div key={m.key} data-metric={m.key}><dt>{m.label}</dt><dd>{m.value}</dd></div>)}</dl>
      {view.notes.map(n => <p key={n} className="small-caveat">{n}</p>)}
      <div className="teams-grid">{view.teams.map(team => <article className="team-card" key={team.index} data-testid="team-card" data-team={team.index}>
        <header><h3>{t.team} {team.index}</h3>
          <p className="team-skills">{team.covered.map(s => <span key={s} className="tag ok" data-covered>{skillName(view, s, lang)}</span>)}{team.uncovered.map(s => <span key={s} className="tag miss" data-uncovered>{t.missing}: {skillName(view, s, lang)}</span>)}</p></header>
        <ul>{team.members.map(m => <li key={m.app_id} data-testid="team-member" data-app={m.app_id} data-locked={m.locked}>
          <div className="member-head"><b>{m.label}</b><span className={`tag ${m.first_timer ? 'new' : 'exp'}`}>{m.first_timer ? t.firstTimer : t.experienced} · {m.hours} {t.hours}</span>{m.locked && <span className="tag lock">{t.locked}</span>}<small>{m.district}</small></div>
          <p className="member-why" data-testid="member-why">{m.explain[lang]}</p>
          <div className="member-actions">
            <button className="text-button" data-testid="lock-btn" disabled={busy} onClick={() => run(() => teamsApi.lock(oppId, m.app_id, m.locked ? null : team.index))}>{m.locked ? t.unlock : t.lock}</button>
            <select aria-label={`${t.swap} ${m.label}`} data-testid="swap-select" disabled={busy} value="" onChange={e => e.target.value && run(() => teamsApi.swap(oppId, m.app_id, e.target.value))}>
              <option value="">{t.swapNone}</option>{swapChoices(view, m.app_id).map(c => <option key={c.app_id} value={c.app_id}>{t.team} {c.team} · {c.label}</option>)}</select>
          </div></li>)}</ul></article>)}</div>
      {view.excluded.length > 0 && <div className="teams-excluded" data-testid="teams-excluded"><h3>{t.excluded}</h3><ul>{view.excluded.map(x => <li key={x.app_id}><b>{x.label}</b> · {x.reason[lang]}</li>)}</ul></div>}
      <div className="teams-confirm">
        {view.confirmed ? <p className="callout ok" role="status" data-testid="teams-confirmed">{t.confirmed}</p> : <button className="btn" data-testid="teams-confirm" disabled={busy} onClick={() => run(() => teamsApi.confirm(oppId))}>{t.confirm}</button>}
        <small className="small-caveat">{EXPERIENCED_HOURS} {t.hours} = {t.experienced}.</small>
      </div>
    </>}
  </section>
}
