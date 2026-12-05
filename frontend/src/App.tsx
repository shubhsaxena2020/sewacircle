import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Link, Route, Routes, useLocation } from 'react-router'
import { Context, useUi, type UiContext } from './ui-context'
import { api, MOCK, setDemoRole } from './api'
import { ROLE_DENIED_EVENT, type RoleDenied } from './roleDenied'
import { tr, type Key, type Lang } from './i18n'
import './pathway.css'

const Story = lazy(() => import('./Story'))
const Console = lazy(() => import('./Console'))
const Volunteer = lazy(() => import('./Volunteer'))
const District = lazy(() => import('./District'))
const Method = lazy(() => import('./Method'))
const Youth = lazy(() => import('./Youth'))
const Applicants = lazy(() => import('./Applicants'))
const Trust = lazy(() => import('./Trust'))
const Pathway = lazy(() => import('./Pathway'))
const PathwayProfile = lazy(() => import('./Profile'))
const PathwayAgent = lazy(() => import('./Agent'))
const PathwayPost = lazy(() => import('./PostOpportunity'))
const Guardian = lazy(() => import('./Guardian'))
const PassportVerify = lazy(() => import('./PassportVerify'))
const Schemes = lazy(() => import('./Schemes'))
const ImpactReport = lazy(() => import('./ImpactReport'))

const ROLE_KEY: Record<string, Key> = { organiser: 'roleOrganiser', host: 'roleHost', volunteer: 'roleVolunteer', viewer: 'roleViewer' }

// red-team B10: an unknown address said nothing (header and footer only)
function NotFound() {
  const { t } = useUi()
  return <div className="page-shell" data-testid="not-found"><div className="page-intro"><span className="kicker">404</span><h1>{t('notFoundTitle')}</h1><p>{t('notFoundText')}</p><p><Link className="btn" to="/">{t('notFoundHome')}</Link></p></div></div>
}

function Frame() {
  const [lang, setLang] = useState<Lang>(() => localStorage.getItem('sewa-lang') === 'hi' ? 'hi' : 'en')
  const [projector, setProjector] = useState(() => localStorage.getItem('sewa-projector') === 'true')
  const [role, setRole] = useState(() => localStorage.getItem('sewa-role') || 'organiser')
  const [actions, setActions] = useState<string[]>([])
  const [backendDown, setBackendDown] = useState(false)
  const [denied, setDenied] = useState<RoleDenied | null>(null)   // red-team B9: a page call the current demo role may not make
  const [llmMode, setLlmMode] = useState('')   // from /api/health; says on every page whether new inputs can reach the model
  const location = useLocation()
  useEffect(() => { localStorage.setItem('sewa-lang', lang); document.documentElement.lang = lang }, [lang])
  useEffect(() => { localStorage.setItem('sewa-projector', String(projector)); document.documentElement.classList.toggle('projector', projector) }, [projector])
  useEffect(() => { localStorage.setItem('sewa-role', role); setDemoRole(role) }, [role])
  useEffect(() => { let active = true; api.capabilities(role).then(data => { if (active) setActions(data.actions) }).catch(() => { if (active) setActions([]) }); return () => { active = false } }, [role])
  useEffect(() => { window.scrollTo(0, 0) }, [location.pathname])
  useEffect(() => { const on = (e: Event) => setDenied((e as CustomEvent<RoleDenied>).detail); window.addEventListener(ROLE_DENIED_EVENT, on); return () => window.removeEventListener(ROLE_DENIED_EVENT, on) }, [])
  // eslint-disable-next-line react-hooks/set-state-in-effect -- a new page or a new role starts without the old page's denial
  useEffect(() => { setDenied(null) }, [location.pathname, role])
  // the page fetched with the old role on mount; reload it under the new one
  const switchRole = (next: string) => { localStorage.setItem('sewa-role', next); window.location.reload() }
  // A missing backend used to show up only as an empty drive list. Say it plainly and offer the built-in demo data.
  useEffect(() => {
    if (MOCK) return
    let active = true
    const check = () => api.health().then(h => { if (active) { setBackendDown(false); setLlmMode(h.llm_mode ?? '') } }).catch(() => { if (active) setBackendDown(true) })
    check(); const id = setInterval(check, 15000)
    return () => { active = false; clearInterval(id) }
  }, [])
  const ctx: UiContext = { lang, role, actions, t: key => tr(lang, key), toggleLang: () => setLang(v => v === 'en' ? 'hi' : 'en') }
  return <Context.Provider value={ctx}>
    <a className="skip" href="#main">{ctx.t('skip')}</a>
    <div className="notice"><span className="notice-dot" />{ctx.t('synthetic')}{MOCK && <b className="mock-notice">{lang === 'hi' ? 'नमूना मोड · असली नहीं' : 'MOCK · not live'}</b>}{!MOCK && llmMode && <span className={'ai-mode' + (llmMode === 'replay' ? ' mock-notice' : '')} data-testid="ai-mode" data-mode={llmMode}> · {ctx.t(llmMode === 'replay' ? 'aiModeReplay' : 'aiModeLive')}</span>}<span className="notice-right">{ctx.t('unaffiliated')}</span></div>
    {backendDown && <div className="backend-down" role="alert">{lang === 'hi' ? <><b>सेवासेतु बैकएंड चालू नहीं है या उससे संपर्क नहीं हो पा रहा</b>, इसलिए अभियान, टीमें और आँकड़े लोड नहीं हो सकते। इसे दूसरे टर्मिनल में चालू करें (<code>TEAM-HANDOFF.md</code> देखें या <code>start.ps1</code> / <code>start.sh</code> चलाएँ), या <a href={`${location.pathname}?mock=1`}>बिल्ट-इन डेमो डेटा के साथ साइट खोलें</a>।</> : <><b>The SevaSetu backend is not running or not reachable</b>, so drives, crews and numbers cannot load. Start it in a second terminal (see <code>TEAM-HANDOFF.md</code> or run <code>start.ps1</code> / <code>start.sh</code>), or <a href={`${location.pathname}?mock=1`}>open the site with built-in demo data</a>.</>}</div>}
    {denied && <div className="role-denied" role="alert" data-testid="role-denied">{ctx.t('roleDeniedText').replace('{role}', ctx.t(ROLE_KEY[denied.role] ?? 'roleOrganiser'))} <button className="btn" onClick={() => switchRole(denied.suggest)}>{ctx.t('roleDeniedSwitch').replace('{role}', ctx.t(ROLE_KEY[denied.suggest] ?? 'roleOrganiser'))}</button></div>}
    <header className="site-header">
      <Link to="/" className="logo"><span className="logo-mark">◉</span><span>Seva<span className="logo-accent">Setu</span><small>{ctx.t('logoTag')}</small></span></Link>
      <nav aria-label={ctx.t('mainNav')}><Link to="/">{ctx.t('navStory')}</Link><Link to="/youth">{ctx.t('navYouth')}</Link><Link to="/applicants">{ctx.t('navApplicants')}</Link><Link to="/console">{ctx.t('navConsole')}</Link><Link to="/volunteer">{ctx.t('navVolunteer')}</Link><Link to="/districts">{ctx.t('navDistricts')}</Link><Link to="/method">{ctx.t('navMethod')}</Link><span className="nav-group" role="group" aria-label={ctx.t('pathwayGroup')}><Link to="/pathway">{ctx.t('navPathway')}</Link><Link to="/profile">{ctx.t('navProfile')}</Link><Link to="/schemes">{ctx.t('navSchemes')}</Link><Link to="/agent">{ctx.t('navAgent')}</Link>{role === 'organiser' && <Link to="/post">{ctx.t('navPost')}</Link>}</span>{actions.includes('read_reports') && <Link to="/trust">{ctx.t('navReports')}</Link>}</nav>
      <div className="header-actions"><label className="role-switch"><span>{ctx.t('roleSimulation')}<br/><small>{ctx.t('roleNote').replace('{n}', String(actions.length))}</small></span><select aria-label={lang === 'hi' ? 'डेमो भूमिका (सिमुलेशन, लॉगिन नहीं)' : 'Demo role (simulation, not authentication)'} value={role} onChange={e => setRole(e.target.value)}><option value="organiser">{ctx.t('roleOrganiser')}</option><option value="host">{ctx.t('roleHost')}</option><option value="volunteer">{ctx.t('roleVolunteer')}</option><option value="viewer">{ctx.t('roleViewer')}</option></select></label><button className="text-button" aria-pressed={projector} onClick={() => setProjector(v => !v)}>{ctx.t(projector ? 'standardMode' : 'projectorButton')}</button><button className="lang-button" onClick={ctx.toggleLang}>{lang === 'en' ? 'हिन्दी' : 'English'}</button></div>
    </header>
    <main id="main"><Suspense fallback={<div className="loading-page">{lang === 'hi' ? 'सेवासेतु · लोड हो रहा है…' : 'SevaSetu · Loading…'}</div>}><Routes><Route path="/" element={<Story lang={lang} />} /><Route path="/youth" element={<Youth />} /><Route path="/applicants" element={<Applicants />} /><Route path="/console" element={<Console />} /><Route path="/volunteer" element={<Volunteer />} /><Route path="/districts" element={<District />} /><Route path="/method" element={<Method />} /><Route path="/trust" element={<Trust />} /><Route path="/pathway" element={<Pathway />} /><Route path="/profile" element={<PathwayProfile />} /><Route path="/schemes" element={<Schemes />} /><Route path="/agent" element={<PathwayAgent />} /><Route path="/post" element={<PathwayPost />} /><Route path="/guardian" element={<Guardian />} /><Route path="/passport/:id" element={<PassportVerify />} /><Route path="/drive/:key" element={<SharePage />} /><Route path="/impact/:taskId" element={<ImpactReport />} /><Route path="*" element={<NotFound />} /></Routes></Suspense></main>
    <footer className="site-footer"><Link to="/">SevaSetu</Link><span>{ctx.t('synthetic')} · {ctx.t('unaffiliated')}</span></footer>
  </Context.Provider>
}

function SharePage() {
  const [summary, setSummary] = useState<Record<string, unknown> | null>(null)
  const [error, setError] = useState('')
  useEffect(() => { api.drive(location.pathname.split('/').pop() ?? '').then(setSummary).catch(e => setError(e.message)) }, [])
  const roles = Array.isArray(summary?.roles) ? summary.roles as Array<{ role?: string; count?: number; required_skills?: string[]; safety_critical?: boolean }> : []
  return <div className="page-shell share-page"><section className="page-intro"><span className="kicker">Public drive summary · synthetic</span><h1>{summary ? String(summary.title) : 'One drive, one snapshot.'}</h1>{error ? <p role="alert">{error}</p> : summary ? <><p>{String(summary.district)} · {String(summary.block)}</p><div className={`share-verdict ${summary.ready ? 'ready' : 'not-ready'}`}>{summary.ready ? 'READY' : summary.ready === false ? 'NOT READY' : 'Not computed'}<span>{summary.stale ? 'Stale plan · recompute before sharing' : 'Snapshot is current'}</span></div><p>{String(summary.notice ?? 'This summary contains no volunteer identities.')}</p><h2>Roles in this drive</h2><ul className="share-roles">{roles.map((r,i)=><li key={`${r.role}-${i}`}><strong>{r.count ?? '—'} × {r.role}</strong><small>{r.required_skills?.join(', ')}{r.safety_critical ? ' · host-checked skill required' : ''}</small></li>)}</ul><p className="small-caveat">Last computed: {String(summary.computed_at ?? 'Not computed')} · Synthetic data · Not affiliated with MY Bharat or any government body.</p></> : <p>Loading share…</p>}</section></div>
}

export default function App() { return <BrowserRouter><Frame /></BrowserRouter> }
