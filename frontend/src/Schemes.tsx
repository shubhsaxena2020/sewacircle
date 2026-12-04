import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useUi } from './ui-context'
import { errText, getYouthId, portal } from './portalApi'
import { groupSchemes, S, setAnswer, VERDICTS, type Declared, type FieldKey, type SchemeCheck, type SchemeResult } from './schemesLogic'
import type { Profile } from './portalTypes'
import './schemes.css'

/** Scheme eligibility checker: every verdict is explained rule by rule. The extra answers live in this component's state only. */
export default function Schemes() {
  const { lang } = useUi()
  const t = S[lang]
  const youthId = getYouthId()
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [declared, setDeclared] = useState<Declared>({})
  const [res, setRes] = useState<SchemeCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => { portal.getProfile(youthId).then(setProfile).catch(e => { setProfile(null); setErr(errText(e)) }) }, [youthId])
  useEffect(() => {
    if (!profile) return
    let live = true
    setBusy(true); setErr('')
    portal.schemesCheck(youthId, lang, declared).then(r => { if (live) setRes(r) }).catch(e => { if (live) setErr(errText(e)) }).finally(() => { if (live) setBusy(false) })
    return () => { live = false }
  }, [profile, youthId, lang, declared])

  const groups = res ? groupSchemes(res.schemes) : null
  const card = (s: SchemeResult) => <article key={s.id} className={`sc-card v-${s.verdict}`} data-scheme={s.id} data-verdict={s.verdict}>
    <h4>{s.name}</h4>
    <p className="sc-sum">{s.summary}</p>
    <ul className="sc-rules" aria-label={t.rules}>{s.rules.map((r, i) => <li key={i} data-status={r.status} data-rule={r.type}>
      <span className={`sc-st st-${r.status}`}>{t.status[r.status]}</span> <span className="sc-text">{r.text}</span>{r.approximate && <em className="sc-approx"> ({t.approx})</em>}</li>)}</ul>
    <p className="sc-docs"><b>{t.docs}:</b> {s.documents.join(', ')}</p>
    <p className="sc-link"><a href={s.source_url} target="_blank" rel="noopener noreferrer" data-testid="scheme-site">{t.site}: {s.source_url.replace(/^https:\/\//, '')}</a> <small>· {s.checked ? t.checkedOn(s.checked_on) : `${t.unchecked} (${s.checked_on})`} · <a href={s.source_page} target="_blank" rel="noopener noreferrer" data-testid="scheme-page">{t.pageLink}</a></small></p>
    {s.status_note && <p className="sc-status small-caveat" data-testid="scheme-status-note">{s.status_note}</p>}
  </article>

  return <div className="page-shell schemes-page">
    <div className="page-intro"><span className="kicker">{t.kicker}</span><h1>{t.title}</h1><p>{t.sub}</p></div>
    {res && <p className="callout sc-disclaimer" role="note" data-testid="schemes-disclaimer"><b>{res.disclaimer}</b></p>}
    {profile === null && <p className="empty-state">{t.noProfile} <Link to="/profile">{t.toProfile}</Link></p>}
    {err && <div className="callout bad" role="alert">{t.err} {err}</div>}
    {profile && !res && !err && <p className="empty-state">{t.loading}</p>}
    {res && groups && <div className="sc-layout" data-busy={busy ? 'true' : 'false'}>
      <div className="sc-groups">{VERDICTS.map(v => <section key={v} className="work-panel sc-group" data-testid={`group-${v}`} aria-labelledby={`sc-h-${v}`}>
        <h2 id={`sc-h-${v}`}>{t.groups[v]} <span className="sc-n" data-testid={`count-${v}`}>{groups[v].length}</span></h2>
        <p className="sc-hint">{t.groupHint[v]}</p>
        {groups[v].length === 0 ? <p className="wi-none">{t.none}</p> : groups[v].map(card)}
      </section>)}</div>
      <aside className="work-panel sc-ask" data-testid="schemes-ask" aria-labelledby="sc-ask-h">
        <h2 id="sc-ask-h">{t.askH}</h2>
        <p className="sc-hint" data-testid="schemes-privacy">{res.privacy}</p>
        {res.questions.map(q => <fieldset key={q.field} className="chips sc-q" data-field={q.field}><legend>{q.label}{q.needed_by.length > 0 && <small> · {t.forScheme(q.needed_by.length)}</small>}</legend>
          {q.options.map(o => <button type="button" key={o.value} data-field={q.field} data-value={o.value} className={`pick ${declared[q.field as FieldKey] === o.value ? 'on' : ''}`} aria-pressed={declared[q.field as FieldKey] === o.value}
            onClick={() => setDeclared(d => setAnswer(d, q.field, o.value))}>{o.label}</button>)}
        </fieldset>)}
        {Object.keys(declared).length > 0 && <button type="button" className="text-link" data-testid="schemes-clear" onClick={() => setDeclared({})}>{t.clear}</button>}
      </aside>
    </div>}
  </div>
}
