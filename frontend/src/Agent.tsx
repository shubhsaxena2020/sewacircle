import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useUi } from './ui-context'
import { agent, errText, getYouthId, portal } from './portalApi'
import { atsBar, clampDays, expiryFrom, formatIst, formatIstDate, groupByKind, simNightDate, MAX_MANDATE_DAYS, PERMISSION_TABLE, permissionFor, SIM_BASE_DATE, simNow, stepClock } from './pathwayLogic'
import { KIND_LABEL, TYPE_LABEL, TYPE_ONE } from './pathwayShared'
import { practiseLabel, practiseLink } from './interviewLogic'
import { OPP_TYPES, type Digest, type DigestItem, type Fact, type Mandate, type OppType, type Profile, type ResearchResult, type TailoredResume } from './portalTypes'
import './pathway.css'

const L = {
  en: {
    kicker: 'My agent', title: 'Your agent works the night shift, inside rules you set.', sub: 'You set a standing mandate once. The agent researches fields (never you), drafts true applications, and sends them overnight within your limits. Every action is in your morning log and can be withdrawn.',
    noProfile: 'Your agent needs your profile and resume first.', toProfile: 'Go to My profile',
    mandate: 'Standing mandate', types: 'What it may act on', keywords: 'Target role words (comma separated, empty = any)', districts: 'Districts (comma separated, empty = any)', remoteOk: 'Remote opportunities are fine', minPay: 'Minimum pay a month (Rs)',
    exclude: 'Organisations to leave out', excludeNone: 'No organisations loaded yet.', perDay: 'Maximum actions a day', minMatch: 'Minimum match %', expiry: `Mandate lasts (days, max ${MAX_MANDATE_DAYS})`,
    consentTitle: 'What you agree to',
    consentText: 'I allow my SevaSetu agent, until the expiry date, to apply or enrol on my behalf only inside SevaSetu, only for the types I ticked, only within my limits, and never above the daily cap. It may use only true facts from my resume and my verified record. I can withdraw any action with one tap, or undo a whole night.',
    consentTick: 'I have read this and I agree', save: 'Save mandate', saving: 'Saving…', saved: 'Mandate saved', consentNeeded: 'Tick the agreement first.', noTypes: 'Choose at least one type.',
    minorNote: 'Under 18: your agent only suggests; you tap to apply, with guardian consent.', permTitle: 'What is automatic and what needs your tap', permType: 'Type', permAdult: '18 and over', permMinor: 'Under 18', auto: 'Automatic', one_tap: 'One tap from you', suggest_only: 'Suggest only', hidden: 'Hidden',
    research: 'Job 1: research your field', researchSub: 'Reads about roles and skills in your target field. It never searches for you as a person.', researchBtn: 'Research my field', researching: 'Researching…', provider: 'Source', gaps: 'Skill gaps', roles: 'Roles to look at', sources: 'Sources',
    run: 'Job 2: run overnight', runSub: 'Simulates the agent working while you sleep. The clock below is simulated, not real.', simLabel: 'Simulated clock', simNight: 'Simulated night of', simSends: 'agent sends at', simTag: 'simulated', logAt: 'Log shown at (real time)', runBtn: 'Run overnight', running: 'Running…', ranNone: 'Nothing new to do tonight.', ranCount: (n: number) => `${n} actions in the log`,
    digest: 'Night Shift log', digestEmpty: 'No actions yet. Save a mandate and run overnight.', caps: 'Daily cap', used: 'used', left: 'left', expires: 'Mandate expires', undo: 'Undo last night', withdraw: 'Withdraw', withdrawn: 'Withdrawn', approve: 'Approve (one tap)', view: 'View tailored resume',
    viewer: 'Tailored resume', close: 'Close', gate: 'Truth gate', pass: 'PASS', held: 'HELD', ats: 'ATS keyword coverage', before: 'before', after: 'after', gapsTitle: 'Keywords you have no true fact for (never added)', gapsNone: 'None. Every keyword is backed by a fact.',
    chipHint: 'Hover or select a fact chip to see the true fact behind the line.', factText: 'Fact', problems: 'Problems', heldNote: 'This line was blocked: it claims something not in your facts. It will not be sent.', onlyTrue: 'Lines may only reword your true facts.', aiLive: 'Reworded by the AI model, checked by the truth gate.', aiSaved: 'AI model answer (saved earlier), checked by the truth gate.',
  },
  hi: {
    kicker: 'मेरा एजेंट', title: 'आपका एजेंट आपके नियमों के भीतर रात की पाली में काम करता है।', sub: 'आप एक बार स्थायी अनुमति तय करते हैं। एजेंट क्षेत्रों की रिसर्च करता है (आपके बारे में नहीं), सच्चे आवेदन बनाता है और आपकी सीमाओं में रात को भेजता है। हर कार्य सुबह के लॉग में दिखता है और वापस लिया जा सकता है।',
    noProfile: 'आपके एजेंट को पहले आपकी प्रोफ़ाइल और रिज़्यूमे चाहिए।', toProfile: 'मेरी प्रोफ़ाइल पर जाएँ',
    mandate: 'स्थायी अनुमति', types: 'किन तरह के अवसरों पर काम कर सकता है', keywords: 'लक्षित भूमिका शब्द (अल्पविराम से, खाली = कोई भी)', districts: 'ज़िले (अल्पविराम से, खाली = कोई भी)', remoteOk: 'रिमोट अवसर ठीक हैं', minPay: 'न्यूनतम मासिक भुगतान (रु)',
    exclude: 'जिन संस्थाओं को छोड़ना है', excludeNone: 'अभी कोई संस्था लोड नहीं हुई।', perDay: 'प्रतिदिन अधिकतम कार्य', minMatch: 'न्यूनतम मेल %', expiry: `अनुमति कितने दिन (अधिकतम ${MAX_MANDATE_DAYS})`,
    consentTitle: 'आप किस पर सहमत हैं',
    consentText: 'मैं अपने सेवासेतु एजेंट को, समाप्ति तिथि तक, केवल सेवासेतु के भीतर, केवल चुने हुए प्रकारों के लिए, मेरी सीमाओं में और दैनिक सीमा से अधिक नहीं, मेरी ओर से आवेदन या नामांकन की अनुमति देता/देती हूँ। वह केवल मेरे रिज़्यूमे और सत्यापित रिकॉर्ड के सच्चे तथ्य उपयोग करेगा। मैं एक टैप से कोई भी कार्य वापस ले सकता/सकती हूँ या पूरी रात पलट सकता/सकती हूँ।',
    consentTick: 'मैंने पढ़ लिया और मैं सहमत हूँ', save: 'अनुमति सहेजें', saving: 'सहेज रहे हैं…', saved: 'अनुमति सहेजी गई', consentNeeded: 'पहले सहमति पर टिक करें।', noTypes: 'कम से कम एक प्रकार चुनें।',
    minorNote: '18 से कम: आपका एजेंट केवल सुझाव देता है; आप अभिभावक की सहमति से स्वयं टैप करके आवेदन करते हैं।', permTitle: 'क्या अपने-आप होगा और किसमें आपका टैप चाहिए', permType: 'प्रकार', permAdult: '18 या उससे ज़्यादा', permMinor: '18 से कम', auto: 'अपने-आप', one_tap: 'आपका एक टैप', suggest_only: 'केवल सुझाव', hidden: 'छिपा',
    research: 'काम 1: अपने क्षेत्र की रिसर्च', researchSub: 'लक्षित क्षेत्र की भूमिकाओं और कौशल के बारे में पढ़ता है। आपके बारे में कभी कुछ नहीं खोजता।', researchBtn: 'मेरे क्षेत्र की रिसर्च करें', researching: 'रिसर्च हो रही है…', provider: 'स्रोत', gaps: 'कौशल की कमी', roles: 'देखने योग्य भूमिकाएँ', sources: 'स्रोत',
    run: 'काम 2: रात भर चलाएँ', runSub: 'एजेंट के रात में काम करने का सिमुलेशन। नीचे की घड़ी असली नहीं, सिमुलेटेड है।', simLabel: 'सिमुलेटेड घड़ी', simNight: 'सिमुलेटेड रात', simSends: 'एजेंट भेजता है', simTag: 'सिमुलेटेड', logAt: 'लॉग दिखने का समय (असली)', runBtn: 'रात भर चलाएँ', running: 'चल रहा है…', ranNone: 'आज रात करने को कुछ नया नहीं।', ranCount: (n: number) => `लॉग में ${n} कार्य`,
    digest: 'रात की पाली का लॉग', digestEmpty: 'अभी कोई कार्य नहीं। अनुमति सहेजें और रात भर चलाएँ।', caps: 'दैनिक सीमा', used: 'उपयोग', left: 'शेष', expires: 'अनुमति खत्म होगी', undo: 'पिछली रात का सब कुछ वापस लें', withdraw: 'वापस लें', withdrawn: 'वापस लिया', approve: 'स्वीकृत करें (एक टैप)', view: 'अनुकूलित रिज़्यूमे देखें',
    viewer: 'अनुकूलित रिज़्यूमे', close: 'बंद करें', gate: 'सत्य-जाँच', pass: 'पास', held: 'रोका गया', ats: 'ATS कीवर्ड कवरेज', before: 'पहले', after: 'बाद', gapsTitle: 'ऐसे कीवर्ड जिनका आपके पास सच्चा तथ्य नहीं (कभी नहीं जोड़े जाते)', gapsNone: 'कोई नहीं। हर कीवर्ड किसी तथ्य पर टिका है।',
    chipHint: 'पंक्ति के पीछे का सच्चा तथ्य देखने के लिए तथ्य-चिप पर माउस ले जाएँ या उसे चुनें।', factText: 'तथ्य', problems: 'समस्याएँ', heldNote: 'यह पंक्ति रोकी गई: इसमें ऐसा दावा है जो आपके तथ्यों में नहीं। यह नहीं भेजी जाएगी।', onlyTrue: 'पंक्तियाँ केवल आपके सच्चे तथ्यों को नए शब्दों में कह सकती हैं।', aiLive: 'AI मॉडल ने शब्द बदले, सत्य-जाँच से जाँचा गया।', aiSaved: 'AI मॉडल का पहले सहेजा गया उत्तर, सत्य-जाँच से जाँचा गया।',
  },
}

const COUNTER_KEY = 'sewa-sim-counter'
const readCounter = () => Math.max(0, Number(localStorage.getItem(COUNTER_KEY)) || 0)
const toList = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean)

function Viewer({ tr, title, facts, t, onClose }: { tr: TailoredResume; title: string; facts: Map<string, Fact>; t: typeof L.en; onClose: () => void }) {
  const [chip, setChip] = useState<string | null>(null)
  const bar = atsBar(tr.ats_before, tr.ats_after)
  const f = chip ? facts.get(chip) : null
  return <section className="work-panel ag-viewer" aria-labelledby="ag-v" data-testid="tailored-viewer">
    <div className="ag-viewer-head"><h3 id="ag-v">{t.viewer}: {title}</h3>
      <span className={`gate gate-${tr.gate}`} data-testid="gate-badge">{t.gate}: {tr.gate === 'pass' ? t.pass : t.held}</span>
      <button type="button" className="btn ghost" onClick={onClose}>{t.close}</button></div>
    <p className="small-caveat">{t.chipHint} {t.onlyTrue}</p>
    {(tr.ai_source === 'live' || tr.ai_source === 'saved') && <p className="small-caveat" data-testid="tailor-ai-source" data-ai-source={tr.ai_source}>{tr.ai_source === 'saved' ? t.aiSaved : t.aiLive}</p>}
    <ol className="ag-lines">{tr.lines.map((l, i) => <li key={i} className={l.ok ? 'line-ok' : 'line-bad'} data-ok={l.ok ? 'true' : 'false'}>
      <p>{l.text}</p>
      <div className="chips-row">{l.fact_ids.map(id => <button type="button" key={id} className={`fact-chip ${chip === id ? 'on' : ''}`} onMouseEnter={() => setChip(id)} onFocus={() => setChip(id)} onClick={() => setChip(id)} aria-label={`${t.factText} ${id}`}>{id}</button>)}</div>
      {!l.ok && <div className="line-problems" role="note"><b>{t.heldNote}</b><ul>{l.problems.map((p, j) => <li key={j}>{p}</li>)}</ul></div>}
    </li>)}</ol>
    <div className="fact-detail" aria-live="polite" data-testid="fact-detail">{f ? <><b>{f.id}</b> · {f.kind}{f.verified ? ' · host-verified' : ''}: {f.text}</> : <span>{t.chipHint}</span>}</div>
    <div className="ats"><div className="ats-label">{t.ats}: <b>{bar.before}%</b> {t.before} → <b>{bar.after}%</b> {t.after}</div>
      <div className="ats-track" role="img" aria-label={`${t.ats} ${bar.before}% → ${bar.after}%`}><span className="ats-before" style={{ width: `${bar.before}%` }} /><span className="ats-after" style={{ width: `${bar.after - bar.before}%`, left: `${bar.before}%` }} /></div></div>
    <div className="gaps"><h4>{t.gapsTitle}</h4>{tr.keywords_missing.length ? <ul className="chips-row">{tr.keywords_missing.map(k => <li key={k} className="gap-chip">{k}</li>)}</ul> : <p className="small-caveat">{t.gapsNone}</p>}</div>
  </section>
}

export default function Agent() {
  const { lang } = useUi()
  const t = L[lang]
  const youthId = getYouthId()
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [orgs, setOrgs] = useState<{ id: string; name: string }[]>([])
  const [types, setTypes] = useState<OppType[]>(['internship', 'workshop', 'fellowship'])
  const [keywords, setKeywords] = useState('')
  const [districts, setDistricts] = useState('')
  const [remoteOk, setRemoteOk] = useState(true)
  const [minPay, setMinPay] = useState(0)
  const [exclude, setExclude] = useState<string[]>([])
  const [maxPerDay, setMaxPerDay] = useState(5)
  const [minMatch, setMinMatch] = useState(60)
  const [days, setDays] = useState(30)
  const [agreed, setAgreed] = useState(false)
  const [mandateSaved, setMandateSaved] = useState(false)
  const [research, setResearch] = useState<ResearchResult | null>(null)
  const [counter, setCounter] = useState(readCounter)
  const [digest, setDigestState] = useState<Digest | null>(null)
  const [logAt, setLogAt] = useState(() => new Date().toISOString())
  const setDigest = useCallback((d: Digest | null) => { setDigestState(d); setLogAt(new Date().toISOString()) }, [])
  const [facts, setFacts] = useState<Map<string, Fact>>(new Map())
  const [viewing, setViewing] = useState<{ tr: TailoredResume; title: string } | null>(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')

  const refresh = useCallback(async (c?: number) => { const n = c ?? readCounter(); setDigest(await agent.digest(youthId, n > 0 ? simNow(n - 1) : undefined)) }, [youthId, setDigest])
  useEffect(() => {
    let live = true
    portal.getProfile(youthId).then(p => { if (live) { setProfile(p); if (p) setFacts(m => new Map([...m, ...p.facts.map(f => [f.id, f] as const)])) } }).catch(e => { setProfile(null); setError(errText(e)) })
    portal.record(youthId).then(r => { if (live) setFacts(m => new Map([...m, ...(r.facts ?? []).map(f => [f.id, f] as const)])) }).catch(() => undefined)
    portal.opportunities({ types: [], district: '', remoteOnly: false, minPay: 0, q: '' }).then(async opps => {
      let names = new Map<string, string>()
      try { const ms = await portal.match(youthId, 'en', { types: [], remote_only: false, min_pay: 0 }); names = new Map(ms.map(m => [m.opportunity_id, m.org_name])) } catch { /* no profile yet */ }
      const seen = new Map<string, string>()
      opps.forEach(o => { const nm = names.get(o.id); if (nm && !seen.has(o.org_id)) seen.set(o.org_id, nm) })   // no readable name (no profile yet) -> skip, never show a raw org-… id
      if (live) setOrgs([...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)))
    }).catch(() => undefined)
    agent.getMandate(youthId).then(m => {
      if (!live || !m) return
      setTypes(m.types); setKeywords(m.keywords.join(', ')); setDistricts(m.districts.join(', ')); setRemoteOk(m.remote_ok); setMinPay(m.min_pay); setExclude(m.exclude_org_ids)
      setMaxPerDay(m.max_per_day); setMinMatch(m.min_match); setDays(clampDays((new Date(m.expires_at).getTime() - new Date(m.starts_at).getTime()) / 86400000)); setMandateSaved(true)
    }).catch(() => undefined)
    refresh().catch(() => undefined)
    return () => { live = false }
  }, [youthId, refresh])

  const age = profile?.age ?? 19
  const minor = age < 18
  const run = async (name: string, fn: () => Promise<void>) => { setBusy(name); setError(''); setMsg(''); try { await fn() } catch (e) { setError(errText(e)) } finally { setBusy('') } }
  const toggleType = (ty: OppType) => setTypes(l => l.includes(ty) ? l.filter(x => x !== ty) : [...l, ty])

  const saveMandate = () => run('mandate', async () => {
    if (!agreed) throw new Error(t.consentNeeded)
    if (!types.length) throw new Error(t.noTypes)
    const starts = `${SIM_BASE_DATE}T00:00:00+05:30`
    const m: Mandate = { youth_id: youthId, types, keywords: toList(keywords), districts: toList(districts), remote_ok: remoteOk, min_pay: Math.max(0, minPay), exclude_org_ids: exclude,
      max_per_day: Math.min(10, Math.max(1, maxPerDay)), per_org_days: 7, min_match: Math.min(100, Math.max(0, minMatch)), starts_at: starts, expires_at: expiryFrom(starts, days), active: true, consent_text: t.consentText, consented_at: starts }
    await agent.putMandate(m); setMandateSaved(true); setMsg(t.saved)
  })
  const doResearch = () => run('research', async () => { setResearch(await agent.research(youthId)) })
  const runNight = () => run('run', async () => {
    const out = await agent.run(youthId, simNow(counter), lang)
    const next = stepClock(counter); setCounter(next); localStorage.setItem(COUNTER_KEY, String(next))
    setDigest(out.digest); setMsg(out.actions.length ? t.ranCount(out.actions.length) : t.ranNone)
  })
  const withdraw = (a: DigestItem) => run('w' + a.action_id, async () => { await agent.withdraw(a.action_id); await refresh() })
  const approve = (a: DigestItem) => run('a' + a.action_id, async () => { await agent.approve(a.action_id, youthId, counter > 0 ? simNow(counter - 1) : undefined); await refresh() })
  const undo = () => run('undo', async () => { await agent.undo(youthId); await refresh() })
  const view = (a: DigestItem) => run('v' + a.action_id, async () => { if (a.tailored_resume_id) setViewing({ tr: await agent.tailored(a.tailored_resume_id), title: a.title }) })

  const groups = useMemo(() => groupByKind((digest?.items ?? []).filter(a => !a.withdrawn && !(a.kind === 'queued_for_approval' && a.approved))), [digest])
  const withdrawnList = (digest?.items ?? []).filter(a => a.withdrawn)
  const caps = digest?.caps
  const permLabel = (p: 'auto' | 'one_tap' | 'suggest_only' | 'hidden') => t[p]

  return <div className="page-shell agent-page">
    <div className="page-intro"><span className="kicker">{t.kicker}</span><h1>{t.title}</h1><p>{t.sub}</p>
      <div aria-live="polite">{error && <div className="callout bad" role="alert">{error}</div>}{msg && <p className="callout" role="status" data-testid="agent-msg">{msg}</p>}</div>
      {profile === null && <p className="empty-state">{t.noProfile} <Link to="/profile">{t.toProfile}</Link></p>}</div>
    <div className="ag-grid">
      <section className="work-panel" aria-labelledby="ag-m">
        <h2 id="ag-m">{t.mandate}</h2>
        {minor && <p className="callout" role="note" data-testid="minor-note">{t.minorNote}</p>}
        <fieldset className="chips"><legend>{t.types}</legend>{OPP_TYPES.map(ty => <label key={ty} className={`pick ${types.includes(ty) ? 'on' : ''}`}><input type="checkbox" className="sr-only" checked={types.includes(ty)} onChange={() => toggleType(ty)} />{TYPE_LABEL[lang][ty]}</label>)}</fieldset>
        <label className="field"><span>{t.keywords}</span><input value={keywords} onChange={e => setKeywords(e.target.value)} /></label>
        <label className="field"><span>{t.districts}</span><input value={districts} onChange={e => setDistricts(e.target.value)} /></label>
        <label className="check"><input type="checkbox" checked={remoteOk} onChange={e => setRemoteOk(e.target.checked)} /> {t.remoteOk}</label>
        <div className="youth-row ag-nums">
          <label className="field"><span>{t.minPay}</span><input type="number" min={0} step={500} value={minPay || ''} onChange={e => setMinPay(Number(e.target.value) || 0)} /></label>
          <label className="field"><span>{t.perDay}</span><input type="number" min={1} max={10} value={maxPerDay} onChange={e => setMaxPerDay(Number(e.target.value) || 1)} /></label>
          <label className="field"><span>{t.minMatch}</span><input type="number" min={0} max={100} value={minMatch} onChange={e => setMinMatch(Number(e.target.value) || 0)} /></label>
          <label className="field"><span>{t.expiry}</span><input type="number" min={1} max={MAX_MANDATE_DAYS} value={days} onChange={e => setDays(clampDays(Number(e.target.value)))} data-testid="expiry-days" /></label>
        </div>
        <fieldset className="chips"><legend>{t.exclude}</legend>{orgs.length === 0 ? <span className="small-caveat">{t.excludeNone}</span> : orgs.map(o => <label key={o.id} className={`pick ${exclude.includes(o.id) ? 'on' : ''}`}><input type="checkbox" className="sr-only" checked={exclude.includes(o.id)} onChange={() => setExclude(l => l.includes(o.id) ? l.filter(x => x !== o.id) : [...l, o.id])} />{o.name}</label>)}</fieldset>
        <div className="consent-box"><h3>{t.consentTitle}</h3><p>{t.consentText}</p><label className="check"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} data-testid="consent" /> {t.consentTick}</label></div>
        <button type="button" className="btn" onClick={saveMandate} disabled={busy !== ''}>{busy === 'mandate' ? t.saving : t.save}</button>
      </section>

      <section className="work-panel" aria-labelledby="ag-p">
        <h2 id="ag-p">{t.permTitle}</h2>
        <table className="perm-table" data-testid="perm-table"><thead><tr><th scope="col">{t.permType}</th><th scope="col">{t.permAdult}</th><th scope="col">{t.permMinor}</th></tr></thead>
          <tbody>{PERMISSION_TABLE.map(r => <tr key={r.type} className={minor ? 'is-minor' : ''}><th scope="row">{TYPE_ONE[lang][r.type]}</th>
            <td><b className={`perm perm-${permissionFor(r.type, 30)}`}>{permLabel(permissionFor(r.type, 30))}</b><small>{r.adultNote}</small></td>
            <td><b className={`perm perm-${permissionFor(r.type, 15)}`}>{permLabel(permissionFor(r.type, 15))}</b><small>{r.minorNote}</small></td></tr>)}</tbody></table>
      </section>

      <section className="work-panel" aria-labelledby="ag-r">
        <h2 id="ag-r">{t.research}</h2><p className="small-caveat">{t.researchSub}</p>
        <button type="button" className="btn" onClick={doResearch} disabled={busy !== '' || !profile}>{busy === 'research' ? t.researching : t.researchBtn}</button>
        {research && <div className="research" aria-live="polite" data-testid="research">
          <p><span className={`provider provider-${research.provider}`} data-testid="provider">{t.provider}: {research.provider}</span></p>
          <p>{research.summary}</p>
          <h4>{t.gaps}</h4><ul>{research.skill_gaps.map(g => <li key={g.skill}><b>{g.skill}</b>: {g.why}</li>)}</ul>
          <h4>{t.roles}</h4><ul className="chips-row">{research.roles.map(r => <li key={r} className="gap-chip">{r}</li>)}</ul>
          <h4>{t.sources}</h4><ul>{research.sources.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a></li>)}</ul></div>}
      </section>

      <section className="work-panel" aria-labelledby="ag-run">
        <h2 id="ag-run">{t.run}</h2><p className="small-caveat">{t.runSub}</p>
        <p className="sim-clock">{t.simLabel}: <b data-testid="sim-time">{t.simNight} {formatIstDate(simNightDate(counter), lang)} · {t.simSends} {formatIst(simNow(counter), lang)} ({t.simTag})</b></p>
        <button type="button" className="btn" onClick={runNight} disabled={busy !== '' || !mandateSaved || !profile}>{busy === 'run' ? t.running : t.runBtn}</button>
      </section>

      <section className="work-panel ag-digest" aria-labelledby="ag-d">
        <div className="ag-digest-head"><div><h2 id="ag-d">{t.digest}</h2><small className="small-caveat" data-testid="digest-real-time">{t.logAt}: {formatIst(logAt, lang)}</small></div><button type="button" className="btn ghost" onClick={undo} disabled={busy !== '' || !digest?.items.some(a => !a.withdrawn)}>{t.undo}</button></div>
        {caps && <p className="caps" data-testid="caps">{t.caps}: <b>{caps.used_today}</b> / {caps.max_per_day} {t.used}, <b>{Math.max(0, caps.max_per_day - caps.used_today)}</b> {t.left}{digest?.mandate && <> · {t.expires} ({t.simTag}): {formatIstDate(digest.mandate.expires_at, lang)}</>}</p>}
        <div aria-live="polite">
          {groups.length === 0 && <p className="empty-state">{t.digestEmpty}</p>}
          {groups.map(g => <div key={g.kind} className={`dg dg-${g.kind}`} data-kind={g.kind}><h3>{KIND_LABEL[lang][g.kind]} <span>{g.items.length}</span></h3>
            <ul>{g.items.map(a => <li key={a.action_id} data-opp={a.opportunity_id}><div><b>{a.title}</b><small>{a.org}</small><p>{a.reason}</p></div>
              <div className="dg-btns">
                {a.tailored_resume_id && <button type="button" className="text-link" onClick={() => view(a)}>{t.view}</button>}
                {['applied', 'enrolled', 'opted_in', 'queued_for_approval'].includes(a.kind) && <Link className="text-link" to={practiseLink(a.opportunity_id)} data-testid="digest-practise">{practiseLabel(a.type ?? '', lang)}</Link>}
                {a.kind === 'queued_for_approval' && !a.approved && <button type="button" className="btn" onClick={() => approve(a)} disabled={busy !== ''}>{t.approve}</button>}
                {['applied', 'enrolled', 'opted_in', 'queued_for_approval'].includes(a.kind) && <button type="button" className="btn ghost" onClick={() => withdraw(a)} disabled={busy !== ''}>{t.withdraw}</button>}
              </div></li>)}</ul></div>)}
          {withdrawnList.length > 0 && <div className="dg dg-withdrawn"><h3>{t.withdrawn} <span>{withdrawnList.length}</span></h3><ul>{withdrawnList.map(a => <li key={a.action_id}><div><b>{a.title}</b><small>{a.org}</small></div></li>)}</ul></div>}
        </div>
        {viewing && <Viewer tr={viewing.tr} title={viewing.title} facts={facts} t={t} onClose={() => setViewing(null)} />}
      </section>
    </div>
  </div>
}
