// Guardian view logic: picking the language, which consent button to offer, and the ?mock=1 stand-in for
// GET /api/portal/guardian/{youth_id}. The mock is built only from stored fields, in the same shape and with the same fixed sentences as
// backend/app/portal/guardian.py (it is a stand-in, not a second source of truth: the real stack never uses it).
import type { AgentAction, Bi, GuardianConsentState, GuardianItem, GuardianSummary, Opportunity, Profile } from './portalTypes'

export type Lang = 'en' | 'hi'
export const pick = (b: Bi, lang: Lang): string => b[lang]

/** The one button to offer. Grant while consent is off, revoke while it is on. */
export function consentAction(state: GuardianConsentState): 'grant' | 'revoke' { return state === 'granted' ? 'revoke' : 'grant' }

/** Under-18 only: the guardian view and its link exist only for them. */
export const isMinor = (age: number | null | undefined): boolean => typeof age === 'number' && age < 18

export const STATUS_TONE: Record<GuardianItem['status'], 'ok' | 'wait' | 'stop'> = { sent: 'ok', queued: 'wait', waiting_consent: 'stop', next_run: 'wait', withdrawn: 'stop', closed_deadline: 'stop', closed_full: 'stop' }

const both = (en: string, hi: string): Bi => ({ en, hi })
const MANDATE: GuardianSummary['mandate'] = {
  en: ['The agent only suggests. It never applies for someone under 18 by itself.',
    "Every application needs one tap from the young person, and the guardian's consent must be on file.",
    'Without consent the agent skips every opportunity. Nothing is lined up for a tap.',
    'Risky or hazardous work is never shown to anyone under 18.',
    'The agent works only inside SevaSetu. It uses only true facts from the resume and the verified record.',
    'Anything the agent did can be withdrawn at any time. Consent can be taken back at any time.'],
  hi: ['एजेंट सिर्फ़ सुझाव देता है। 18 साल से कम उम्र के लिए वह अपने आप कभी आवेदन नहीं करता।',
    'हर आवेदन के लिए युवा को एक टैप करना होता है, और अभिभावक की सहमति दर्ज होनी चाहिए।',
    'सहमति के बिना एजेंट हर अवसर छोड़ देता है। टैप के लिए कुछ भी तैयार नहीं होता।',
    'जोखिम भरा या खतरनाक काम 18 साल से कम उम्र वालों को कभी नहीं दिखाया जाता।',
    'एजेंट सिर्फ़ सेवासेतु के अंदर काम करता है। वह सिर्फ़ रिज़्यूमे और सत्यापित रिकॉर्ड की सही बातें इस्तेमाल करता है।',
    'एजेंट का किया हुआ कोई भी काम कभी भी वापस लिया जा सकता है। सहमति भी कभी भी वापस ली जा सकती है।'],
}
const CONSENT_TEXT: Record<GuardianConsentState, Bi> = {
  granted: both('Consent is given. The young person may send the suggestions below with one tap.', 'सहमति दी गई है। युवा नीचे के सुझाव एक टैप से भेज सकता है।'),
  revoked: both('Consent was taken back. No application can be sent until it is given again.', 'सहमति वापस ले ली गई है। दोबारा दिए जाने तक कोई आवेदन नहीं भेजा जा सकता।'),
  not_given: both('Consent has not been given. No application can be sent.', 'सहमति नहीं दी गई है। कोई आवेदन नहीं भेजा जा सकता।'),
}
const STATUS_TEXT: Record<GuardianItem['status'], Bi> = {
  sent: both('Sent after one tap', 'एक टैप के बाद भेजा गया'), queued: both('Waiting for one tap', 'एक टैप का इंतज़ार'),
  waiting_consent: both('Waiting for guardian consent', 'अभिभावक की सहमति का इंतज़ार'),
  next_run: both('Consent given. The agent will line it up on its next run.', 'सहमति दी गई है। एजेंट अगली बार इसे तैयार करेगा।'),
  withdrawn: both('Withdrawn after it was sent', 'भेजने के बाद वापस ले लिया गया'),
  closed_deadline: both('Closed: the deadline has passed', 'बंद: आवेदन की अंतिम तारीख निकल चुकी है'), closed_full: both('Closed: no seats left', 'बंद: कोई सीट नहीं बची'),
}
const ACTION: Record<Opportunity['type'], Bi> = {
  volunteer_drive: both('join a volunteer drive', 'स्वयंसेवक अभियान में शामिल होना'), workshop: both('attend a workshop', 'कार्यशाला में भाग लेना'),
  program: both('take a training programme', 'प्रशिक्षण कार्यक्रम में पढ़ना'), internship: both('work as an intern', 'इंटर्न के रूप में काम करना'),
  fellowship: both('take part in a fellowship', 'फेलोशिप में भाग लेना'), job: both('do a job', 'नौकरी करना'),
}
const PERIOD: Record<string, Bi> = { month: both('a month', 'प्रति माह'), total: both('in total', 'कुल'), hour: both('an hour', 'प्रति घंटा'), year: both('a year', 'प्रति वर्ष') }
/** Organiser-written free text: phone numbers, emails and links are masked (mirrors guardian.py _clean). */
const CONTACT = /(?<!\w)[\w.+-]+@[\w-]+(?:\.[\w-]+)+|https?:\/\/\S+|www\.\S+|\b(?:wa\.me|t\.me)\/\S+|\b[\w-]+\.(?:com|in|org|gov|net)\b\S*|(?<!\d)(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?!\d)|(?<!\d)\d[\d\s-]{7,}\d(?!\d)/gi
export const cleanText =(t: string): string => t.replace(CONTACT, '[contact removed]')
const rs = (n: number) => 'Rs ' + n.toLocaleString('en-IN')

function money(o: Opportunity, flagged = false): GuardianItem['money'] {
  if (flagged) return { code: 'distrust', ...both('Do not rely on the money details. Do not pay anything.', 'पैसे की जानकारी पर भरोसा न करें। कुछ भी पैसा न दें।') }
  const p = o.pay
  if (!p) return { code: 'none_listed', ...both('No fee is listed.', 'कोई फीस नहीं लिखी है।') }
  if (p.kind === 'free') return { code: 'free', ...both('No fee. The listing says it is free.', 'कोई फीस नहीं। सूचना में लिखा है कि यह मुफ्त है।') }
  const span = p.amount_min === p.amount_max ? rs(p.amount_min) : `${rs(p.amount_min)} to ${rs(p.amount_max)}`
  const amt = (l: Lang) => `${span} ${PERIOD[p.period][l]}`
  return p.kind === 'fee'
    ? { code: 'fee', ...both(`Costs money: ${amt('en')}. The agent never pays. Ask before you agree.`, `पैसे लगते हैं: ${amt('hi')}। एजेंट कभी पैसे नहीं देता। हाँ कहने से पहले पूछ लीजिए।`) }
    : { code: p.kind, ...both(`No fee. It pays ${amt('en')}.`, `कोई फीस नहीं। इसमें ${amt('hi')} मिलते हैं।`) }
}

/** Mock of the backend summary. ``actions`` are this youth's own actions in order; ``log`` is the grant/revoke log, oldest first. */
export function mockGuardianSummary(profile: Profile, actions: AgentAction[], opps: Opportunity[], orgName: (id: string) => string, log: { action: 'granted' | 'revoked'; at: string }[], held: ReadonlySet<string> = new Set(), now?: string): GuardianSummary {
  const granted = profile.guardian_consent === true
  const state: GuardianConsentState = granted ? 'granted' : profile.guardian_consent === false && log.at(-1)?.action === 'revoked' ? 'revoked' : 'not_given'
  const withdrawnSent = new Set(actions.filter(a => a.approves && a.withdrawn).map(a => a.approves))
  const latest = new Map<string, AgentAction>()
  for (const a of actions) if (!a.withdrawn && !a.approves && (a.kind === 'queued_for_approval' || (a.kind === 'skipped' && a.reason === 'guardian consent needed'))) latest.set(a.opportunity_id, a)
  const today = (now ?? actions.reduce((mx, a) => (a.at > mx ? a.at : mx), '')).slice(0, 10)   // one clock: the given time, else the last simulated run, never the wall clock
  const items: GuardianItem[] = []
  for (const [id, a] of latest) {
    const o = opps.find(x => x.id === id)
    if (!o || held.has(id) || o.hazardous || (o.type === 'job' && profile.age < 14)) continue
    const status: GuardianItem['status'] = a.approved ? (withdrawnSent.has(a.id) ? 'withdrawn' : 'sent')      // an already-sent line stays as it was
      : o.deadline && today && o.deadline < today ? 'closed_deadline'      // same rules as match.py: past deadline / no seats left
      : o.seats != null && o.seats_taken >= o.seats ? 'closed_full'
      : a.kind === 'skipped' ? (granted ? 'next_run' : 'waiting_consent') : granted ? 'queued' : 'waiting_consent'
    const skills = cleanText(o.skills_required.join(', '))
    const mode = o.mode === 'onsite' ? 'yes' : o.mode === 'hybrid' ? 'partly' : 'no'
    items.push({
      opportunity_id: o.id, type: o.type, title: cleanText(o.title), run_by: cleanText(orgName(o.org_id)), status, status_text: STATUS_TEXT[status],
      where: o.district ? both(`District: ${cleanText(o.district)}`, `ज़िला: ${cleanText(o.district)}`) : both('District: not stated', 'ज़िला: नहीं लिखा'),
      when: o.start_date || o.slot || o.deadline ? both([o.start_date && `Starts ${o.start_date}`, o.slot && `Time slot: ${o.slot}`, o.deadline && `Apply by ${o.deadline}`].filter(Boolean).join('. '),
        [o.start_date && `शुरू: ${o.start_date}`, o.slot && `समय: ${o.slot}`, o.deadline && `आवेदन की आखिरी तारीख: ${o.deadline}`].filter(Boolean).join('। ')) : both('Dates: not stated', 'तारीख: नहीं लिखी'),
      hours: o.duration_weeks ? both(`Lasts ${o.duration_weeks} weeks`, `${o.duration_weeks} हफ्ते चलता है`) : both('Hours: not stated in the listing', 'घंटे: सूचना में नहीं लिखे'),
      money: money(o), scam_check: { flagged: false, check: 'rules-only check', ...both('Scam check: no warning signs found (rules-only check).', 'धोखाधड़ी जाँच: कोई चेतावनी नहीं मिली (सिर्फ़ नियमों से जाँच)।') },
      in_person: mode, in_person_text: mode === 'yes' ? both('In person, at the place named.', 'आमने-सामने, बताई गई जगह पर।') : mode === 'partly' ? both('Partly in person, partly online.', 'कुछ आमने-सामने, कुछ ऑनलाइन।') : both('Online. No travel.', 'ऑनलाइन। कहीं जाना नहीं।'),
      what_you_do: both(`What the young person would do: ${ACTION[o.type].en}.${skills ? ` Skills asked for: ${skills}.` : ' No special skills are listed.'}`,
        `युवा क्या करेगा: ${ACTION[o.type].hi}।${skills ? ` माँगे गए हुनर: ${skills}।` : ' कोई खास हुनर नहीं लिखा है।'}`),
    })
  }
  const last = log.at(-1)
  return {
    youth_id: profile.youth_id, label: profile.label, age: profile.age,
    consent: { state, granted, at: last && state !== 'not_given' && (last.action === 'granted') === granted ? last.at : null, text: CONSENT_TEXT[state],
      how_to_revoke: both('To take consent back, press the Withdraw consent button on this page. It works at once. Applications already sent are not recalled by it; they can be withdrawn from the agent log.',
        "सहमति वापस लेने के लिए इस पेज का 'सहमति वापस लें' बटन दबाइए। यह तुरंत असर करता है। जो आवेदन पहले भेजे जा चुके हैं वे इससे वापस नहीं होते; उन्हें एजेंट लॉग से वापस लिया जा सकता है।"),
      how_to_grant: both('To give consent, press the Give consent button on this page. You can take it back at any time.', "सहमति देने के लिए इस पेज का 'सहमति दें' बटन दबाइए। आप इसे कभी भी वापस ले सकते हैं।") },
    mandate: MANDATE, opportunities: items,
    empty_text: both('The agent has not suggested anything for this young person yet.', 'एजेंट ने अभी तक इस युवा के लिए कुछ सुझाया नहीं है।'),
    note: 'Demo identity, not authentication. Built only from stored fields; no model wrote this.',
  }
}
