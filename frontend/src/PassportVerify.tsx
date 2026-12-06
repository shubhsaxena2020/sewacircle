import { useEffect, useState } from 'react'
import { useLocation, useParams } from 'react-router'
import { useUi } from './ui-context'
import { ApiError } from './api'
import { agent, errText, MOCK, passportById } from './portalApi'
import { formatIst, hasConfirmedHours, parsePassportHash } from './pathwayLogic'
import type { Passport } from './portalTypes'
import './pathway.css'

const L = {
  en: { kicker: 'Seva Passport', title: 'Check a passport', sub: 'This page checks the signature on a Seva Passport. It never shows a name, only a pseudonym and the verified hours.', checking: 'Checking…', valid: 'Valid · signed by SevaSetu (demo key)', validEmpty: 'Valid signature · no host-confirmed hours yet (signed by SevaSetu, demo key)', noHours: 'No host-confirmed hours yet', invalid: 'Not valid', revoked: 'Revoked: the holder deleted their data, so this passport is no longer valid.', unreadable: 'the link does not contain a readable passport', id: 'Passport ID', label: 'Pseudonym', hours: 'Verified hours', entries: 'Confirmed work', skills: 'Skills shown', issued: 'Issued', demo: 'Demo signing key. Not a government or employer credential.' },
  hi: { kicker: 'सेवा पासपोर्ट', title: 'पासपोर्ट जाँचें', sub: 'यह पेज सेवा पासपोर्ट का हस्ताक्षर जाँचता है। यह कभी नाम नहीं दिखाता, केवल छद्म नाम और सत्यापित घंटे।', checking: 'जाँच हो रही है…', valid: 'मान्य · सेवासेतु द्वारा हस्ताक्षरित (डेमो कुंजी)', validEmpty: 'मान्य हस्ताक्षर · होस्ट से पुष्ट घंटे अभी नहीं (सेवासेतु द्वारा हस्ताक्षरित, डेमो कुंजी)', noHours: 'अभी कोई होस्ट-पुष्ट घंटे नहीं', invalid: 'मान्य नहीं', revoked: 'रद्द: धारक ने अपना डेटा मिटा दिया है, इसलिए यह पासपोर्ट अब मान्य नहीं है।', unreadable: 'लिंक में पढ़ने योग्य पासपोर्ट नहीं है', id: 'पासपोर्ट आईडी', label: 'छद्म नाम', hours: 'सत्यापित घंटे', entries: 'पुष्ट कार्य', skills: 'दिखाए गए कौशल', issued: 'जारी', demo: 'डेमो हस्ताक्षर कुंजी। यह सरकारी या नियोक्ता प्रमाणपत्र नहीं है।' },
}
type Entry = { title?: string; role?: string | null; hours?: number }

export default function PassportVerify() {
  const { lang } = useUi()
  const t = L[lang]
  const { id } = useParams()
  const { hash } = useLocation()
  const [pass, setPass] = useState<Passport | null>(null)
  const [result, setResult] = useState<{ valid: boolean; reason: string; revoked?: boolean } | null>(null)
  useEffect(() => {
    let live = true
    setPass(null); setResult(null)
    // A link with a hash carries the passport itself (mock mode, older links). A bare /passport/:id link, as the QR carries, is
    // fetched from the server by id; either way the signature is then checked server-side.
    const parsed = parsePassportHash(hash)
    const source = parsed ? Promise.resolve(parsed) : (id && !MOCK ? passportById(id) : Promise.reject(new Error(t.unreadable)))
    source.then(got => {
      if (!live) return
      setPass(got.passport)
      return agent.verifyPassport(got.raw).then(r => { if (live) setResult(r) })
    }).catch(e => { if (live) setResult(e instanceof ApiError && e.code === 'revoked' ? { valid: false, revoked: true, reason: e.message } : { valid: false, reason: errText(e) }) })
    return () => { live = false }
  }, [hash, id, t.unreadable])
  const claims = (pass?.claims ?? {}) as { label?: string; hours?: number; entries?: (Entry & { skills?: string[] })[]; skills?: string[] }
  const empty = !!result?.valid && !hasConfirmedHours(claims)
  const skills = claims.skills ?? [...new Set((claims.entries ?? []).flatMap(e => e.skills ?? []))]
  return <div className="page-shell passport-page">
    <div className="page-intro"><span className="kicker">{t.kicker}</span><h1>{t.title}</h1><p>{t.sub}</p></div>
    <div className="pv-wrap">
      <div className={`pv-verdict ${result ? (result.valid ? 'ok' : 'bad') : ''}`} role="status" aria-live="polite" data-testid="verify-result" data-empty={empty ? 'true' : undefined} data-state={result ? (result.revoked ? 'revoked' : result.valid ? 'valid' : 'invalid') : 'checking'}>
        {!result ? t.checking : result.valid ? (empty ? t.validEmpty : t.valid) : result.revoked ? t.revoked : `${t.invalid}: ${result.reason}`}
      </div>
      {pass && result?.valid && <dl className="pv-claims">
        <div><dt>{t.id}</dt><dd>{pass.passport_id || id}</dd></div>
        {claims.label && <div><dt>{t.label}</dt><dd>{claims.label}</dd></div>}
        {claims.hours != null && <div><dt>{t.hours}</dt><dd data-testid="verify-hours">{empty ? t.noHours : claims.hours}</dd></div>}
        <div><dt>{t.issued}</dt><dd><span data-testid="passport-issued">{formatIst(String(pass.issued_at), lang)}</span></dd></div>
        {claims.entries && claims.entries.length > 0 && <div><dt>{t.entries}</dt><dd><ul>{claims.entries.map((e, i) => <li key={i}>{e.title} · {e.role ?? 'Volunteer'} · {e.hours} h</li>)}</ul></dd></div>}
        {skills.length > 0 && <div><dt>{t.skills}</dt><dd>{skills.join(', ')}</dd></div>}
      </dl>}
      <p className="small-caveat">{t.demo}</p>
    </div>
  </div>
}
