import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError } from './api'
import { formatNumber, formatSlot, type Key } from './i18n'
import { impactApi } from './impactApi'
import { saveText, type ImpactReport as Report, type OmittedField } from './impactLogic'
import { useUi } from './ui-context'
import './impact.css'

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '')
const NO_KEY: Record<OmittedField, [Key, Key]> = {
  date: ['impactNo_date', 'impactWhy_date'], people_reached: ['impactNo_people_reached', 'impactWhy_people_reached'], standby: ['impactNo_standby', 'impactWhy_standby'],
  skills_built: ['impactNo_skills_built', 'impactWhy_skills_built'], first_time: ['impactNo_first_time', 'impactWhy_first_time'],
}

/** One printable A4 page for organisers and CSR partners. Rules over host-confirmed records; no AI text anywhere. */
export default function ImpactReport() {
  const { taskId = '' } = useParams()
  const { lang, t } = useUi()
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState<{ status: number; message: string } | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true
    setError(null)
    impactApi.get(taskId, lang).then(r => { if (live) setReport(r) }).catch(e => { if (live) { setReport(null); setError({ status: e instanceof ApiError ? e.status : /403/.test(String(e?.message)) ? 403 : 0, message: String(e?.message ?? e) }) } })
    return () => { live = false }
  }, [taskId, lang])

  const n = (v: number, d = 0) => formatNumber(v, lang, d)
  async function download() {
    setBusy(true)
    try { saveText(await impactApi.csv(taskId, lang), `impact-${taskId}.csv`) } catch (e) { setError({ status: 0, message: String((e as Error).message) }) } finally { setBusy(false) }
  }

  const actions = <div className="impact-actions" data-no-print>
    <Link className="button outline" to="/console">{t('impactBack')}</Link>
    <button className="button outline" onClick={() => window.print()} disabled={!report}>{t('impactPrint')}</button>
    <button className="button outline" onClick={download} disabled={!report || busy}>{t('impactCsv')}</button>
  </div>
  if (error) return <div className="page-shell impact-page"><div className="impact-actions" data-no-print><Link className="button outline" to="/console">{t('impactBack')}</Link></div>
    <p role="alert" className="impact-error">{error.status === 403 ? t('impactDenied') : error.message}</p></div>
  if (!report) return <div className="page-shell impact-page"><p>{t('loading')}</p></div>

  const m = report.metrics, r = m.roles
  return <div className="page-shell impact-page">
    {actions}
    <article className="impact-sheet" data-testid="impact-sheet">
      <header>
        <span className="impact-kicker">{t('impactKicker')}</span>
        <h1>{report.drive.title}</h1>
        <p className="impact-meta">{report.drive.block}, {report.drive.district} · {t('impactSlot')}: {formatSlot(report.drive.slot, lang)}</p>
        <p className="impact-lead">{t('impactLead')}</p>
      </header>
      {report.rows.length === 0 && <p className="impact-empty">{t('impactEmpty')}</p>}
      <section className="impact-tiles">
        <div className="impact-tile"><span>{t('impactVolunteers')}</span><b data-testid="impact-volunteers" data-value={m.volunteers.total}>{n(m.volunteers.total)}</b></div>
        <div className="impact-tile"><span>{t('impactHours')}</span><b data-testid="impact-hours" data-value={m.hours_confirmed.total}>{n(m.hours_confirmed.total, 1)}</b>
          {m.volunteers.pathway > 0 && <small>{fill(t('impactSources'), { a: n(m.hours_confirmed.crew_cards, 1), b: n(m.hours_confirmed.pathway, 1) })}</small>}</div>
        {m.first_time && <div className="impact-tile"><span>{t('impactFirstTime')}</span><b data-testid="impact-first-time" data-value={m.first_time.count}>{n(m.first_time.count)}</b><small>{fill(t('impactFirstTimeOf'), { n: n(m.first_time.of) })}</small></div>}
        <div className="impact-tile"><span>{t('impactRoles')}</span><b data-testid="impact-roles-filled" data-value={r.must_filled}>{n(r.must_filled)}/{n(r.must_required)}</b><small>{fill(t('impactRolesOf'), { m: n(r.must_filled), n: n(r.must_required) })}</small></div>
      </section>
      <section className="impact-cols">
        <div>
          <h2>{t('impactRoles')}</h2>
          <table className="impact-table"><thead><tr><th>{t('impactRoleCol')}</th><th>{t('impactRequired')}</th><th>{t('impactConfirmed')}</th></tr></thead>
            <tbody>{r.rows.map(x => <tr key={x.role_id} data-testid="impact-role-row" data-role-id={x.role_id} data-required={x.required} data-filled={x.filled}>
              <td>{x.role} <small>{t(x.priority === 'must' ? 'impactEssential' : 'impactOptional')}</small></td><td>{n(x.required)}</td><td>{n(x.filled)}</td></tr>)}</tbody></table>
        </div>
        <div>
          {m.standby && <><h2>{t('impactStandby')}</h2><p data-testid="impact-standby">{t(m.standby.ready ? 'impactStandbyOk' : 'impactStandbyNo')}{m.standby.stale ? ' ' + t('impactStandbyStale') : ''}</p></>}
          <h2>{t('impactSkillsUsed')}</h2>
          {m.skills_used.length ? <ul className="impact-chips" data-testid="impact-skills-used">{m.skills_used.map(s => <li key={s.id}>{s.label}</li>)}</ul> : <p>{t('impactNone')}</p>}
          {m.skills_built && <><h2>{t('impactSkillsBuilt')}</h2><ul className="impact-chips" data-testid="impact-skills-built">{m.skills_built.map(s => <li key={s.id}>{s.label}</li>)}</ul></>}
          {m.home_districts.length > 0 && <><h2>{t('impactDistricts')}</h2><p>{m.home_districts.map(d => `${d.district} (${n(d.count)})`).join(' · ')}</p></>}
        </div>
      </section>
      <section className="impact-notes">
        {report.excluded_not_confirmed.total > 0 && <p data-testid="impact-excluded">{report.excluded_not_confirmed.total === 1 ? t('impactExcludedOne') : fill(t('impactExcluded'), { n: n(report.excluded_not_confirmed.total) })}</p>}
        {m.confirmed_over_attendance > 0 && <p>{m.confirmed_over_attendance === 1 ? t('impactOverSheetOne') : fill(t('impactOverSheet'), { n: n(m.confirmed_over_attendance) })}</p>}
        <h2>{t('impactNotShown')}</h2>
        <ul data-testid="impact-omitted">{report.omitted.map(o => <li key={o.field} data-field={o.field}><b>{t(NO_KEY[o.field][0])}</b>: {t(NO_KEY[o.field][1])}</li>)}</ul>
      </section>
      <footer data-testid="impact-footer">{report.footer}</footer>
    </article>
  </div>
}
