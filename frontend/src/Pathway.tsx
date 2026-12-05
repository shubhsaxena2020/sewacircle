import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useUi } from './ui-context'
import { errText, getYouthId, portal } from './portalApi'
import { emptyFilters, parseLocked, type PathwayFilters } from './pathwayLogic'
import { fmtPay, PART_LABEL, Ring, TYPE_LABEL, TYPE_ONE } from './pathwayShared'
import { MoneyPromise } from './TrustBits'
import { isScamHold } from './scamLogic'
import { badgeFor, type OrgResponse } from './responseLogic'
import WhatIf from './WhatIf'
import InterviewPractice from './InterviewPractice'
import { practiseFrom, practiseLabel } from './interviewLogic'
import { OPP_TYPES, type OppMatch, type Opportunity, type OppType, type Profile } from './portalTypes'
import './pathway.css'

const L = {
  en: {
    kicker: 'Pathway', title: 'Volunteering opens the next door.', sub: 'Join community drives, get your hours confirmed by a host, and the record unlocks workshops, upskilling, internships, fellowships and jobs. Every card shows why it matches.',
    type: 'Type', all: 'All types', search: 'Search', searchPh: 'role, skill or organisation', district: 'District', anyDistrict: 'Any district (and remote)', remote: 'Remote only', minPay: 'Minimum pay a month (Rs)',
    hours: 'Your verified hours', noProfile: 'Add your profile first so we can explain each match.', toProfile: 'Go to My profile', results: (n: number) => `${n} opportunities`, none: 'Nothing matches these filters.',
    improve: 'To raise this match', sample: 'Sample', modelled: 'modelled on', samplePosted: 'posted in this demo', by: 'by', start: 'Starts', duration: 'Duration', weeks: 'weeks', seats: 'Seats left', deadline: 'Apply by', pay: 'Pay',
    locked: 'Locked', unlock: 'How to unlock', unlockHint: (n: number) => `Volunteer drives and workshops are the way to earn ${n} more verified hour${n === 1 ? '' : 's'}.`, unlockGeneric: 'See suitable drives and workshops.',
    apply: 'Apply', enrol: 'Enrol', optin: 'Join this drive', applied: 'Submitted (demo)', working: 'Sending…', age: 'Age', verifiedBy: 'Verified by', loading: 'Loading…',
    note: 'Non-drive rows are labelled samples modelled on public programmes. Figures are illustrative.',
  },
  hi: {
    kicker: 'पाथवे', title: 'स्वयंसेवा अगला दरवाज़ा खोलती है।', sub: 'सामुदायिक अभियानों में जुड़ें, होस्ट से घंटे पुष्ट करवाएँ, और वही रिकॉर्ड कार्यशाला, कौशल कार्यक्रम, इंटर्नशिप, फ़ेलोशिप और नौकरियाँ खोलता है। हर कार्ड बताता है कि वह क्यों मेल खाता है।',
    type: 'प्रकार', all: 'सभी प्रकार', search: 'खोजें', searchPh: 'भूमिका, कौशल या संस्था', district: 'ज़िला', anyDistrict: 'कोई भी ज़िला (और रिमोट)', remote: 'केवल रिमोट', minPay: 'न्यूनतम मासिक भुगतान (रु)',
    hours: 'आपके सत्यापित घंटे', noProfile: 'पहले अपनी प्रोफ़ाइल जोड़ें ताकि हम हर मेल समझा सकें।', toProfile: 'मेरी प्रोफ़ाइल पर जाएँ', results: (n: number) => `${n} अवसर`, none: 'इन फ़िल्टर से कुछ नहीं मिला।',
    improve: 'मेल बढ़ाने के लिए', sample: 'नमूना', modelled: 'आधारित', samplePosted: 'इस डेमो में पोस्ट किया गया', by: 'संस्था', start: 'शुरू', duration: 'अवधि', weeks: 'सप्ताह', seats: 'शेष सीटें', deadline: 'आवेदन की आख़िरी तारीख', pay: 'भुगतान',
    locked: 'लॉक', unlock: 'कैसे अनलॉक करें', unlockHint: (n: number) => `${n} और सत्यापित घंटे पाने के लिए स्वयंसेवा अभियान और कार्यशालाएँ देखें।`, unlockGeneric: 'उपयुक्त अभियान और कार्यशालाएँ देखें।',
    apply: 'आवेदन करें', enrol: 'नामांकन करें', optin: 'अभियान से जुड़ें', applied: 'भेज दिया (डेमो)', working: 'भेज रहे हैं…', age: 'आयु', verifiedBy: 'सत्यापित', loading: 'लोड हो रहा है…',
    note: 'अभियान के अलावा हर पंक्ति सार्वजनिक कार्यक्रमों पर आधारित नमूना है। आँकड़े उदाहरण मात्र हैं।',
  },
}

type Row = { m: OppMatch; o: Opportunity | undefined }

function Card({ row, rank, t, lang, onApply, state, onUnlock, kindLabel, resp, focused, onPractise }: { onPractise: (id: string) => void; focused?: boolean; resp?: OrgResponse; row: Row; rank: number; t: typeof L.en; lang: 'en' | 'hi'; onApply: (r: Row) => void; state: 'idle' | 'busy' | 'done' | string; onUnlock: (need: number | null) => void; kindLabel: string }) {
  const { m, o } = row
  const locked = !!m.locked
  const held = isScamHold(m.locked)
  const info = parseLocked(m.locked)
  const pay = fmtPay(o?.pay, lang === 'hi')
  const badge = held ? null : badgeFor(resp, lang)
  const verb = m.type === 'volunteer_drive' ? t.optin : m.type === 'workshop' || m.type === 'program' ? t.enrol : t.apply
  return <article tabIndex={-1} className={`match-card pw-card ${locked ? 'is-locked' : ''} ${focused ? 'is-focus' : ''}`} data-focus={focused ? 'true' : 'false'} data-type={m.type}  data-opp={m.opportunity_id} data-locked={locked ? 'true' : 'false'} aria-label={m.title} data-held={held ? 'true' : 'false'}>
    <div className="match-head">
      <span className="match-rank">{String(rank).padStart(2, '0')}</span>
      <div className="match-title"><span className="pw-type">{kindLabel}</span><h3>{m.title}</h3>
        <p>{!held && <>{t.by} {m.org_name}</>}{o && o.type !== 'volunteer_drive' && <> · <span className="pw-sample">{t.sample} · {o.modelled_on ? <>{t.modelled} <a href={o.modelled_on.url} target="_blank" rel="noreferrer noopener">{o.modelled_on.name}</a></> : t.samplePosted}</span></>}</p>
        {badge && <span className={`resp-badge resp-${badge.tier}`} data-testid="resp-badge" data-tier={badge.tier} title={badge.tooltip} tabIndex={0}><i aria-hidden="true" />{badge.text}</span>}</div>
      {locked ? <div className="pw-lock" aria-hidden="true">🔒</div> : <Ring value={m.percent} label={`${m.percent}% match`} />}
    </div>
    {locked && <p className="pw-locked" role="note"><b>{t.locked}:</b> {m.locked}{held ? '' : <>. <button type="button" className="text-link" onClick={() => onUnlock(info?.remaining ?? null)}>{t.unlock}</button></>}</p>}
    {!locked && <>
      <div className="match-bar" aria-hidden="true">{m.parts.map(p => <span key={p.key} className={`seg seg-${p.key}`} style={{ flexGrow: p.score || 0.0001 }} title={`${PART_LABEL[lang][p.key] ?? p.key} ${p.score}/${p.weight}`} />)}</div>
      <ul className="match-parts">{m.parts.map(p => <li key={p.key}><i className={`dot seg-${p.key}`} />{PART_LABEL[lang][p.key] ?? p.key} <b>{p.score}</b>/{p.weight}</li>)}{m.response_note && <li className="match-nudge" data-testid="resp-nudge">{m.response_note}</li>}</ul>
      <ul className="match-reasons">{m.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
      {m.improve && <p className="match-improve"><span>{t.improve}:</span> {m.improve}</p>}
    </>}
    {o && <dl className="pw-facts">
      {pay && <div><dt>{t.pay}</dt><dd>{pay}</dd></div>}
      {o.duration_weeks != null && <div><dt>{t.duration}</dt><dd>{o.duration_weeks} {t.weeks}</dd></div>}
      {o.start_date && <div><dt>{t.start}</dt><dd>{o.start_date}</dd></div>}
      {o.seats != null && <div><dt>{t.seats}</dt><dd>{Math.max(0, o.seats - o.seats_taken)}</dd></div>}
      {o.deadline && <div><dt>{t.deadline}</dt><dd>{o.deadline}</dd></div>}
    </dl>}
    {!locked && <button type="button" className={`btn ${state === 'done' ? 'ghost' : ''}`} onClick={() => onApply(row)} disabled={state === 'busy' || state === 'done'}>{state === 'busy' ? t.working : state === 'done' ? t.applied : verb}</button>}
    {!locked && <button type="button" className="btn ghost mi-practise" data-testid="practise-btn" onClick={() => onPractise(m.opportunity_id)}>{practiseLabel(m.type, lang)}</button>}
    <MoneyPromise compact />
    {state && state !== 'idle' && state !== 'busy' && state !== 'done' && <p className="callout bad" role="alert">{state}</p>}
  </article>
}

export default function Pathway() {
  const { lang } = useUi()
  const t = L[lang]
  const youthId = getYouthId()
  const [filters, setFilters] = useState<PathwayFilters>(emptyFilters)
  const [q, setQ] = useState('')
  const [base, setBase] = useState<Opportunity[]>([])
  const [rows, setRows] = useState<Row[]>([])
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [hours, setHours] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [apply, setApply] = useState<Record<string, string>>({})
  const [mine, setMine] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState('')
  const [stats, setStats] = useState<Record<string, OrgResponse>>({})
  const [focusId, setFocusId] = useState<string | null>(null)
  const [sp, setSp] = useSearchParams()
  const practiseId = practiseFrom(sp.toString())          // mock interview: opened from a card's button or from the agent digest link

  useEffect(() => { portal.opportunities(emptyFilters).then(setBase).catch(e => setError(errText(e))); portal.getProfile(youthId).then(setProfile).catch(e => { setProfile(null); setError(errText(e)) }) }, [youthId])
  useEffect(() => { const id = setTimeout(() => setFilters(f => (f.q === q ? f : { ...f, q })), 250); return () => clearTimeout(id) }, [q])
  const load = useCallback(async () => {
    if (!profile) return
    setBusy(true); setError('')
    try {
      const [opps, matches, rec] = await Promise.all([portal.opportunities(filters), portal.match(youthId, lang, filters), portal.record(youthId)])
      portal.responseStats().then(r => setStats(r.stats)).catch(() => undefined)          // a missing score only hides the badge
      const byId = new Map(opps.map(o => [o.id, o]))
      setRows(matches.map(m => ({ m, o: byId.get(m.opportunity_id) })))
      setHours(rec.hours)
      portal.myApplications(youthId).then(l => setMine(Object.fromEntries(l.filter(a => a.status !== 'withdrawn').map(a => [a.opportunity_id || a.task_id, a.status_label])))).catch(() => undefined)
    } catch (e) { setError(errText(e)) } finally { setBusy(false) }
  }, [filters, profile, youthId, lang])
  useEffect(() => { load() }, [load])

  const districts = useMemo(() => [...new Set(base.map(o => o.district).filter((d): d is string => !!d))].sort(), [base])
  const toggleType = (ty: OppType) => setFilters(f => ({ ...f, types: f.types.includes(ty) ? f.types.filter(x => x !== ty) : [...f.types, ty] }))
  const unlock = (need: number | null) => { setFilters(f => ({ ...f, types: ['volunteer_drive', 'workshop'] })); document.getElementById('pw-filters')?.scrollIntoView({ block: 'start' }); setNotice(need != null ? t.unlockHint(need) : t.unlockGeneric) }
  const doApply = async (r: Row) => {
    if (!profile) return
    const id = r.m.opportunity_id
    setApply(a => ({ ...a, [id]: 'busy' }))
    try {
      await portal.apply(youthId, id, lang)
      setApply(a => ({ ...a, [id]: 'done' }))
    } catch (e) { setApply(a => ({ ...a, [id]: errText(e) })) }
  }
  const open = rows.filter(r => !r.m.locked).length
  // "Get it here" in the what-if panel: clear the filters so the card is listed, then scroll to it and flash it
  const openCard = (id: string) => { setQ(''); setFilters(emptyFilters); setFocusId(id) }
  useEffect(() => {
    if (!focusId || busy) return
    const el = document.querySelector<HTMLElement>(`.pw-card[data-opp="${focusId}"]`)
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.focus({ preventScroll: true })
    const id = setTimeout(() => setFocusId(null), 4000)
    return () => clearTimeout(id)
  }, [focusId, busy, rows])

  return <div className="page-shell pathway-page">
    <div className="page-intro"><span className="kicker">{t.kicker}</span><h1>{t.title}</h1><p>{t.sub}</p></div>
    <MoneyPromise />
    <div className="pw-layout">
      <section className="work-panel pw-filters" id="pw-filters" aria-label="Filters">
        <div className="pw-hours"><span>{t.hours}</span><b data-testid="verified-hours">{hours}</b></div>
        <fieldset className="chips"><legend>{t.type}</legend>
          <button type="button" className={`pick ${filters.types.length === 0 ? 'on' : ''}`} aria-pressed={filters.types.length === 0} onClick={() => setFilters(f => ({ ...f, types: [] }))}>{t.all}</button>
          {OPP_TYPES.map(ty => <button type="button" key={ty} data-type={ty} className={`pick ${filters.types.includes(ty) ? 'on' : ''}`} aria-pressed={filters.types.includes(ty)} onClick={() => toggleType(ty)}>{TYPE_LABEL[lang][ty]}</button>)}
        </fieldset>
        <label className="field"><span>{t.search}</span><input type="search" value={q} placeholder={t.searchPh} onChange={e => setQ(e.target.value)} /></label>
        <label className="field"><span>{t.district}</span><select value={filters.district} onChange={e => setFilters(f => ({ ...f, district: e.target.value }))}><option value="">{t.anyDistrict}</option>{districts.map(d => <option key={d} value={d}>{d}</option>)}</select></label>
        <label className="field"><span>{t.minPay}</span><input type="number" min={0} step={500} value={filters.minPay || ''} onChange={e => setFilters(f => ({ ...f, minPay: Number(e.target.value) || 0 }))} /></label>
        <label className="check"><input type="checkbox" checked={filters.remoteOnly} onChange={e => setFilters(f => ({ ...f, remoteOnly: e.target.checked }))} /> {t.remote}</label>
        <p className="small-caveat">{t.note}</p>
      </section>
      <section className="pw-results" aria-labelledby="pw-h">
        {profile && <WhatIf youthId={youthId} lang={lang} currentHours={hours} onOpenCard={openCard} />}
        {profile && practiseId && <InterviewPractice key={practiseId} youthId={youthId} oppId={practiseId} lang={lang} onClose={() => setSp({})} />}
        <h2 id="pw-h">{busy ? t.loading : t.results(rows.length)}</h2>
        <div aria-live="polite" className="pw-live">
          {error && <div className="callout bad" role="alert">{error}</div>}
          {notice && <p className="callout" role="status">{notice}</p>}
          {profile === null && <p className="empty-state">{t.noProfile} <Link to="/profile">{t.toProfile}</Link></p>}
          {profile && !busy && rows.length === 0 && <p className="empty-state">{t.none}</p>}
          {profile && <p className="sr-only">{open} open, {rows.length - open} locked</p>}
        </div>
        <div className="match-list">{rows.map((r, i) => <Card key={r.m.opportunity_id} row={r} rank={i + 1} t={t} lang={lang} kindLabel={TYPE_ONE[lang][r.m.type]} onApply={doApply} state={apply[r.m.opportunity_id] ?? (mine[r.m.opportunity_id] ? 'done' : 'idle')} onUnlock={unlock} resp={r.o ? stats[r.o.org_id] : undefined} focused={focusId === r.m.opportunity_id} onPractise={id => setSp({ practise: id })} />)}</div>
      </section>
    </div>
  </div>
}
