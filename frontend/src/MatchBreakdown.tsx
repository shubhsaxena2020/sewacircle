// The 4-part match bar + numbers (same markup and classes as Youth.tsx MatchCard), shared with the organiser's applicant list.
const PART_ORDER = ['skills', 'availability', 'distance', 'interests'] as const
const NAMES = {
  en: { skills: 'skills', availability: 'time', distance: 'distance', interests: 'interest' },
  hi: { skills: 'कौशल', availability: 'समय', distance: 'दूरी', interests: 'रुचि' },
}

export default function MatchBreakdown({ parts, weights, lang }: { parts: Record<string, number>; weights: Record<string, number>; lang: 'en' | 'hi' }) {
  const names = NAMES[lang]
  return <>
    <div className="match-bar" aria-hidden="true">{PART_ORDER.map(k => <span key={k} className={`seg seg-${k}`} style={{ flexGrow: parts[k] || 0.0001 }} title={`${names[k]} ${parts[k]}/${weights[k]}`} />)}</div>
    <ul className="match-parts">{PART_ORDER.map(k => <li key={k}><i className={`dot seg-${k}`} />{names[k]} <b>{parts[k]}</b>/{weights[k]}</li>)}</ul>
  </>
}
