import { useState } from 'react'
import { Link } from 'react-router'
import { useUi } from './ui-context'
import { errText, portal } from './portalApi'
import { TYPE_ONE } from './pathwayShared'
import { EDUCATION_ORDER, OPP_TYPES, type Education, type Mode, type NewOpportunity, type OppType, type PostedOpportunity, type Org, type Pay } from './portalTypes'
import './pathway.css'

const SLOTS = ['sat_morning', 'sun_morning', 'sat_afternoon', 'sun_afternoon', 'sat_evening', 'wed_evening']
const L = {
  en: {
    kicker: 'Organiser · Post', title: 'Post an opportunity to the Pathway.', sub: 'Any type: a community drive, a workshop, an upskilling programme, an internship, a fellowship or a job. Every posting is labelled a sample in this demo.',
    only: 'Only organisers can post. Use the role switch at the top of the page to become an organiser (demo role, not authentication).', type: 'Type', title_: 'Title', org: 'Organisation name', orgKind: 'Organisation kind', district: 'District', mode: 'Mode', summary: 'Summary', skills: 'Skills required (comma separated)', keywords: 'ATS keywords (comma separated)',
    payKind: 'Pay type', payMin: 'Pay from (Rs)', payMax: 'Pay up to (Rs)', period: 'Per', duration: 'Duration (weeks)', start: 'Start date', end: 'End date', seats: 'Seats', deadline: 'Apply by', minAge: 'Minimum age', maxAge: 'Maximum age (optional)', education: 'Minimum education', domicile: 'UP domicile required', minHours: 'Minimum verified volunteer hours', hazardous: 'Hazardous work (hidden from under-18s)', slot: 'Time slot',
    post: 'Post it', posting: 'Posting…', posted: 'Posted', see: 'See it on the Pathway', another: 'Post another',
    heldTitle: 'Held for review, not shown to young people', heldWhy: 'SevaSetu holds postings that look like common job and internship scams. These are the reasons. A person on the organiser Reports page can release it with a written note.', heldLink: 'Open the Reports page',
    kinds: { govt: 'Government', ngo: 'NGO', company: 'Company', institute: 'Institute', college: 'College' } as Record<string, string>,
    modes: { onsite: 'On-site', remote: 'Remote', hybrid: 'Hybrid' } as Record<string, string>,
    edu: { none: 'None', class10: 'Class 10', class12: 'Class 12', ug_student: 'Undergraduate student', graduate: 'Graduate' } as Record<string, string>,
    payKinds: { stipend: 'Stipend', salary: 'Salary', fee: 'Fee (paid by learner)', free: 'Free' } as Record<string, string>,
    periods: { month: 'month', year: 'year', hour: 'hour', total: 'total' } as Record<string, string>,
  },
  hi: {
    kicker: 'आयोजक · पोस्ट', title: 'पाथवे में अवसर पोस्ट करें।', sub: 'कोई भी प्रकार: सामुदायिक अभियान, कार्यशाला, कौशल कार्यक्रम, इंटर्नशिप, फ़ेलोशिप या नौकरी। इस डेमो में हर पोस्ट नमूना माना जाता है।',
    only: 'केवल आयोजक पोस्ट कर सकते हैं। ऊपर भूमिका बदलकर आयोजक चुनें (डेमो भूमिका, प्रमाणीकरण नहीं)।', type: 'प्रकार', title_: 'शीर्षक', org: 'संस्था का नाम', orgKind: 'संस्था का प्रकार', district: 'ज़िला', mode: 'माध्यम', summary: 'सार', skills: 'आवश्यक कौशल (अल्पविराम से)', keywords: 'ATS कीवर्ड (अल्पविराम से)',
    payKind: 'भुगतान का प्रकार', payMin: 'भुगतान से (रु)', payMax: 'भुगतान तक (रु)', period: 'प्रति', duration: 'अवधि (सप्ताह)', start: 'आरंभ तिथि', end: 'समाप्ति तिथि', seats: 'सीटें', deadline: 'अंतिम तिथि', minAge: 'न्यूनतम आयु', maxAge: 'अधिकतम आयु (वैकल्पिक)', education: 'न्यूनतम शिक्षा', domicile: 'उत्तर प्रदेश का निवासी आवश्यक', minHours: 'न्यूनतम सत्यापित स्वयंसेवा घंटे', hazardous: 'जोखिम भरा कार्य (18 से कम से छिपा)', slot: 'समय खंड',
    post: 'पोस्ट करें', posting: 'पोस्ट हो रहा है…', posted: 'पोस्ट हो गया', see: 'पाथवे में देखें', another: 'एक और पोस्ट करें',
    heldTitle: 'जाँच के लिए रोका गया, युवाओं को नहीं दिखेगा', heldWhy: 'सेवासेतु उन पोस्टिंग को रोकता है जो आम नौकरी और इंटर्नशिप ठगी जैसी दिखती हैं। ये कारण हैं। आयोजक की शिकायत वाली स्क्रीन पर कोई व्यक्ति लिखित टिप्पणी के साथ रोक हटा सकता है।', heldLink: 'शिकायत स्क्रीन खोलें',
    kinds: { govt: 'सरकारी', ngo: 'एनजीओ', company: 'कंपनी', institute: 'संस्थान', college: 'कॉलेज' } as Record<string, string>,
    modes: { onsite: 'मौके पर', remote: 'रिमोट', hybrid: 'हाइब्रिड' } as Record<string, string>,
    edu: { none: 'कोई नहीं', class10: 'कक्षा 10', class12: 'कक्षा 12', ug_student: 'स्नातक छात्र', graduate: 'स्नातक' } as Record<string, string>,
    payKinds: { stipend: 'वृत्ति', salary: 'वेतन', fee: 'शुल्क (शिक्षार्थी देता है)', free: 'निःशुल्क' } as Record<string, string>,
    periods: { month: 'माह', year: 'वर्ष', hour: 'घंटा', total: 'कुल' } as Record<string, string>,
  },
}
const csv = (s: string) => s.split(',').map(x => x.trim().toLowerCase()).filter(Boolean)
const num = (s: string) => (s === '' ? undefined : Number(s))

export default function PostOpportunity() {
  const { lang, role } = useUi()
  const t = L[lang]
  const [type, setType] = useState<OppType>('internship')
  const [title, setTitle] = useState('')
  const [orgName, setOrgName] = useState('')
  const [orgKind, setOrgKind] = useState<Org['kind']>('ngo')
  const [district, setDistrict] = useState('')
  const [mode, setMode] = useState<Mode>('onsite')
  const [summary, setSummary] = useState('')
  const [skills, setSkills] = useState('')
  const [keywords, setKeywords] = useState('')
  const [payKind, setPayKind] = useState<Pay['kind']>('stipend')
  const [payMin, setPayMin] = useState('')
  const [payMax, setPayMax] = useState('')
  const [period, setPeriod] = useState<Pay['period']>('month')
  const [duration, setDuration] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [seats, setSeats] = useState('')
  const [deadline, setDeadline] = useState('')
  const [minAge, setMinAge] = useState('16')
  const [maxAge, setMaxAge] = useState('')
  const [education, setEducation] = useState<Education>('none')
  const [domicile, setDomicile] = useState(false)
  const [minHours, setMinHours] = useState('0')
  const [hazardous, setHazardous] = useState(false)
  const [slot, setSlot] = useState('sat_morning')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<PostedOpportunity | null>(null)
  const drive = type === 'volunteer_drive'

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError('')
    try {
      const body: NewOpportunity = {
        type, title: title.trim(), org_name: orgName.trim(), org_kind: orgKind, district: district.trim() || null, mode, summary: summary.trim(), skills_required: csv(skills), keywords: csv(keywords),
        min_age: Number(minAge) || 16, max_age: num(maxAge) ?? null, education_min: education, domicile_up_required: domicile, min_verified_hours: Number(minHours) || 0, hazardous,
        duration_weeks: drive ? null : num(duration) ?? null, start_date: start || null, end_date: end || null, seats: num(seats) ?? null, deadline: deadline || null, slot: drive ? slot : null,
        pay: drive ? { kind: 'free', amount_min: 0, amount_max: 0, period: 'total' } : { kind: payKind, amount_min: payKind === 'free' ? 0 : Number(payMin) || 0, amount_max: payKind === 'free' ? 0 : Number(payMax) || Number(payMin) || 0, period },
      }
      setDone(await portal.postOpportunity(body))
    } catch (err) { setError(errText(err)) } finally { setBusy(false) }
  }

  if (role !== 'organiser') return <div className="page-shell post-page"><div className="page-intro"><span className="kicker">{t.kicker}</span><h1>{t.title}</h1><p className="callout" role="alert" data-testid="post-blocked">{t.only}</p></div></div>
  return <div className="page-shell post-page">
    <div className="page-intro"><span className="kicker">{t.kicker}</span><h1>{t.title}</h1><p>{t.sub}</p></div>
    <div aria-live="polite" className="post-live">
      {error && <div className="callout bad" role="alert">{error}</div>}
      {done?.held && <div className="callout bad" role="alert" data-testid="post-held"><b>{t.heldTitle}</b>: {done.title}. {t.heldWhy} <Link to="/trust">{t.heldLink}</Link>
        <ul className="scam-signals" data-testid="post-signals">{done.scam_signals.map(s => <li key={s.code} data-code={s.code}>{lang === 'hi' ? s.hi : s.en} <small>({s.evidence})</small></li>)}</ul></div>}
      {done && !done.held && <div className="callout ok" role="status" data-testid="posted"><b>{t.posted}</b>: {done.title}. <Link to="/pathway">{t.see}</Link> · <button type="button" className="text-link" onClick={() => { setDone(null); setTitle('') }}>{t.another}</button></div>}
    </div>
    <form className="work-panel post-form" onSubmit={submit}>
      <label className="field"><span>{t.type}</span><select value={type} onChange={e => setType(e.target.value as OppType)} data-testid="post-type">{OPP_TYPES.map(o => <option key={o} value={o}>{TYPE_ONE[lang][o]}</option>)}</select></label>
      <label className="field"><span>{t.title_}</span><input required minLength={3} maxLength={160} value={title} onChange={e => setTitle(e.target.value)} /></label>
      <div className="youth-row post-row"><label className="field"><span>{t.org}</span><input required maxLength={120} value={orgName} onChange={e => setOrgName(e.target.value)} /></label>
        <label className="field"><span>{t.orgKind}</span><select value={orgKind} onChange={e => setOrgKind(e.target.value as Org['kind'])}>{Object.entries(t.kinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
      <div className="youth-row post-row"><label className="field"><span>{t.district}</span><input value={district} onChange={e => setDistrict(e.target.value)} /></label>
        <label className="field"><span>{t.mode}</span><select value={mode} onChange={e => setMode(e.target.value as Mode)}>{Object.entries(t.modes).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
      <label className="field"><span>{t.summary}</span><textarea rows={3} value={summary} onChange={e => setSummary(e.target.value)} /></label>
      <label className="field"><span>{t.skills}</span><input value={skills} onChange={e => setSkills(e.target.value)} /></label>
      <label className="field"><span>{t.keywords}</span><input value={keywords} onChange={e => setKeywords(e.target.value)} /></label>
      {drive ? <label className="field"><span>{t.slot}</span><select value={slot} onChange={e => setSlot(e.target.value)}>{SLOTS.map(s => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</select></label> : <>
        <div className="youth-row post-row3"><label className="field"><span>{t.payKind}</span><select value={payKind} onChange={e => setPayKind(e.target.value as Pay['kind'])}>{Object.entries(t.payKinds).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          {payKind !== 'free' && <><label className="field"><span>{t.payMin}</span><input type="number" min={0} value={payMin} onChange={e => setPayMin(e.target.value)} /></label>
            <label className="field"><span>{t.payMax}</span><input type="number" min={0} value={payMax} onChange={e => setPayMax(e.target.value)} /></label>
            <label className="field"><span>{t.period}</span><select value={period} onChange={e => setPeriod(e.target.value as Pay['period'])}>{Object.entries(t.periods).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></>}</div>
        <label className="field"><span>{t.duration}</span><input type="number" min={1} value={duration} onChange={e => setDuration(e.target.value)} /></label></>}
      <div className="youth-row post-row3"><label className="field"><span>{t.start}</span><input type="date" value={start} onChange={e => setStart(e.target.value)} /></label>
        <label className="field"><span>{t.end}</span><input type="date" value={end} onChange={e => setEnd(e.target.value)} /></label>
        <label className="field"><span>{t.deadline}</span><input type="date" value={deadline} onChange={e => setDeadline(e.target.value)} /></label>
        <label className="field"><span>{t.seats}</span><input type="number" min={1} value={seats} onChange={e => setSeats(e.target.value)} /></label></div>
      <div className="youth-row post-row3"><label className="field"><span>{t.minAge}</span><input type="number" min={10} max={60} value={minAge} onChange={e => setMinAge(e.target.value)} /></label>
        <label className="field"><span>{t.maxAge}</span><input type="number" min={10} max={60} value={maxAge} onChange={e => setMaxAge(e.target.value)} /></label>
        <label className="field"><span>{t.education}</span><select value={education} onChange={e => setEducation(e.target.value as Education)}>{EDUCATION_ORDER.map(k => <option key={k} value={k}>{t.edu[k]}</option>)}</select></label>
        <label className="field"><span>{t.minHours}</span><input type="number" min={0} value={minHours} onChange={e => setMinHours(e.target.value)} /></label></div>
      <label className="check"><input type="checkbox" checked={domicile} onChange={e => setDomicile(e.target.checked)} /> {t.domicile}</label>
      <label className="check"><input type="checkbox" checked={hazardous} onChange={e => setHazardous(e.target.checked)} /> {t.hazardous}</label>
      <button type="submit" className="btn" disabled={busy}>{busy ? t.posting : t.post}</button>
    </form>
  </div>
}
