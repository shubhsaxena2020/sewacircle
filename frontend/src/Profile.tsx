import { aiErrorMessage } from './aiError'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useUi } from './ui-context'
import { agent, errText, getYouthId, MOCK, portal, publicBaseUrl } from './portalApi'
import { formatIst, hasConfirmedHours, passportIdUrl, passportUrl } from './pathwayLogic'
import { fileToBase64 } from './pathwayShared'
import type { Education, Fact, Opportunity, Passport, Profile as ProfileT, VerifiedRecord } from './portalTypes'
import DataRights from './DataRights'
import StrengthMeter from './StrengthMeter'
import VoicePanel from './VoicePanel'
import { selfReportedLabel, VOICE_L } from './voiceLogic'
import './pathway.css'

const SLOTS = ['sat_morning', 'sun_morning', 'sat_afternoon', 'sun_afternoon', 'sat_evening', 'wed_evening'] as const
const INTERESTS = ['health', 'environment', 'education', 'disaster_relief', 'sports', 'food', 'elderly_care'] as const
const EDU: Education[] = ['none', 'class10', 'class12', 'ug_student', 'graduate']
const DISTRICTS = ['Kanpur Nagar', 'Kanpur Dehat', 'Lucknow', 'Varanasi', 'Gorakhpur', 'Prayagraj', 'Agra']

const L = {
  en: {
    kicker: 'My profile', title: 'Your resume, your facts, your verified record.', sub: 'Upload a resume once. We list each fact we read, with the exact line it came from. Volunteering confirmed by a host becomes your verified record and your Seva Passport.',
    details: 'Your details', age: 'Age', district: 'District', education: 'Education', interests: 'What you care about', slots: 'When you are free', targets: 'Target roles (comma separated)', consent: 'My guardian has agreed that I may use this pathway',
    consentMinor: 'Under 18: a guardian must agree before any application.',  guardianLink: 'Guardian view: what the agent does, in plain words', resume: 'Resume (.pdf, .docx or .txt)', upload: 'Upload and read resume', uploading: 'Reading…', save: 'Save changes', saving: 'Saving…', saved: 'Saved',
    facts: 'Facts we read', factsHint: 'Select a fact to see where it came from.', noFacts: 'No facts yet. Upload a resume.', source: 'Resume lines', pickFact: 'Select a fact on the left.', line: 'line',
    record: 'Verified record', recordNone: 'No verified hours yet. Join a drive; once a host confirms your work it appears here.', hours: 'hours', confirmedBy: 'confirmed by host', total: 'Total verified hours', noHours: 'No host-confirmed hours yet',
    host: 'Host: confirm volunteer hours', hostHint: 'Switch the role at the top to Host to confirm hours (demo role, not authentication).', hostOnly: 'Role simulation: you are not a host, so this form is read-only.', opp: 'Drive or opportunity', hrs: 'Hours', roleLbl: 'Role performed', skillsLbl: 'Skills shown (comma separated)', confirm: 'Confirm hours',
    passport: 'Seva Passport', passportSub: 'A signed summary of your verified record. It shows a pseudonym, never your name.', issue: 'Issue my passport', issuing: 'Issuing…', passportId: 'Passport ID', issued: 'Issued', verifyLink: 'Verify link', qrFail: 'The QR could not be drawn. Use the verify link below.', qrAlt: 'QR code that opens the passport verification page',
    skillsFound: 'Skills found in your resume', needProfile: 'Upload a resume or save your details first.', label: 'Your pseudonym', goPath: 'See what your hours unlock', needFile: 'Choose a file first.',
    interest: { health: 'Health', environment: 'Environment', education: 'Education', disaster_relief: 'Disaster relief', sports: 'Sports', food: 'Food', elderly_care: 'Elderly care' } as Record<string, string>,
    slot: { sat_morning: 'Sat morning', sun_morning: 'Sun morning', sat_afternoon: 'Sat afternoon', sun_afternoon: 'Sun afternoon', sat_evening: 'Sat evening', wed_evening: 'Wed evening' } as Record<string, string>,
    edu: { none: 'No formal schooling yet', class10: 'Class 10', class12: 'Class 12', ug_student: 'Undergraduate student', graduate: 'Graduate' } as Record<string, string>,
  },
  hi: {
    kicker: 'मेरी प्रोफ़ाइल', title: 'आपका रिज़्यूमे, आपके तथ्य, आपका सत्यापित रिकॉर्ड।', sub: 'रिज़्यूमे एक बार अपलोड करें। हम हर तथ्य उसकी मूल पंक्ति के साथ दिखाते हैं। होस्ट से पुष्ट हुई स्वयंसेवा आपका सत्यापित रिकॉर्ड और सेवा पासपोर्ट बनती है।',
    details: 'आपका विवरण', age: 'आयु', district: 'ज़िला', education: 'शिक्षा', interests: 'आपकी रुचि', slots: 'आप कब खाली हैं', targets: 'लक्षित भूमिकाएँ (अल्पविराम से)', consent: 'मेरे अभिभावक ने इस पाथवे के उपयोग की सहमति दी है',
    consentMinor: '18 से कम: किसी भी आवेदन से पहले अभिभावक की सहमति ज़रूरी है।', guardianLink: 'अभिभावक दृश्य: एजेंट क्या करता है, सरल शब्दों में', resume: 'रिज़्यूमे (.pdf, .docx या .txt)', upload: 'रिज़्यूमे अपलोड करें और पढ़ें', uploading: 'पढ़ रहे हैं…', save: 'बदलाव सहेजें', saving: 'सहेज रहे हैं…', saved: 'सहेजा गया',
    facts: 'हमने ये तथ्य पढ़े', factsHint: 'स्रोत देखने के लिए किसी तथ्य को चुनें।', noFacts: 'अभी कोई तथ्य नहीं। रिज़्यूमे अपलोड करें।', source: 'रिज़्यूमे की पंक्तियाँ', pickFact: 'बाईं ओर से कोई तथ्य चुनें।', line: 'पंक्ति',
    record: 'सत्यापित रिकॉर्ड', recordNone: 'अभी कोई सत्यापित घंटे नहीं। किसी अभियान में जुड़ें; जैसे ही होस्ट आपके काम की पुष्टि करेगा, वह यहाँ दिखेगा।', hours: 'घंटे', confirmedBy: 'होस्ट द्वारा पुष्ट', total: 'कुल सत्यापित घंटे', noHours: 'अभी कोई होस्ट-पुष्ट घंटे नहीं',
    host: 'होस्ट: स्वयंसेवा घंटे पुष्ट करें', hostHint: 'घंटे पुष्ट करने के लिए ऊपर भूमिका बदलकर होस्ट चुनें (डेमो भूमिका, लॉगिन नहीं)।', hostOnly: 'भूमिका सिमुलेशन: आप होस्ट नहीं हैं, इसलिए यह फ़ॉर्म केवल पढ़ने के लिए है।', opp: 'अभियान या अवसर', hrs: 'घंटे', roleLbl: 'निभाई गई भूमिका', skillsLbl: 'दिखाए गए कौशल (अल्पविराम से)', confirm: 'घंटे पुष्ट करें',
    passport: 'सेवा पासपोर्ट', passportSub: 'आपके सत्यापित रिकॉर्ड का हस्ताक्षरित सार। इसमें छद्म नाम दिखता है, आपका नाम नहीं।', issue: 'मेरा पासपोर्ट जारी करें', issuing: 'जारी हो रहा है…', passportId: 'पासपोर्ट आईडी', issued: 'जारी', verifyLink: 'सत्यापन लिंक', qrFail: 'QR नहीं बन सका। नीचे का सत्यापन लिंक उपयोग करें।', qrAlt: 'पासपोर्ट सत्यापन पेज खोलने वाला QR कोड',
    skillsFound: 'आपके रिज़्यूमे में मिले कौशल', needProfile: 'पहले रिज़्यूमे अपलोड करें या विवरण सहेजें।', label: 'आपका छद्म नाम', goPath: 'देखें आपके घंटे क्या खोलते हैं', needFile: 'पहले फ़ाइल चुनें।',
    interest: { health: 'स्वास्थ्य', environment: 'पर्यावरण', education: 'शिक्षा', disaster_relief: 'आपदा राहत', sports: 'खेल', food: 'भोजन', elderly_care: 'बुज़ुर्ग देखभाल' } as Record<string, string>,
    slot: { sat_morning: 'शनि सुबह', sun_morning: 'रवि सुबह', sat_afternoon: 'शनि दोपहर', sun_afternoon: 'रवि दोपहर', sat_evening: 'शनि शाम', wed_evening: 'बुध शाम' } as Record<string, string>,
    edu: { none: 'अभी औपचारिक स्कूल नहीं', class10: 'कक्षा 10', class12: 'कक्षा 12', ug_student: 'स्नातक छात्र', graduate: 'स्नातक' } as Record<string, string>,
  },
}

export default function Profile() {
  const { lang, role } = useUi()
  const t = L[lang]
  const youthId = getYouthId()
  const [profile, setProfile] = useState<ProfileT | null>(null)
  const [record, setRecord] = useState<VerifiedRecord | null>(null)
  const [opps, setOpps] = useState<Opportunity[]>([])
  const [age, setAge] = useState(19)
  const [district, setDistrict] = useState('Kanpur Nagar')
  const [education, setEducation] = useState<Education>('ug_student')
  const [interests, setInterests] = useState<string[]>([])
  const [slots, setSlots] = useState<string[]>([])
  const [targets, setTargets] = useState('')
  const [consent, setConsent] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [sel, setSel] = useState<Fact | null>(null)
  const [hostOpp, setHostOpp] = useState('')
  const [hostHours, setHostHours] = useState(4)
  const [hostRole, setHostRole] = useState('')
  const [hostSkills, setHostSkills] = useState('')
  const [passport, setPassport] = useState<Passport | null>(null)
  const [qr, setQr] = useState<{ url: string; img: string | null } | null>(null)

  const adopt = useCallback((p: ProfileT) => {
    setProfile(p); setAge(p.age); setDistrict(p.district || 'Kanpur Nagar'); setEducation(p.education); setInterests(p.interests); setSlots(p.slots); setTargets(p.target_roles.join(', ')); setConsent(!!p.guardian_consent)
  }, [])
  useEffect(() => {
    portal.getProfile(youthId).then(p => { if (p) adopt(p) }).catch(e => setError(errText(e)))
    portal.record(youthId).then(setRecord).catch(e => setError(errText(e)))
    portal.opportunities({ types: [], district: '', remoteOnly: false, minPay: 0, q: '' }).then(o => { setOpps(o); setHostOpp(x => x || o[0]?.id || '') }).catch(() => undefined)
  }, [youthId, adopt])

  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter(x => x !== v) : [...list, v])
  const guardian = age < 18 ? consent : null
  const run = async (name: string, fn: () => Promise<void>) => { setBusy(name); setError(''); setMsg(''); try { await fn() } catch (e) { setError(aiErrorMessage(e, lang, errText(e))) } finally { setBusy('') } }

  const upload = () => run('upload', async () => {
    if (!file) throw new Error(t.needFile)
    const content_base64 = await fileToBase64(file)
    adopt(await portal.uploadResume({ youth_id: youthId, filename: file.name, content_base64, age, district, education, interests, slots, guardian_consent: guardian }))
    setSel(null)
  })
  const saveDetails = () => run('save', async () => {
    const roles = targets.split(',').map(s => s.trim()).filter(Boolean)
    adopt(await portal.putProfile({ youth_id: youthId, age, district, education, interests, slots, target_roles: roles, guardian_consent: guardian }))
    setMsg(t.saved)
  })
  const confirmHours = () => run('confirm', async () => {
    setRecord(await portal.confirmRecord({ youth_id: youthId, opportunity_id: hostOpp, hours: hostHours, role: hostRole, skills: hostSkills.split(',').map(s => s.trim()).filter(Boolean) }))
    setMsg(t.saved)
  })
  const issue = () => run('issue', async () => {
    const { passport: p, raw } = await agent.issuePassport(youthId)
    setPassport(p)
    // Mock mode has no server to look the id up on, so it keeps the passport in the URL hash; the real stack carries only the id.
    const url = MOCK ? passportUrl(location.origin, p.passport_id, raw) : passportIdUrl(await publicBaseUrl(), location.origin, p.passport_id)
    try { const QR = await import('qrcode'); setQr({ url, img: await QR.toDataURL(url, { width: 240, margin: 1, errorCorrectionLevel: 'L' }) }) } catch { setQr({ url, img: null }) }
  })

  const lines = profile?.resume_lines ?? []
  const hl = new Set(sel?.source_lines ?? [])
  const isHost = role === 'host'

  return <div className="page-shell profile-page">
    <div className="page-intro"><span className="kicker">{t.kicker}</span><h1>{t.title}</h1><p>{t.sub}</p>
      <div aria-live="polite">{error && <div className="callout bad" role="alert">{error}</div>}{msg && <p className="callout" role="status">{msg}</p>}</div></div>
    <div className="pf-grid">
      <section className="work-panel pf-details" aria-labelledby="pf-d">
        <h2 id="pf-d">{t.details}</h2>
        {profile && <p className="small-caveat">{t.label}: <b data-testid="label">{profile.label}</b></p>}
        <div className="youth-row"><label className="field"><span>{t.age}</span><input type="number" min={10} max={60} value={age} onChange={e => setAge(Number(e.target.value) || 0)} /></label>
          <label className="field"><span>{t.district}</span><input list="pf-districts" value={district} onChange={e => setDistrict(e.target.value)} /></label></div>
        <datalist id="pf-districts">{DISTRICTS.map(d => <option key={d} value={d} />)}</datalist>
        <label className="field"><span>{t.education}</span><select value={education} onChange={e => setEducation(e.target.value as Education)}>{EDU.map(x => <option key={x} value={x}>{t.edu[x]}</option>)}</select></label>
        <fieldset className="chips"><legend>{t.interests}</legend>{INTERESTS.map(k => <button type="button" key={k} className={`pick ${interests.includes(k) ? 'on' : ''}`} aria-pressed={interests.includes(k)} onClick={() => toggle(interests, setInterests, k)}>{t.interest[k]}</button>)}</fieldset>
        <fieldset className="chips"><legend>{t.slots}</legend>{SLOTS.map(s => <button type="button" key={s} className={`pick ${slots.includes(s) ? 'on' : ''}`} aria-pressed={slots.includes(s)} onClick={() => toggle(slots, setSlots, s)}>{t.slot[s]}</button>)}</fieldset>
        <label className="field"><span>{t.targets}</span><input value={targets} onChange={e => setTargets(e.target.value)} /></label>
        {age < 18 && <label className="check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> {t.consent}<small>{t.consentMinor}</small></label>}
        {profile && profile.age < 18 && <p><Link to="/guardian" className="btn ghost" data-testid="open-guardian">{t.guardianLink}</Link></p>}
        <label className="field"><span>{t.resume}</span><input type="file" accept=".pdf,.docx,.txt,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" data-testid="resume-file" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
        <div className="pw-actions"><button type="button" className="btn" onClick={upload} disabled={busy !== ''}>{busy === 'upload' ? t.uploading : t.upload}</button>
          <button type="button" className="btn ghost" onClick={saveDetails} disabled={busy !== '' || !profile}>{busy === 'save' ? t.saving : t.save}</button></div>
        {!profile && <p className="small-caveat">{t.needProfile}</p>}
      </section>

      <VoicePanel youthId={youthId} profile={profile} onProfile={p => { adopt(p); setSel(null) }} />

      <section className="work-panel pf-facts" aria-labelledby="pf-f">
        <h2 id="pf-f">{t.facts}</h2><p className="small-caveat">{t.factsHint}</p>
        {profile && profile.skills.length > 0 && <div className="pf-skills"><h3>{t.skillsFound}</h3><ul className="chips-row" data-testid="skills">{profile.skills.map(k => <li key={k} className="gap-chip">{k}</li>)}</ul></div>}
        {profile && <StrengthMeter profile={{ age: profile.age, lat: profile.lat ?? 26.45, lon: profile.lon ?? 80.33, district: profile.district, skills: profile.skills, interests: profile.interests, available_slots: profile.slots }} onApply={(k, v) => { if (k === 'slot') toggle(slots, setSlots, v); else if (k === 'interest') toggle(interests, setInterests, v) }} />}
        {profile && profile.facts.length > 0 ? <div className="pf-split">
          <ul className="pf-factlist" data-testid="facts">{profile.facts.map(f => <li key={f.id}><button type="button" className={`fact ${sel?.id === f.id ? 'on' : ''}`} aria-pressed={sel?.id === f.id} onClick={() => setSel(f)}><span className="fact-id">{f.id}</span><span className="fact-kind">{f.kind}</span>{f.text}{selfReportedLabel(f, lang) && <em className="fact-self" data-testid="fact-self"> · {selfReportedLabel(f, lang)}</em>}</button></li>)}</ul>
          <div className="pf-source" aria-live="polite" data-testid="source-panel"><h3>{t.source}</h3>{!sel && <p className="small-caveat">{t.pickFact}</p>}
            {sel?.quote && <p className="pf-quote" data-testid="fact-quote">{VOICE_L[lang].youSaid}: <q>{sel.quote}</q></p>}
            <ol className="pf-lines">{lines.map((l, i) => <li key={i} value={i + 1} className={hl.has(i + 1) ? 'hl' : ''}>{hl.has(i + 1) ? <mark>{l}</mark> : l}</li>)}</ol></div>
        </div> : <p className="empty-state">{t.noFacts}</p>}
      </section>

      <section className="work-panel pf-record" aria-labelledby="pf-r">
        <h2 id="pf-r">{t.record}</h2>
        <p className="pf-total">{t.total}: <b data-testid="record-hours">{record?.hours ?? 0}</b></p>
        {record && record.entries.length > 0 ? <ul className="pf-entries" data-testid="record-entries">{record.entries.map((e, i) => <li key={i}><b>{e.title}</b><span>{e.role ?? 'Volunteer'} · {e.hours} {t.hours} · {e.skills.join(', ')}</span><em>{t.confirmedBy}</em></li>)}</ul> : <p className="empty-state">{t.recordNone}</p>}
        <Link className="text-link" to="/pathway">{t.goPath}</Link>
        <fieldset className="pf-host" disabled={!isHost}><legend>{t.host}</legend>
          <p className="small-caveat">{isHost ? t.hostHint : t.hostOnly}</p>
          <label className="field"><span>{t.opp}</span><select value={hostOpp} onChange={e => setHostOpp(e.target.value)}>{opps.map(o => <option key={o.id} value={o.id}>{o.title}</option>)}</select></label>
          <div className="youth-row"><label className="field"><span>{t.hrs}</span><input type="number" min={0.5} step={0.5} value={hostHours} onChange={e => setHostHours(Number(e.target.value) || 0)} /></label>
            <label className="field"><span>{t.roleLbl}</span><input value={hostRole} onChange={e => setHostRole(e.target.value)} /></label></div>
          <label className="field"><span>{t.skillsLbl}</span><input value={hostSkills} onChange={e => setHostSkills(e.target.value)} /></label>
          <button type="button" className="btn ghost" onClick={confirmHours} disabled={!isHost || busy !== '' || !hostOpp}>{t.confirm}</button></fieldset>
      </section>

      <section className="work-panel pf-passport" aria-labelledby="pf-p">
        <h2 id="pf-p">{t.passport}</h2><p className="small-caveat">{t.passportSub}</p>
        <button type="button" className="btn" onClick={issue} disabled={busy !== '' || !profile}>{busy === 'issue' ? t.issuing : t.issue}</button>
        {passport && qr && <div className="passport-card" data-testid="passport-card" aria-live="polite">
          <div><span className="kicker">SevaSetu · {t.passport}</span>
            <p>{t.passportId}: <b data-testid="passport-id">{passport.passport_id}</b></p>
            <p>{t.total}: <b>{passport.claims.hours ?? record?.hours ?? 0}</b>{!hasConfirmedHours(passport.claims) && <> · <span data-testid="passport-no-hours">{t.noHours}</span></>} · {passport.claims.label ?? profile?.label ?? ''}</p>
            <p>{t.issued}: <span data-testid="passport-issued">{formatIst(passport.issued_at, lang)}</span></p>
            <p className="pf-verify">{t.verifyLink}: <a href={qr.url} data-testid="verify-link">{qr.url.slice(0, 70)}…</a></p></div>
          {qr.img ? <img src={qr.img} width={240} height={240} alt={t.qrAlt} data-testid="passport-qr" /> : <p className="callout" role="status">{t.qrFail}<br /><code className="pf-url">{qr.url}</code></p>}
        </div>}
      </section>

      <DataRights youthId={youthId} onErased={() => { setProfile(null); setRecord(null); setPassport(null); setQr(null); setSel(null) }} />
    </div>
  </div>
}
