// Youth card: "Your team" for every confirmed team this demo identity is in. Teammates' label, skills and experience only: no contact data exists here.
import { useCallback, useEffect, useState } from 'react'
import { getYouthId } from './applyLogic'
import { useUi } from './ui-context'
import { teamsApi } from './teamsApi'
import { skillLabel, TL, type TeamCard } from './teamsLogic'
import './teams.css'

export default function YourTeam() {
  const { lang } = useUi()
  const t = TL[lang]
  const [cards, setCards] = useState<TeamCard[]>([])
  const id = getYouthId()
  const refresh = useCallback(() => { teamsApi.my(id).then(r => setCards(r.teams)).catch(() => setCards([])) }, [id])
  useEffect(() => { refresh(); const timer = setInterval(refresh, 5000); return () => clearInterval(timer) }, [refresh])
  if (!cards.length) return null
  return <section className="work-panel your-team" aria-labelledby="your-team-h" data-testid="your-team">
    <h2 id="your-team-h">{t.yourTitle}</h2>
    <p className="small-caveat">{t.yourSub}</p>
    {cards.map(c => <article className="team-card" key={c.opportunity_id} data-opp={c.opportunity_id}>
      <h3>{c.title}</h3>
      <p className="member-why" data-testid="your-team-why"><b>{t.whyHead}:</b> {c.why[lang]}</p>
      <p className="teams-rule">{c.rule_text[lang]}</p>
      <h4>{t.mates}</h4>
      <ul data-testid="your-team-mates">{c.mates.map(m => <li key={m.label} data-testid="mate"><b>{m.label}</b> <span className={`tag ${m.first_timer ? 'new' : 'exp'}`}>{m.first_timer ? t.firstTimer : t.experienced}</span>
        <small>{m.skills.map(s => skillLabel(s, lang)).join(', ')}</small></li>)}</ul>
    </article>)}
    <p className="small-caveat">{t.synthetic}</p>
  </section>
}
