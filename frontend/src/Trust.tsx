import { useCallback, useEffect, useState } from 'react'
import { api, type TrustReports } from './api'
import { useUi } from './ui-context'
import { canDo } from './trustLogic'
import { invalidateTrust } from './TrustBits'
import { modelLabel } from './modelLabel'
import './trust.css'

const CHECK_HI: Record<string, string> = { 'rules + AI check': 'नियम + AI जाँच', 'rules-only check': 'सिर्फ़ नियमों से जाँच' }
const SAVED = { en: 'saved AI answer', hi: 'पहले सहेजा गया AI उत्तर' }

const L = {
  en: { kicker: 'Organiser · trust', title: 'Reports and held drives.', sub: 'A report holds a drive at once so it stops appearing for young people. A hold is a pause for a person to check, not a verdict. Release it with a written resolution.', only: 'This screen is for the organiser role (demo role switch, not authentication).',
    held: 'Held drives', scam: 'Postings held by the scam shield', scamNone: 'No posting is held by the scam shield.', scamSub: 'Auto-held because the text matches common job and internship scams. Young people see only a lock. Check it, then release with a written note.', sample: 'synthetic sample', none: 'No drive is on hold.', reports: 'Reports', noReports: 'No reports yet.', resolution: 'Resolution note (required)', release: 'Release', releasing: 'Releasing…', since: 'held since', count: 'reports', releases: 'Released', synthetic: 'Synthetic demo data · not affiliated with MY Bharat or any government body',
    cat: { asks_money: 'Asks for money', fake_organiser: 'Fake organiser', unsafe: 'Unsafe', other: 'Something else' } as Record<string, string> },
  hi: { kicker: 'आयोजक · विश्वास', title: 'शिकायतें और रोके गए अभियान।', sub: 'शिकायत मिलते ही अभियान रुक जाता है और युवाओं को दिखना बंद हो जाता है। रोक एक विराम है ताकि कोई व्यक्ति जाँच सके; यह फ़ैसला नहीं है। लिखित समाधान-टिप्पणी के साथ रोक हटाएँ।', only: 'यह स्क्रीन आयोजक भूमिका के लिए है (डेमो भूमिका, लॉगिन नहीं)।',
    held: 'रोके गए अभियान', scam: 'स्कैम-शील्ड द्वारा रोकी गई पोस्टिंग', scamNone: 'कोई पोस्टिंग स्कैम-शील्ड ने नहीं रोकी।', scamSub: 'पोस्टिंग का टेक्स्ट नौकरी और इंटर्नशिप की आम ठगी से मिलता-जुलता है, इसलिए अपने-आप रोकी गई। युवाओं को सिर्फ़ ताला दिखता है। जाँचें, फिर लिखित टिप्पणी के साथ रोक हटाएँ।', sample: 'काल्पनिक नमूना', none: 'कोई अभियान रोक पर नहीं।', reports: 'शिकायतें', noReports: 'अभी कोई शिकायत नहीं।', resolution: 'समाधान की टिप्पणी (ज़रूरी)', release: 'रोक हटाएँ', releasing: 'हटा रहे हैं…', since: 'रोक कब से', count: 'शिकायतें', releases: 'हटाई गई रोकें', synthetic: 'काल्पनिक डेमो डेटा · माय भारत या किसी सरकारी संस्था से संबद्ध नहीं',
    cat: { asks_money: 'पैसे माँगता है', fake_organiser: 'फ़र्ज़ी आयोजक', unsafe: 'असुरक्षित', other: 'कुछ और' } as Record<string, string> },
}

export default function Trust() {
  const { lang, actions } = useUi()
  const t = L[lang]
  const allowed = canDo(actions, 'read_reports')
  const [data, setData] = useState<TrustReports | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const load = useCallback(() => { api.trustReports().then(setData).catch(e => setError(e.message)) }, [])
  useEffect(() => { if (allowed) load() }, [allowed, load])
  const release = async (id: string) => {
    setBusy(id); setError('')
    try { await api.releaseDrive(id, notes[id] ?? ''); invalidateTrust(); setNotes(n => ({ ...n, [id]: '' })); load() } catch (e) { setError((e as Error).message) } finally { setBusy('') }
  }
  return <div className="page-shell trust-page">
    <div className="page-intro"><span className="kicker">{t.kicker}</span><h1>{t.title}</h1><p>{t.sub}</p></div>
    {!allowed ? <div className="callout" role="note">{t.only}</div> : <>
      {error && <div className="callout bad" role="alert">{error}</div>}
      <section className="work-panel" aria-labelledby="th"><h2 id="th">{t.held}</h2>
        {!data || data.held.length === 0 ? <p className="empty-state">{t.none}</p> : <ul className="trust-list">{data.held.map(h => <li key={h.task_id} className="trust-item">
          <div><b>{h.title}</b> <small>({h.task_id}) · {t.since} {h.since} · {h.report_count} {t.count}</small></div>
          <div className="release-row"><input type="text" aria-label={t.resolution} placeholder={t.resolution} value={notes[h.task_id] ?? ''} maxLength={500} onChange={e => setNotes(n => ({ ...n, [h.task_id]: e.target.value }))} />
            <button type="button" className="btn" disabled={busy === h.task_id || !(notes[h.task_id] ?? '').trim()} onClick={() => release(h.task_id)}>{busy === h.task_id ? t.releasing : t.release}</button></div>
        </li>)}</ul>}
      </section>
      <section className="work-panel" aria-labelledby="ts" data-testid="scam-held"><h2 id="ts">{t.scam}</h2><p>{t.scamSub}</p>
        {!data || !data.scam_held?.length ? <p className="empty-state">{t.scamNone}</p> : <ul className="trust-list">{data.scam_held.map(h => <li key={h.opportunity_id} className="trust-item" data-opp={h.opportunity_id}>
          <div><b>{h.title}</b> <small>({h.opportunity_id}{h.synthetic_sample ? ` · ${t.sample}` : ''})</small></div>
          {h.check && <p className="small-caveat" data-testid="scam-check" title={h.ai?.model ?? undefined} data-ai-source={h.ai_source ?? "rules"}>{lang === 'hi' ? (CHECK_HI[h.check] ?? h.check) : h.check}{h.ai?.model ? ` · ${modelLabel(h.ai.model)}` : ''}{h.ai_source === 'saved' ? ` · ${SAVED[lang]}` : ''}{typeof h.ai?.scam_likelihood === 'number' ? ` · AI ${Math.round(h.ai.scam_likelihood * 100)}%` : ''}</p>}
          <ul className="scam-signals">{h.signals.map(s => <li key={s.code} data-code={s.code}>{lang === 'hi' ? s.hi : s.en} <small>({s.evidence})</small></li>)}</ul>
          <div className="release-row"><input type="text" aria-label={t.resolution} placeholder={t.resolution} value={notes[h.opportunity_id] ?? ''} maxLength={500} onChange={e => setNotes(n => ({ ...n, [h.opportunity_id]: e.target.value }))} />
            <button type="button" className="btn" data-testid="scam-release" disabled={busy === h.opportunity_id || !(notes[h.opportunity_id] ?? '').trim()} onClick={() => release(h.opportunity_id)}>{busy === h.opportunity_id ? t.releasing : t.release}</button></div>
        </li>)}</ul>}
      </section>
      <section className="work-panel" aria-labelledby="tr"><h2 id="tr">{t.reports}</h2>
        {!data || data.reports.length === 0 ? <p className="empty-state">{t.noReports}</p> : <ul className="trust-list">{data.reports.map((r, i) => <li key={i} className="trust-item"><div><b>{t.cat[r.category] ?? r.category}</b> <small>{r.task_id} · {r.ts}</small></div>{r.note && <p>{r.note}</p>}</li>)}</ul>}
      </section>
      {data && data.releases.length > 0 && <section className="work-panel" aria-labelledby="trl"><h2 id="trl">{t.releases}</h2><ul className="trust-list">{data.releases.map((r, i) => <li key={i} className="trust-item"><div><b>{r.task_id}</b> <small>{r.ts}</small></div><p>{r.resolution}</p></li>)}</ul></section>}
      <p className="small-caveat">{t.synthetic}</p>
    </>}
  </div>
}
