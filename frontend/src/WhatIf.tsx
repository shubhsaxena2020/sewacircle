import { useEffect, useMemo, useRef, useState } from 'react'
import { errText, portal } from './portalApi'
import { TYPE_ONE } from './pathwayShared'
import { debounce, DEBOUNCE_MS, headline, HOURS_MAX, HOURS_STEP, isEmptyAsk, PART_NAME, signed, snapHours, toggleSkill, W, type SkillHit, type WhatIfChips, type WhatIfResult, type WhatIfWay } from './whatifLogic'

type Props = { youthId: string; lang: 'en' | 'hi'; currentHours: number; onOpenCard: (id: string) => void }

/** "What if..." panel: chips, a free-text skill box with autocomplete, an hours slider and the live projection. Read-only: nothing is saved. */
export default function WhatIf({ youthId, lang, currentHours, onOpenCard }: Props) {
  const t = W[lang]
  const [chips, setChips] = useState<WhatIfChips | null>(null)
  const [skills, setSkills] = useState<string[]>([])
  const [labels, setLabels] = useState<Record<string, string>>({})
  const [hours, setHours] = useState(0)
  const [text, setText] = useState('')
  const [hits, setHits] = useState<SkillHit[]>([])
  const [res, setRes] = useState<WhatIfResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const seq = useRef(0)

  useEffect(() => { portal.whatifChips(youthId, lang).then(c => { setChips(c); setLabels(l => ({ ...l, ...Object.fromEntries(c.skills.map(s => [s.skill, s.label])) })) }).catch(() => setChips(null)) }, [youthId, lang, currentHours])

  // the projection: debounced, and a stale answer never overwrites a newer one
  const ask = useMemo(() => debounce((sk: string[], h: number, lg: 'en' | 'hi') => {
    const mine = ++seq.current
    setBusy(true); setErr('')
    portal.whatif(youthId, sk, h, lg).then(r => { if (mine === seq.current) { setRes(r); setLabels(l => ({ ...l, ...Object.fromEntries(r.suggest.skills.map(s => [s.skill, s.label])) })) } })
      .catch(e => { if (mine === seq.current) setErr(errText(e)) }).finally(() => { if (mine === seq.current) setBusy(false) })
  }, DEBOUNCE_MS), [youthId])
  useEffect(() => {
    if (isEmptyAsk(skills, hours)) { ask.cancel(); seq.current++; setRes(null); setBusy(false); return }
    ask(skills, hours, lang)
    return () => ask.cancel()
  }, [skills, hours, lang, ask, currentHours])

  // autocomplete for the free-text box
  const look = useMemo(() => debounce((q: string, lg: 'en' | 'hi') => { portal.whatifSkills(q, lg).then(setHits).catch(() => setHits([])) }, DEBOUNCE_MS), [])
  useEffect(() => { if (text.trim()) look(text, lang); else { look.cancel(); setHits([]) } return () => look.cancel() }, [text, lang, look])
  const pick = (h: SkillHit) => { setSkills(s => toggleSkill(s.includes(h.skill) ? s.filter(x => x !== h.skill) : s, h.skill)); setLabels(l => ({ ...l, [h.skill]: h.label })); setText(''); setHits([]) }
  const chipHours = chips?.hours.add_verified_hours ?? 8

  const wayList = (ways: WhatIfWay[]) => <ul className="wi-ways">{ways.map(w => <li key={w.id}>
    <span className="wi-way-type">{TYPE_ONE[lang][w.type]} · {t.free}</span> <span className="wi-way-title">{w.title}</span>
    <button type="button" className="text-link" data-testid="whatif-get-link" data-opp={w.id} onClick={() => onOpenCard(w.id)}>{t.getIt}</button></li>)}</ul>

  return <section className={`work-panel wi-panel ${lang === 'hi' ? 'wi-hi' : ''}`} id="whatif" data-testid="whatif-panel" aria-labelledby="wi-h">
    <span className="kicker">{t.kicker}</span>
    <h2 id="wi-h">{t.title}</h2>
    <p className="wi-sub">{t.sub}</p>
    <div className="wi-controls">
      <fieldset className="chips wi-chips" data-testid="whatif-chips"><legend>{t.chips}</legend>
        {chips?.skills.map(c => <button type="button" key={c.skill} data-skill={c.skill} className={`pick ${skills.includes(c.skill) ? 'on' : ''}`} aria-pressed={skills.includes(c.skill)}
          onClick={() => { setLabels(l => ({ ...l, [c.skill]: c.label })); setSkills(s => toggleSkill(s, c.skill)) }}>{c.label} <b>{t.opens(c.opens)}</b></button>)}
        {chips && <button type="button" data-hours-chip className={`pick ${hours === chipHours ? 'on' : ''}`} aria-pressed={hours === chipHours} onClick={() => setHours(h => (h === chipHours ? 0 : chipHours))}>{t.hoursChip(chipHours)} <b>{t.opens(chips.hours.opens)}</b></button>}
      </fieldset>
      <div className="wi-box">
        <label className="field"><span>{t.skillBox}</span>
          <input type="text" value={text} placeholder={t.skillPh} role="combobox" aria-expanded={hits.length > 0} aria-controls="wi-hits" aria-autocomplete="list" data-testid="whatif-skill-input" autoComplete="off"
            onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && hits[0]) { e.preventDefault(); pick(hits[0]) } }} /></label>
        {hits.length > 0 && <ul id="wi-hits" className="wi-hits" role="listbox" data-testid="whatif-hits">{hits.map(h => <li key={h.skill} role="option" aria-selected={skills.includes(h.skill)}><button type="button" className="pick" onClick={() => pick(h)}>{h.label}</button></li>)}</ul>}
      </div>
      <label className="field wi-hours"><span>{t.hoursLabel}: <b data-testid="whatif-hours-value">{hours}</b></span>
        <input type="range" min={0} max={HOURS_MAX} step={HOURS_STEP} value={hours} data-testid="whatif-hours" aria-valuetext={`${hours}`} onChange={e => setHours(snapHours(Number(e.target.value)))} />
        <small>{t.hoursHint(currentHours)}</small></label>
      {skills.length > 0 && <ul className="wi-picked" aria-label={t.skillBox}>{skills.map(s => <li key={s}><button type="button" className="pick on" onClick={() => setSkills(x => x.filter(y => y !== s))} aria-label={`${t.remove} ${labels[s] ?? s}`}>{labels[s] ?? s} ×</button></li>)}</ul>}
    </div>

    <div className="wi-result" aria-live="polite" data-testid="whatif-result" data-busy={busy ? 'true' : 'false'}>
      {err && <p className="callout bad" role="alert">{t.err} {err}</p>}
      {!res && !err && <p className="empty-state wi-prompt">{t.prompt}</p>}
      {res && <>
        <p className="wi-head" data-testid="whatif-headline" data-opens={res.delta.opens} data-avg={res.delta.avg_top10}>{headline(res, lang)}</p>
        <p className="wi-meta">{t.beforeAfter(res.before.open)} → {res.after.open} · {t.rowTop}: {res.before.avg_top10} → {res.after.avg_top10}{res.delta.newly_strong > 0 && <> · {t.strongN(res.delta.newly_strong)}</>}</p>
        <h3>{t.unlockedH}{res.unlocked.length > 0 && <> ({res.unlocked.length})</>}</h3>
        {res.unlocked.length === 0 ? <p className="wi-none">{t.none}</p> :
          <ul className="wi-unlocked" data-testid="whatif-unlocked">{res.unlocked.map(u => <li key={u.id} data-opp={u.id}>
            <span className="pw-type">{TYPE_ONE[lang][u.type]}</span> <b>{u.title}</b> <span className="wi-pct">{u.percent}%</span>
            <small>{t.wasLocked}: {u.was_locked}</small>
            <button type="button" className="text-link" onClick={() => onOpenCard(u.id)}>{t.openCard}</button></li>)}</ul>}
        <h3>{t.changedH}{res.changed_total > 0 && <> ({res.changed_total})</>}</h3>
        {res.changed.length === 0 ? <p className="wi-none">{t.noChange}</p> :
          <ul className="wi-changed" data-testid="whatif-changed">{res.changed.map(c => <li key={c.id} data-opp={c.id}>
            <span className="pw-type">{TYPE_ONE[lang][c.type]}</span> {c.title}
            <b className="wi-ba">{c.before}% → {c.after}% ({signed(c.delta)}){c.crosses_strong && <> · {t.strong}</>}</b>
            <small>{c.moved.map(m => `${PART_NAME[lang][m.key] ?? m.key} ${m.before}→${m.after}/${m.weight}`).join(', ')}</small></li>)}</ul>}
        {res.changed_total > res.changed.length && <p className="wi-none">{t.more(res.changed_total - res.changed.length)}</p>}
        {res.suggest.skills.map(s => <div key={s.skill} className="wi-way" data-skill={s.skill}>
          <h3>{s.label}</h3>
          {s.already_have ? <p className="wi-none">{t.alsoHave}</p> : s.ways.length === 0 ? <p className="wi-none">{t.noWay}</p> : wayList(s.ways)}</div>)}
        {res.request.add_verified_hours > 0 && <div className="wi-way" data-hours-way><h3>{t.hoursWays}</h3>{res.suggest.hours.length === 0 ? <p className="wi-none">{t.noWay}</p> : wayList(res.suggest.hours)}</div>}
        <p className="small-caveat" data-testid="whatif-note">{res.note}</p>
        <p className="small-caveat">{res.rule}</p>
      </>}
    </div>
  </section>
}
