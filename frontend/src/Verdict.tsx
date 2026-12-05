import { Check, ClipboardCopy, Zap } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useUi } from './ui-context'
import { formatNumber, formatSlot } from './i18n'
import type { RecruitRequest, RosterResult } from './types'

export function VerdictPanel({roster,title,block}:{roster:RosterResult;title:string;block:string}) {
  const {t,lang}=useUi();const ready=roster.ready===true;const undecided=roster.undecided===true
  const reducedMotion=useReducedMotion()
  return <motion.section key={undecided?'undecided':ready?'yes':'no'} className={'verdict-panel '+(undecided?'is-undecided':ready?'is-ready':'not-ready')} role="status" aria-live="polite" initial={reducedMotion?false:{scale:.98,opacity:0}} animate={{scale:1,opacity:1}} transition={{duration:reducedMotion?0:.2}}><div className="verdict-icon">{ready?<Check size={32}/>:<Zap size={32}/>}</div><div><span className="kicker">{title} · {block}</span><h2>{undecided?t('verdictUndecided'):ready?t('verdictReady'):t('verdictNo')}</h2><p>{undecided?t('verdictUndecidedText'):ready?t('verdictReadyText'):t('verdictNoText')}</p></div><div className="verdict-ratio"><strong>{formatNumber(roster.metrics.slots_filled,lang)} / {formatNumber(roster.metrics.slots_required,lang)}</strong><span>{t('coverage')}</span></div></motion.section>
}
export function RecruitRequests({requests,onCopy,copied}:{requests:RecruitRequest[];onCopy:(request:RecruitRequest)=>void;copied:boolean}) {
  const {t,lang}=useUi()
  return <section className="work-panel recruit-panel"><h3>{t('recruitRequests')}</h3>{requests.length?requests.map((r,i)=><div className="recruit-row" key={i}><div><strong>{formatNumber(r.needed,lang)} × {r.role}</strong><p>{r.reason}</p><small>{r.area} · {formatSlot(r.slot,lang)} · {formatNumber(r.max_travel_km,lang)} {t('km')} {r.checked_skill_required&&`· ${t('checkedRule')}`}</small></div><button className="button outline" onClick={()=>onCopy(r)}><ClipboardCopy size={16}/>{copied?t('copied'):t('copy')}</button></div>):<p>{t('noRequests')}</p>}</section>
}
