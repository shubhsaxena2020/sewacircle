import type { CSSProperties } from 'react'
import type { OppType, Pay } from './portalTypes'

export const TYPE_LABEL: Record<'en' | 'hi', Record<OppType, string>> = {
  en: { volunteer_drive: 'Volunteer drives', workshop: 'Workshops', program: 'Upskilling', internship: 'Internships', fellowship: 'Fellowships', job: 'Jobs' },
  hi: { volunteer_drive: 'स्वयंसेवा अभियान', workshop: 'कार्यशालाएँ', program: 'कौशल कार्यक्रम', internship: 'इंटर्नशिप', fellowship: 'फ़ेलोशिप', job: 'नौकरियाँ' },
}
export const TYPE_ONE: Record<'en' | 'hi', Record<OppType, string>> = {
  en: { volunteer_drive: 'Volunteer drive', workshop: 'Workshop', program: 'Upskilling programme', internship: 'Internship', fellowship: 'Fellowship', job: 'Job' },
  hi: { volunteer_drive: 'स्वयंसेवा अभियान', workshop: 'कार्यशाला', program: 'कौशल कार्यक्रम', internship: 'इंटर्नशिप', fellowship: 'फ़ेलोशिप', job: 'नौकरी' },
}
export const PART_LABEL: Record<'en' | 'hi', Record<string, string>> = {
  en: { skills: 'skills', availability: 'time', distance: 'distance', interests: 'interest', schedule: 'start date', location: 'location', verified: 'verified record' },
  hi: { skills: 'कौशल', availability: 'समय', distance: 'दूरी', interests: 'रुचि', schedule: 'शुरू होने की तारीख', location: 'स्थान', verified: 'सत्यापित रिकॉर्ड' },
}
export const KIND_LABEL: Record<'en' | 'hi', Record<string, string>> = {
  en: { applied: 'Applied', enrolled: 'Enrolled', opted_in: 'Opted in', queued_for_approval: 'Queued for your tap', held_by_truth_gate: 'Held by the truth gate', skipped: 'Skipped' },
  hi: { applied: 'आवेदन किया', enrolled: 'नामांकित', opted_in: 'रुचि दर्ज', queued_for_approval: 'आपके एक टैप की प्रतीक्षा', held_by_truth_gate: 'सत्य-जाँच ने रोका', skipped: 'छोड़ा गया' },
}

export function Ring({ value, label }: { value: number; label?: string }) {
  return <div className="match-ring" style={{ '--p': value } as CSSProperties} role="img" aria-label={label ?? `${value}% match`}><span>{value}<small>%</small></span></div>
}

export function fmtPay(pay: Pay | null | undefined, hi = false): string | null {
  if (!pay) return null
  if (pay.kind === 'free') return hi ? 'निःशुल्क' : 'Free'
  const per = { month: hi ? '/माह' : '/month', year: hi ? '/वर्ष' : '/year', hour: hi ? '/घंटा' : '/hour', total: '' }[pay.period]
  const range = pay.amount_min && pay.amount_min !== pay.amount_max ? (hi ? `रु ${pay.amount_min.toLocaleString('en-IN')} से ${pay.amount_max.toLocaleString('en-IN')}` : `Rs ${pay.amount_min.toLocaleString('en-IN')} to ${pay.amount_max.toLocaleString('en-IN')}`) : `${hi ? 'रु' : 'Rs'} ${pay.amount_max.toLocaleString('en-IN')}`
  return `${pay.kind === 'fee' ? (hi ? 'शुल्क ' : 'Fee ') : ''}${range}${per}`
}

/** Read a File as base64 (no data: prefix). */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onerror = () => reject(new Error('could not read the file'))
    r.onload = () => { const s = String(r.result); resolve(s.slice(s.indexOf(',') + 1)) }
    r.readAsDataURL(file)
  })
}
