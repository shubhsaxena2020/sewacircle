import { useEffect, useRef, useState } from 'react'
import { api, type StrengthResult, type YouthProfile } from './api'
import { useUi } from './ui-context'
import { profileKey, type SuggestionKind } from './trustLogic'
import './trust.css'

const L = {
  en: { title: 'Profile strength', sub: 'Fill in more and more projects open up. Tap a tip to add it.', none: 'Nothing to add that would unlock more projects right now.', unlocks: 'unlocks' },
  hi: { title: 'प्रोफ़ाइल की मज़बूती', sub: 'जितना भरेंगे, उतनी परियोजनाएँ खुलेंगी। जोड़ने के लिए सुझाव दबाएँ।', none: 'अभी ऐसा कुछ नहीं जो और परियोजनाएँ खोले।', unlocks: 'खुलेंगी' },
}

/** Ring plus up to 3 measured suggestions. The parent owns the profile; clicking a tip calls onApply and the form state changes. */
export default function StrengthMeter({ profile, onApply }: { profile: YouthProfile | null; onApply: (kind: SuggestionKind, value: string) => void }) {
  const { lang } = useUi()
  const t = L[lang]
  const [res, setRes] = useState<StrengthResult | null>(null)
  const latest = useRef(profile)
  latest.current = profile
  const key = profile ? profileKey(profile, lang) : ''
  useEffect(() => {
    if (!key) return
    let on = true
    const id = setTimeout(() => {
      const p = latest.current
      if (p) api.youthStrength(p, lang).then(r => { if (on) setRes(r) }).catch(() => { if (on) setRes(null) })
    }, 400)
    return () => { on = false; clearTimeout(id) }
  }, [key, lang])
  if (!res) return null
  return <section className="strength-meter" aria-label={t.title} data-testid="strength-meter">
    <div className="match-ring" style={{ '--p': res.score } as React.CSSProperties} role="img" aria-label={`${t.title}: ${res.score}%`}><span>{res.score}<small>%</small></span></div>
    <div><h3>{t.title}</h3><p className="strength-sub">{res.suggestions.length ? t.sub : t.none}</p></div>
    {res.suggestions.length > 0 && <ul>{res.suggestions.map(s => <li key={`${s.kind}-${s.value}`}><button type="button" className="btn ghost suggest" onClick={() => onApply(s.kind, s.value)}><b>+{s.unlocks}</b>{s.text}</button></li>)}</ul>}
  </section>
}
