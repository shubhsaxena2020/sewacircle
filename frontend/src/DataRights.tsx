import { useState } from 'react'
import { useUi } from './ui-context'
import { errText, portal } from './portalApi'
import { CONFIRM_WORD, exportFileName, exportText, isConfirmed, mayUseDataRights, receiptTotal, saveTextFile, type Erased } from './eraseLogic'

const L = {
  en: {
    title: 'Your data', titleGuardian: 'Data held about this young person',
    sub: 'Download everything SevaSetu holds about you as one file, or delete it. This is a prototype with synthetic data and no login: anyone with this browser can use these buttons.',
    subGuardian: 'A parent or guardian can download or delete everything held about this young person.',
    download: 'Download my data', downloadGuardian: 'Download their data', downloading: 'Preparing…', downloaded: 'Saved as',
    del: 'Delete my data', delGuardian: 'Delete their data',
    warn: 'This removes the profile, verified record, applications, agent history, consent record and issued passports. It cannot be undone. A passport you already shared will show as revoked.',
    type: 'Type DELETE to confirm', confirm: 'Delete everything', cancel: 'Cancel', deleting: 'Deleting…',
    done: 'Your data has been deleted.', doneGuardian: 'The data held about this young person has been deleted.', items: 'items removed', passports: 'passports revoked',
    role: 'Switch the role at the top to Volunteer to use these buttons (demo role, not authentication).',
    ledger: 'The evidence ledger and saved model answers are not tied to a profile, so there is nothing of yours in them to delete.',
  },
  hi: {
    title: 'आपका डेटा', titleGuardian: 'इस युवा के बारे में रखा डेटा',
    sub: 'सेवासेतु के पास आपके बारे में जो कुछ है, उसे एक फ़ाइल में डाउनलोड करें, या मिटा दें। यह सिंथेटिक डेटा वाला प्रोटोटाइप है और इसमें लॉगिन नहीं है: इस ब्राउज़र से कोई भी ये बटन इस्तेमाल कर सकता है।',
    subGuardian: 'माता-पिता या अभिभावक इस युवा के बारे में रखा सारा डेटा डाउनलोड या मिटा सकते हैं।',
    download: 'मेरा डेटा डाउनलोड करें', downloadGuardian: 'उनका डेटा डाउनलोड करें', downloading: 'तैयार हो रहा है…', downloaded: 'इस नाम से सहेजा',
    del: 'मेरा डेटा मिटाएँ', delGuardian: 'उनका डेटा मिटाएँ',
    warn: 'इससे प्रोफ़ाइल, सत्यापित रिकॉर्ड, आवेदन, एजेंट का इतिहास, सहमति का रिकॉर्ड और जारी पासपोर्ट मिट जाएँगे। इसे वापस नहीं किया जा सकता। जो पासपोर्ट आप पहले साझा कर चुके हैं वह "रद्द" दिखेगा।',
    type: 'पुष्टि के लिए DELETE लिखें', confirm: 'सब कुछ मिटाएँ', cancel: 'रद्द करें', deleting: 'मिटा रहे हैं…',
    done: 'आपका डेटा मिटा दिया गया है।', doneGuardian: 'इस युवा के बारे में रखा डेटा मिटा दिया गया है।', items: 'चीज़ें हटाई गईं', passports: 'पासपोर्ट रद्द',
    role: 'ये बटन इस्तेमाल करने के लिए ऊपर भूमिका को वॉलंटियर करें (डेमो भूमिका, प्रमाणीकरण नहीं)।',
    ledger: 'साक्ष्य बही और सहेजे गए मॉडल उत्तर किसी प्रोफ़ाइल से जुड़े नहीं हैं, इसलिए उनमें आपका कुछ मिटाने को नहीं है।',
  },
}

/** "Download my data" and "Delete my data" for one young person. `guardian` switches to the under-18 routes (the guardian page). */
export default function DataRights({ youthId, guardian = false, onErased }: { youthId: string; guardian?: boolean; onErased?: () => void }) {
  const { lang, role } = useUi()
  const t = L[lang]
  const allowed = mayUseDataRights(role)
  const [busy, setBusy] = useState('')
  const [asking, setAsking] = useState(false)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [receipt, setReceipt] = useState<Erased | null>(null)

  const download = async () => {
    setBusy('download'); setError(''); setSaved('')
    try {
      const name = exportFileName(youthId)
      saveTextFile(name, exportText(await portal.exportData(youthId, guardian)))
      setSaved(name)
    } catch (e) { setError(errText(e)) } finally { setBusy('') }
  }
  const erase = async () => {
    setBusy('erase'); setError('')
    try {
      setReceipt(await portal.eraseData(youthId, typed.trim(), guardian)); setAsking(false); setTyped(''); onErased?.()
    } catch (e) { setError(errText(e)) } finally { setBusy('') }
  }

  return <section className="work-panel data-rights" aria-labelledby="dr-h" data-testid="data-rights">
    <h2 id="dr-h">{guardian ? t.titleGuardian : t.title}</h2>
    <p className="small-caveat">{guardian ? t.subGuardian : t.sub}</p>
    {!allowed && <p className="callout" role="status" data-testid="data-role-note">{t.role}</p>}
    <div aria-live="polite">{error && <div className="callout bad" role="alert" data-testid="data-error">{error}</div>}
      {saved && <p className="callout" role="status" data-testid="data-saved">{t.downloaded} <code>{saved}</code></p>}</div>
    {receipt ? <div className="callout" role="status" data-testid="data-erased">
      <p><b>{guardian ? t.doneGuardian : t.done}</b> {receiptTotal(receipt)} {t.items}, {receipt.revoked_passport_ids.length} {t.passports}.</p>
      <p className="small-caveat">{t.ledger}</p></div> : <>
      <div className="pw-actions">
        <button type="button" className="btn ghost" data-testid="download-data" disabled={!allowed || busy !== ''} onClick={() => void download()}>{busy === 'download' ? t.downloading : guardian ? t.downloadGuardian : t.download}</button>
        {!asking && <button type="button" className="btn ghost" data-testid="delete-data" disabled={!allowed || busy !== ''} onClick={() => { setAsking(true); setError('') }}>{guardian ? t.delGuardian : t.del}</button>}
      </div>
      {asking && <div className="dr-confirm" data-testid="delete-confirm">
        <p>{t.warn}</p>
        <label className="field"><span>{t.type}</span><input value={typed} autoComplete="off" data-testid="delete-confirm-input" placeholder={CONFIRM_WORD} onChange={e => setTyped(e.target.value)} /></label>
        <div className="pw-actions">
          <button type="button" className="btn" data-testid="delete-confirm-button" disabled={!isConfirmed(typed) || busy !== ''} onClick={() => void erase()}>{busy === 'erase' ? t.deleting : t.confirm}</button>
          <button type="button" className="btn ghost" data-testid="delete-cancel" disabled={busy !== ''} onClick={() => { setAsking(false); setTyped('') }}>{t.cancel}</button>
        </div></div>}
    </>}
  </section>
}
