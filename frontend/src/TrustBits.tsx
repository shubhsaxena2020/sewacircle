import { useEffect, useState } from 'react'
import { api, type TrustDrive } from './api'
import { useUi } from './ui-context'
import { badgeKind, NOTE_MAX, REPORT_CATEGORIES, type ReportCategory } from './trustLogic'
import './trust.css'

const L = {
  en: {
    strip: 'SevaSetu never asks for money to join a drive. If anyone does, report the drive.',
    verified: 'Verified by District Youth Office (demo)', unverified: 'Not verified yet',
    report: 'Report', cancel: 'Cancel', send: 'Send report', sending: 'Sending…', category: 'What is wrong?', note: 'Note (optional, max 500 characters; do not add phone numbers)',
    done: 'Reported. This drive is on hold while it is reviewed.',
    cat: { asks_money: 'Asks for money', fake_organiser: 'Fake organiser', unsafe: 'Unsafe', other: 'Something else' } as Record<ReportCategory, string>,
  },
  hi: {
    strip: 'सेवासेतु किसी अभियान में जुड़ने के लिए कभी पैसे नहीं माँगता। कोई माँगे तो इस अभियान की शिकायत करें।',
    verified: 'ज़िला युवा कार्यालय द्वारा सत्यापित (डेमो)', unverified: 'अभी सत्यापित नहीं',
    report: 'शिकायत करें', cancel: 'रद्द करें', send: 'शिकायत भेजें', sending: 'भेज रहे हैं…', category: 'क्या गड़बड़ है?', note: 'टिप्पणी (वैकल्पिक, अधिकतम 500 अक्षर; फ़ोन नंबर न लिखें)',
    done: 'शिकायत दर्ज हुई। जाँच पूरी होने तक यह अभियान रोक पर है।',
    cat: { asks_money: 'पैसे माँगता है', fake_organiser: 'फ़र्ज़ी आयोजक', unsafe: 'असुरक्षित', other: 'कुछ और' } as Record<ReportCategory, string>,
  },
}

const PROMISE = { en: 'SevaSetu never asks you for money. If anyone does, report it.', hi: 'सेवासेतु आपसे कभी पैसे नहीं माँगता। कोई माँगे तो शिकायत करें।' }
/** The persistent money promise: a banner on the Pathway page and a one-line note on every opportunity card. */
export function MoneyPromise({ compact = false }: { compact?: boolean }) {
  const { lang } = useUi()
  return compact
    ? <p className="money-note" data-testid="money-note">{PROMISE[lang]}</p>
    : <p className="trust-strip money-promise" role="note" data-testid="money-promise"><span aria-hidden="true">₹✕</span><span><b>{PROMISE[lang]}</b></span></p>
}

export function TrustStrip() {
  const { lang } = useUi()
  return <p className="trust-strip" role="note"><span aria-hidden="true">◉</span><span>{L[lang].strip}</span></p>
}

// One shared fetch for every card on the page; cleared when a report or release changes what the server says.
let cache: Promise<Record<string, TrustDrive>> | null = null
export const invalidateTrust = () => { cache = null }
function loadTrust() { return cache ??= api.trustDrives().catch(() => { cache = null; return {} as Record<string, TrustDrive> }) }

export function VerifiedBadge({ taskId }: { taskId: string }) {
  const { lang } = useUi()
  const [info, setInfo] = useState<TrustDrive>()
  useEffect(() => { let on = true; loadTrust().then(m => { if (on) setInfo(m[taskId]) }); return () => { on = false } }, [taskId])
  const kind = badgeKind(info)
  if (kind === 'unknown') return null
  const t = L[lang]
  return <p className={`verified-badge ${kind}`} title={info?.verified_by ?? undefined}><span aria-hidden="true">{kind === 'verified' ? '✓' : '○'}</span>{kind === 'verified' ? t.verified : t.unverified}</p>
}

export function ReportDrive({ taskId }: { taskId: string }) {
  const { lang } = useUi()
  const t = L[lang]
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState<ReportCategory>('asks_money')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')
  const send = async () => {
    setBusy(true); setError('')
    try { await api.reportDrive(taskId, category, note, lang); invalidateTrust(); setDone(true); setOpen(false) } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  if (done) return <div className="report-drive"><p className="report-done" role="status">{t.done}</p></div>
  return <div className="report-drive">
    {!open && <button type="button" className="text-button" onClick={() => setOpen(true)}>{t.report}</button>}
    {open && <form onSubmit={e => { e.preventDefault(); void send() }}>
      <fieldset><legend>{t.category}</legend>{REPORT_CATEGORIES.map(c => <label key={c} className="radio"><input type="radio" name={`rc-${taskId}`} value={c} checked={category === c} onChange={() => setCategory(c)} />{t.cat[c]}</label>)}</fieldset>
      <label className="field"><span>{t.note}</span><textarea value={note} maxLength={NOTE_MAX} onChange={e => setNote(e.target.value)} /></label>
      {error && <div className="callout bad" role="alert">{error}</div>}
      <div className="report-actions"><button type="submit" className="btn" disabled={busy}>{busy ? t.sending : t.send}</button><button type="button" className="text-button" onClick={() => setOpen(false)}>{t.cancel}</button></div>
    </form>}
  </div>
}
