// The 4-part match bar + numbers (same markup and classes as Youth.tsx MatchCard), shared with the organiser's applicant list.
const PART_ORDER = ['skills', 'availability', 'distance', 'interests'] as const
const NAMES = {
  en: { skills: 'skills', availability: 'time', distance: 'distance', interests: 'interest', schedule: 'start date', location: 'location', verified: 'verified record' } as Record<string, string>,
  hi: { skills: 'कौशल', availability: 'समय', distance: 'दूरी', interests: 'रुचि', schedule: 'आरंभ तिथि', location: 'स्थान', verified: 'सत्यापित रिकॉर्ड' } as Record<string, string>,
}

export default function MatchBreakdown({ parts, weights, lang }: { parts: Record<string, number>; weights: Record<string, number>; lang: 'en' | 'hi' }) {
  const names = NAMES[lang]
  // Drives weigh skills/time/distance/interest; every other type weighs skills/start date/location/interest/verified record.
  const order = Object.keys(weights).length ? Object.keys(weights) : [...PART_ORDER]
  return <>
    <div className="match-bar" aria-hidden="true">{order.map(k => <span key={k} className={`seg seg-${k}`} style={{ flexGrow: parts[k] || 0.0001 }} title={`${names[k] ?? k} ${parts[k]}/${weights[k]}`} />)}</div>
    <ul className="match-parts">{order.map(k => <li key={k}><i className={`dot seg-${k}`} />{names[k] ?? k} <b>{parts[k]}</b>/{weights[k]}</li>)}</ul>
  </>
}
