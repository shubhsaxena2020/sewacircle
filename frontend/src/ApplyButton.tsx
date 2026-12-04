import { useState } from 'react'
import { api, getLastProfile, type Application } from './api'
import { getYouthId } from './applyLogic'
import { useUi } from './ui-context'
import './apply.css'

const L = {
  en: { apply: 'Apply', applying: 'Applying…', applied: 'Applied · see My applications below', conflict: 'Slot clash', limit: 'Too many applications', noProfile: 'Press "Show my top projects" first so the application carries your profile.' },
  hi: { apply: 'आवेदन करें', applying: 'आवेदन हो रहा है…', applied: 'आवेदन हो गया · नीचे "मेरे आवेदन" देखें', conflict: 'समय टकराव', limit: 'बहुत अधिक आवेदन', noProfile: 'पहले "मेरी शीर्ष परियोजनाएँ दिखाएँ" दबाएँ ताकि आवेदन में आपकी प्रोफ़ाइल जाए।' },
}

/** Real Apply button for a MatchCard. The slot_conflict / too_many_active message (B4) shows inline in a callout. */
export default function ApplyButton({ taskId }: { taskId: string }) {
  const { lang } = useUi()
  const t = L[lang]
  const [done, setDone] = useState<Application | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<{ code?: string; message: string } | null>(null)
  const go = async () => {
    const profile = getLastProfile()
    if (!profile) { setErr({ message: t.noProfile }); return }
    setBusy(true); setErr(null)
    try { setDone(await api.apply(getYouthId(), profile, taskId, lang)); window.dispatchEvent(new Event('sewa-apps-changed')) }
    catch (e) { setErr({ code: (e as { code?: string }).code, message: (e as Error).message }) }
    finally { setBusy(false) }
  }
  return <div className="apply-box">
    <button className={`btn ${done ? 'ghost' : ''}`} onClick={go} disabled={busy || !!done}>{done ? t.applied : busy ? t.applying : t.apply}</button>
    {err && <p className="apply-callout callout bad" role="alert" data-code={err.code ?? 'error'}>{err.code && <b>{err.code === 'slot_conflict' ? t.conflict : t.limit}</b>}{err.message}</p>}
  </div>
}
