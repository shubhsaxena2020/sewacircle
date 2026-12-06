import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useUi } from './ui-context'
import { errText, getYouthId, portal } from './portalApi'
import { ApiError } from './api'
import { consentAction, pick, STATUS_TONE } from './guardianLogic'
import DataRights from './DataRights'
import type { GuardianSummary } from './portalTypes'
import './pathway.css'

const L = {
  en: {
    kicker: 'Guardian view', title: 'What the agent does for this young person, in plain words.', sub: 'For a parent or guardian of someone under 18. Everything here is read from saved details. No AI wrote it.',
    mandate: 'What the agent may and may not do', consent: 'Consent', how: 'How to change consent', opps: 'What the agent has suggested',
    give: 'Give consent', withdraw: 'Withdraw consent', saving: 'Saving…', since: 'Recorded at', loading: 'Loading…',
    what: 'What it is', by: 'Run by', where: 'Where', when: 'When', hours: 'Hours', money: 'Money', inPerson: 'In person', does: 'What the young person would do',
    notMinor: 'The guardian view is only for people under 18.', toProfile: 'Back to My profile', noProfile: 'Make a profile first.',
  },
  hi: {
    kicker: 'अभिभावक दृश्य', title: 'एजेंट इस युवा के लिए क्या करता है, सरल शब्दों में।', sub: '18 साल से कम उम्र के युवा के माता-पिता या अभिभावक के लिए। यहाँ सब कुछ सहेजी गई जानकारी से पढ़ा गया है। इसे किसी AI ने नहीं लिखा।',
    mandate: 'एजेंट क्या कर सकता है और क्या नहीं', consent: 'सहमति', how: 'सहमति कैसे बदलें', opps: 'एजेंट ने क्या सुझाया है',
    give: 'सहमति दें', withdraw: 'सहमति वापस लें', saving: 'सहेज रहे हैं…', since: 'दर्ज हुई', loading: 'लोड हो रहा है…',
    what: 'यह क्या है', by: 'कौन चलाता है', where: 'कहाँ', when: 'कब', hours: 'घंटे', money: 'पैसा', inPerson: 'आमने-सामने', does: 'युवा क्या करेगा',
    notMinor: 'अभिभावक दृश्य सिर्फ़ 18 साल से कम उम्र वालों के लिए है।', toProfile: 'मेरी प्रोफ़ाइल पर वापस', noProfile: 'पहले प्रोफ़ाइल बनाइए।',
  },
} as const

export default function Guardian() {
  const { lang } = useUi()
  const t = L[lang]
  const youthId = getYouthId()
  const [g, setG] = useState<GuardianSummary | null>(null)
  const [error, setError] = useState('')
  const [notMinor, setNotMinor] = useState(false)
  const [busy, setBusy] = useState(false)
  const [erased, setErased] = useState(false)   // after "Delete their data" the summary is gone but the receipt stays on screen
  const langRef = useRef(lang)   // the summary carries both languages, so a language switch must not refetch (it flashed "Saving…" on the button)
  langRef.current = lang

  const load = useCallback(async (fn: () => Promise<GuardianSummary>) => {
    setBusy(true); setError('')
    try { setG(await fn()); setNotMinor(false) } catch (e) {
      if (e instanceof ApiError && e.status === 404) { setG(null); setNotMinor(/not applicable/.test(e.message)); setError(/not applicable/.test(e.message) ? '' : L[langRef.current].noProfile) } else setError(errText(e))
    } finally { setBusy(false) }
  }, [])
  useEffect(() => { void load(() => portal.guardian(youthId)) }, [youthId, load])

  const act = g ? consentAction(g.consent.state) : 'grant'
  return <div className="page-shell guardian-page" data-testid="guardian-page">
    <div className="page-intro"><span className="kicker">{t.kicker}</span><h1>{t.title}</h1><p>{t.sub}</p>
      <div aria-live="polite">{error && <div className="callout bad" role="alert">{error}</div>}{notMinor && <p className="callout" role="status" data-testid="guardian-not-minor">{t.notMinor}</p>}</div>
      <p><Link to="/profile" className="btn ghost">{t.toProfile}</Link></p></div>
    {!g && !error && !notMinor && !erased && <p className="small-caveat">{t.loading}</p>}
    {g && <>
      <section className="work-panel" aria-labelledby="gv-consent" data-testid="guardian-consent">
        <h2 id="gv-consent">{t.consent}</h2>
        <p><b data-testid="consent-state" data-state={g.consent.state}>{pick(g.consent.text, lang)}</b></p>
        {g.consent.at && <p className="small-caveat">{t.since}: <span data-testid="consent-at">{g.consent.at}</span></p>}
        <div className="pw-actions"><button type="button" className={act === 'grant' ? 'btn' : 'btn ghost'} data-testid={act === 'grant' ? 'grant-consent' : 'revoke-consent'} disabled={busy}
          onClick={() => void load(() => portal.guardianConsent(youthId, act === 'grant'))}>{busy ? t.saving : act === 'grant' ? t.give : t.withdraw}</button></div>
        <h3>{t.how}</h3><p data-testid="consent-how">{pick(act === 'revoke' ? g.consent.how_to_revoke : g.consent.how_to_grant, lang)}</p>
      </section>
      <section className="work-panel" aria-labelledby="gv-mandate" data-testid="guardian-mandate">
        <h2 id="gv-mandate">{t.mandate}</h2>
        <ul>{g.mandate[lang].map((line, i) => <li key={i}>{line}</li>)}</ul>
      </section>
      <section className="work-panel" aria-labelledby="gv-opps" data-testid="guardian-opps">
        <h2 id="gv-opps">{t.opps}</h2>
        {g.opportunities.length === 0 ? <p className="empty-state" data-testid="guardian-empty">{pick(g.empty_text, lang)}</p> : <ul className="gv-list">
          {g.opportunities.map(o => <li key={o.opportunity_id} className="gv-item" data-testid="guardian-item" data-status={o.status} data-tone={STATUS_TONE[o.status]}>
            <h3>{o.title}</h3>
            <p><b data-testid="item-status">{pick(o.status_text, lang)}</b></p>
            <dl>
              <dt>{t.by}</dt><dd>{o.run_by}</dd>
              <dt>{t.where}</dt><dd>{pick(o.where, lang)}</dd>
              <dt>{t.when}</dt><dd>{pick(o.when, lang)}</dd>
              <dt>{t.hours}</dt><dd>{pick(o.hours, lang)}</dd>
              <dt>{t.money}</dt><dd data-testid="item-money">{pick(o.money, lang)}<br />{pick(o.scam_check, lang)}</dd>
              <dt>{t.inPerson}</dt><dd>{pick(o.in_person_text, lang)}</dd>
              <dt>{t.does}</dt><dd>{pick(o.what_you_do, lang)}</dd>
            </dl></li>)}
        </ul>}
      </section>
      <p className="small-caveat">{g.note}</p>
    </>}
    {(g || erased) && <DataRights youthId={youthId} guardian onErased={() => { setG(null); setErased(true) }} />}
  </div>
}
