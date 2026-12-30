// The tracker: checks sign-in, then shows the navigation (side rail on computers,
// a bottom bar with the main sections and a three-line menu button for all of them on phones), the page title bar and the current page.
import { AnimatePresence, LayoutGroup, motion, MotionConfig } from 'motion/react'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { go as goPage } from '../routes'
import * as api from '../supa'
import type { Profile } from '../types'
import '../styles/app.css'
import '../styles/shell.css'
import '../styles/light.css'
import '../styles/board.css'
import Activity from './Activity'
import { MyAttendance, TeamCalendars, TeamToday } from './Attendance'
import { ApplyLeave, LeaveRequests } from './Leave'
import Meetings from './Meetings'
import Punch from './Punch'
import Chat from './Chat'
import { CalendarConnect, useFinishCalendarConnect } from './CalendarConnect'
import Content from './Content'
import ContentCalendar from './ContentCalendar'
import { PhoneAppButtons } from './PhoneApp'
import { Logo } from '../brand'
import { IconCalendar, IconChart, IconClientCal, IconClients, IconLeads, IconDocs, IconHome, IconMoon, IconOut, IconProposal, IconSalary, IconSun, IconTasks, IconTeam } from './icons'
import { canSeeProposals } from './proposalData'
import Proposals from './Proposals'
import Clients from './Clients'
import Leads from './Leads'
// Documents loads its PDF engine and fonts only when opened.
const Documents = lazy(() => import('../docs/Documents'))
const Business = lazy(() => import('./Business'))
const Salary = lazy(() => import('./Salary'))
import { getTheme, setTheme, type Theme } from '../theme'
import { now, RM, toast } from './lib'
import { ORDER, type AttSub, type Tab, type TeamSub } from './nav'
import Overview from './Overview'
import Reminders, { remGroups } from './Reminders'
import { endVisit, useVisitLog } from './visits'
import { FILTERS_OFF, StoreProvider, useStore } from './store'
import Tasks from './Tasks'
import Performance, { WorkLoad } from './Performance'
import { People, Approvals } from './Team'
import { initVoice, stopVoice } from './voice'

const SECTIONS: Array<{ tab: Tab; label: string; icon: ReactNode }> = [
  { tab: 'overview', label: 'Overview', icon: <IconHome /> },
  { tab: 'business', label: 'Business', icon: <IconChart /> },
  { tab: 'salary', label: 'Salary', icon: <IconSalary /> },
  { tab: 'tasks', label: 'Tasks', icon: <IconTasks /> }, // also covers an open idea or copy ('content')
  { tab: 'leads', label: 'Leads', icon: <IconLeads /> },
  { tab: 'clientList', label: 'Clients', icon: <IconClients /> },
  { tab: 'clients', label: 'Client calendar', icon: <IconClientCal /> },
  { tab: 'attendance', label: 'Attendance', icon: <IconCalendar /> },
  { tab: 'team', label: 'Team', icon: <IconTeam /> },
  { tab: 'proposals', label: 'Proposals', icon: <IconProposal /> },
  { tab: 'documents', label: 'Documents', icon: <IconDocs /> },
]
/** Tasks, Content and Meetings are one section with three tabs. */
const isWork = (t: Tab) => t === 'tasks' || t === 'content'
const WORK_SUBS = [['list', 'Tasks'], ['load', 'Team load'], ['perf', 'Performance'], ['meetings', 'Meetings']] as const
const TEAM_SUBS: Array<[TeamSub, string]> = [['people', 'People'], ['approvals', 'Approvals'], ['activity', 'Activity']]
const ATT_OWNER: Array<[AttSub, string]> = [['today', 'Today'], ['calendars', 'Calendars'], ['requests', 'Leave requests']]
const ATT_TEAM: Array<[AttSub, string]> = [['me', 'My attendance'], ['leave', 'Leave']]
const ATT_LOOK: Array<[AttSub, string]> = [...ATT_TEAM, ['today', 'Team today'], ['calendars', 'Team calendars'], ['requests', 'Leave requests']]
const SPRING = { type: 'spring', stiffness: 520, damping: 40 } as const
const IconMenu = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
const IconClose = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>

/** The sections this person can open, with their counts (tasks due, people waiting, leave requests). */
function useNav() {
  const { me, ui, tasks, members, leavePending, seesCal } = useStore()
  const g = remGroups(tasks)
  const badge: Partial<Record<Tab, number>> = {
    tasks: g.late.length + g.today.length,
    team: members.filter((m) => m.status === 'pending').length,
    attendance: leavePending,
  }
  const list = SECTIONS.filter((s) => (s.tab !== 'team' || ui.viewer === 'Owner') && (s.tab !== 'clients' || seesCal) && ((s.tab !== 'proposals' && s.tab !== 'clientList' && s.tab !== 'leads' && s.tab !== 'documents' && s.tab !== 'business') || canSeeProposals(me)) && (s.tab !== 'business' || api.canSeeBusiness(me)) && (s.tab !== 'salary' || api.canSeeSalary(me)))
  const total = list.reduce((n, s) => n + (badge[s.tab] || 0), 0)
  return { list, badge, total, late: g.late.length > 0 }
}

/** Side rail (computers) or the phone menu panel: same items. */
function NavItems({ kind, onPick }: { kind: 'rail' | 'drawer'; onPick: (t: Tab) => void }) {
  const { ui } = useStore()
  const { list, badge, late } = useNav()
  return (
    <>
      {list.map((s) => {
        const on = ui.tab === s.tab || (s.tab === 'tasks' && ui.tab === 'content')
        return (
          <button key={s.tab} className={'ni' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined} onClick={() => onPick(s.tab)}>
            {on && <motion.span layoutId={kind + '-pill'} className="ni-pill" transition={SPRING} />}
            <span className="ni-ic">{s.icon}{!!badge[s.tab] && <span className={'ni-b' + (s.tab === 'tasks' && late ? ' bad' : '')}>{badge[s.tab]! > 99 ? '99+' : badge[s.tab]}</span>}</span>
            <span className="ni-l">{s.label}</span>
          </button>
        )
      })}
    </>
  )
}

/** Sections in the phone bottom bar, in order; everything else is in the three-line menu. */
const DOCK: Tab[] = ['overview', 'tasks', 'leads', 'clientList', 'proposals']

/** Phone bottom bar. People only see the sections they can open. */
function Dock({ onPick }: { onPick: (t: Tab) => void }) {
  const { ui } = useStore()
  const { list, badge, late } = useNav()
  return (
    <nav className="dock" aria-label="Main sections">
      {list.filter((s) => DOCK.includes(s.tab)).map((s) => {
        const on = ui.tab === s.tab || (s.tab === 'tasks' && ui.tab === 'content')
        return (
          <button key={s.tab} className={'dk' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined} onClick={() => onPick(s.tab)}>
            <span className="ni-ic">{s.icon}{!!badge[s.tab] && <span className={'ni-b' + (s.tab === 'tasks' && late ? ' bad' : '')}>{badge[s.tab]! > 99 ? '99+' : badge[s.tab]}</span>}</span>
            <span>{s.label}</span>
          </button>
        )
      })}
    </nav>
  )
}

function Avatar({ name }: { name: string }) {
  return <span className="av-me" aria-hidden="true">{name.trim().charAt(0).toUpperCase() || '?'}</span>
}

function Skeleton() {
  return (
    <div className="skel" aria-busy="true" aria-label="Loading">
      <div className="sk sk-h" />
      <div className="sk-row">{[0, 1, 2, 3].map((i) => <div key={i} className="sk sk-t" />)}</div>
      <div className="sk sk-p" /><div className="sk sk-p" />
    </div>
  )
}

function App() {
  const { me, full, look, seesCal, loadContent, cMode, leavePending, loadLeavePending, ui, set, tasksErr, loadTasks, refreshMembers, setDirectory, hasPending, members } = useStore()
  const [ready, setReady] = useState(false)
  const [menu, setMenu] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const nav = useNav()
  const main = useRef<HTMLElement>(null)
  const prevTab = useRef<Tab>(ui.tab)
  const visit = useVisitLog(me, ready)
  useFinishCalendarConnect()

  // Founder: check for new leave requests every 2 minutes, and say so once when there are some.
  const toldLeave = useRef(false)
  useEffect(() => {
    if (!me.is_owner || !ready) return
    const iv = setInterval(loadLeavePending, 120000)
    return () => clearInterval(iv)
  }, [me.is_owner, ready, loadLeavePending])
  useEffect(() => {
    if (!me.is_owner || !ready || toldLeave.current || !leavePending) return
    toldLeave.current = true
    setTimeout(() => toast(leavePending + ' leave request' + (leavePending === 1 ? '' : 's') + ' waiting for you. Open Attendance > Leave requests.'), 2500)
  }, [me.is_owner, ready, leavePending])

  useEffect(() => {
    let live = true
    ;(async () => {
      if (full) await refreshMembers()
      else setDirectory(await api.teamDirectory().catch(() => []))
      await Promise.all([loadTasks(), loadContent(), loadLeavePending()])
      if (live) setReady(true)
    })()
    initVoice()
    // Past midnight "today" changes: reload so dates and reminders are right.
    const iv = setInterval(() => {
      if (new Date().toDateString() !== now.toDateString() && !hasPending() && !document.hidden) location.reload()
    }, 10 * 60 * 1000)
    return () => { live = false; clearInterval(iv) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Cards rise in, one after another, when a page opens.
  useLayoutEffect(() => {
    const el = main.current
    if (!ready || !el || RM) return
    el.querySelectorAll<HTMLElement>('.hero,.pcard,.tile,.panel,.card,.editor,.filters,.act-card,.att-row').forEach((x, i) => {
      x.classList.remove('rise')
      void x.offsetWidth
      x.classList.add('rise')
      x.style.animationDelay = Math.min(i * 40, 360) + 'ms'
    })
    el.classList.add('enter')
    const t = setTimeout(() => el.classList.remove('enter'), 1500)
    return () => clearTimeout(t)
  }, [ui.anim, ready])

  // Close the phone menu on outside tap.
  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => { if (!(e.target as Element).closest('.me-menu,.me-btn')) setMenu(false) }
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [menu])

  // Phone menu panel: Escape closes it, the page behind does not scroll, and it closes if the window grows to computer size.
  useEffect(() => {
    if (!drawer) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false) }
    const wide = window.matchMedia('(min-width: 900px)')
    const grow = () => { if (wide.matches) setDrawer(false) }
    document.addEventListener('keydown', key)
    wide.addEventListener('change', grow)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', key); wide.removeEventListener('change', grow); document.body.style.overflow = prev }
  }, [drawer])

  const [theme, setThemeState] = useState<Theme>(getTheme)
  function flipTheme() {
    const t: Theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(t); setThemeState(t)
  }

  async function signOut(btn: HTMLButtonElement) {
    btn.disabled = true
    stopVoice()
    await endVisit(visit)
    try { await api.sb.auth.signOut() } catch { /* signed out anyway */ }
    goPage(me.is_owner ? 'owner' : 'login')
  }

  function pick(tab: Tab) {
    setMenu(false)
    setDrawer(false)
    if (tab === ui.tab && ui.taskEdit === null && ui.editId === null && ui.propId === null && ui.cliId === null && ui.leadId === null && ui.docId === null && (tab !== 'tasks' || (ui.taskSub === 'list' && !ui.fClient)) && (tab !== 'documents' || ui.docSub === 'home')) { window.scrollTo({ top: 0, behavior: RM ? 'auto' : 'smooth' }); return }
    set({ ...FILTERS_OFF, tab, taskSub: 'list', editId: null, taskEdit: null, propId: null, cliId: null, leadId: null, docId: null, docSub: 'home', delArm: false, from: null }, true)
    window.scrollTo(0, 0)
  }

  // Pages slide in from the side you're heading to; opening a task or entry slides in from the right.
  const dir = ORDER.indexOf(ui.tab) - ORDER.indexOf(prevTab.current)
  useEffect(() => { prevTab.current = ui.tab }, [ui.tab])
  const detail = (ui.tab === 'tasks' && ui.taskEdit !== null) || (ui.tab === 'content' && ui.editId !== null) || (ui.tab === 'proposals' && ui.propId !== null) || (ui.tab === 'clientList' && ui.cliId !== null) || (ui.tab === 'leads' && ui.leadId !== null) || (ui.tab === 'documents' && ui.docId !== null)
  const pageKey = ui.tab + ':' + (ui.tab === 'tasks' ? ui.taskSub + (ui.taskEdit === null ? ui.fClient : '') : ui.tab === 'attendance' ? ui.attSub : ui.tab === 'team' ? ui.teamSub : ui.tab === 'content' ? ui.cDiv : ui.tab === 'documents' ? ui.docSub : '') + ':' + (detail ? 'd' + (ui.taskEdit ?? ui.editId ?? ui.propId ?? ui.cliId ?? ui.leadId ?? ui.docId) : 'list')
  const dx = detail ? 36 : dir > 0 ? 28 : dir < 0 ? -28 : 0

  const title = ui.tab === 'overview' ? 'Overview' : ui.tab === 'business' ? 'Business' : ui.tab === 'salary' ? 'Salary' : isWork(ui.tab) ? 'Tasks' : ui.tab === 'leads' ? 'Leads' : ui.tab === 'clientList' ? 'Clients' : ui.tab === 'clients' ? 'Client calendar' : ui.tab === 'attendance' ? (me.is_owner || (look && ui.attSub !== 'me' && ui.attSub !== 'leave') ? (ui.attSub === 'requests' ? 'Leave requests' : 'Team attendance') : ui.attSub === 'leave' ? 'Leave' : 'My attendance') : ui.tab === 'proposals' ? 'Proposals' : ui.tab === 'documents' ? 'Documents' : 'Team'
  const pending = members.filter((m) => m.status === 'pending').length
  let page: ReactNode
  if (ui.tab === 'overview') page = <Overview />
  else if (ui.tab === 'tasks') page = ui.taskSub === 'meetings' ? <Meetings /> : ui.taskSub === 'load' && full ? <WorkLoad /> : ui.taskSub === 'perf' && full ? <Performance /> : <Tasks />
  else if (ui.tab === 'content') page = <Content />
  else if (ui.tab === 'clients') page = seesCal ? <ContentCalendar /> : <Overview />
  else if (ui.tab === 'attendance') page = !me.is_owner && (!look || ui.attSub === 'me' || ui.attSub === 'leave') ? (ui.attSub === 'leave' ? <ApplyLeave /> : <MyAttendance />) : ui.attSub === 'calendars' ? <TeamCalendars /> : ui.attSub === 'requests' ? <LeaveRequests /> : <TeamToday />
  else if (ui.tab === 'proposals') page = <Proposals />
  else if (ui.tab === 'business') page = api.canSeeBusiness(me) ? <Suspense fallback={null}><Business /></Suspense> : <Overview />
  else if (ui.tab === 'salary') page = api.canSeeSalary(me) ? <Suspense fallback={null}><Salary /></Suspense> : <Overview />
  else if (ui.tab === 'leads') page = canSeeProposals(me) ? <Leads /> : <Overview />
  else if (ui.tab === 'documents') page = canSeeProposals(me) ? <Suspense fallback={<p className="note">Opening Documents…</p>}><Documents /></Suspense> : <Overview />
  else if (ui.tab === 'clientList') page = canSeeProposals(me) ? <Clients /> : <Overview />
  else page = ui.teamSub === 'approvals' ? <Approvals /> : ui.teamSub === 'activity' ? <Activity /> : <People />

  return (
    <LayoutGroup>
      <div className="shell">
        <nav className="rail" aria-label="Sections">
          <div className="rail-brand"><Logo className="rb-logo" /><em>Work Tracker</em></div>
          <div className="rail-items"><NavItems kind="rail" onPick={pick} /></div>
          <div className="rail-cal"><PhoneAppButtons /><CalendarConnect compact /></div>
          <div className="rail-me">
            <Avatar name={me.full_name} />
            <div className="rail-who"><b>{me.full_name}</b><span>{me.role_title}</span></div>
            <button className="icon-btn" aria-label="Sign out" title="Sign out" onClick={(e) => signOut(e.currentTarget)}><IconOut /></button>
          </div>
        </nav>

        <div className="stage">
          <header className="top">
            <button className="bell menu-btn" aria-label={'Menu' + (nav.total ? ' (' + nav.total + ' waiting)' : '')} aria-expanded={drawer} aria-controls="phone-menu" onClick={() => { setMenu(false); setDrawer(true) }}>
              <IconMenu />
              {nav.total > 0 && <span className={'bdg' + (nav.late ? ' late' : '')}>{nav.total > 99 ? '99+' : nav.total}</span>}
            </button>
            <div className="top-l">
              <div className="top-brand"><Logo className="tb-logo" /></div>
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.h1 key={title} className={'top-title' + (isWork(ui.tab) ? ' long' : '')} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.22 }}>{title}</motion.h1>
              </AnimatePresence>
              <p className="top-date">{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
            </div>
            {ready && !me.is_owner && <div className="top-punch"><Punch /></div>}
            <div className="top-r">
              <button className="bell theme-btn" aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={theme === 'dark' ? 'Light mode' : 'Dark mode'} onClick={flipTheme}>{theme === 'dark' ? <IconSun /> : <IconMoon />}</button>
              {ready && <Reminders />}
              <button className="me-btn" aria-label="Account" aria-expanded={menu} onClick={() => setMenu(!menu)}><Avatar name={me.full_name} /></button>
              <AnimatePresence>
                {menu && (
                  <motion.div className="me-menu" initial={{ opacity: 0, scale: 0.92, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95, y: -4 }} transition={{ duration: 0.16 }}>
                    <b>{me.full_name}</b><span>{me.role_title} · {me.email}</span>
                    <PhoneAppButtons />
                    <CalendarConnect compact />
                    <button className="btn ghost" onClick={(e) => signOut(e.currentTarget)}><IconOut /> Sign out</button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </header>

          {ui.tab === 'team' && ready && (
            <div className="subnav" role="tablist" aria-label="Team pages">
              {TEAM_SUBS.map(([k, label]) => (
                <button key={k} role="tab" aria-selected={ui.teamSub === k} onClick={() => set({ teamSub: k, from: null }, true)}>
                  {ui.teamSub === k && <motion.span layoutId="sub-pill" className="sub-pill" transition={SPRING} />}
                  <span className="sub-l">{label}{k === 'approvals' && pending > 0 && <i className="sub-b">{pending}</i>}</span>
                </button>
              ))}
            </div>
          )}

          {isWork(ui.tab) && ready && !detail && (
            <div className="subnav" role="tablist" aria-label="Tasks pages">
              {WORK_SUBS.filter(([k]) => full || (k !== 'load' && k !== 'perf')).map(([k, label]) => (
                <button key={k} role="tab" aria-selected={ui.taskSub === k} onClick={() => set({ ...FILTERS_OFF, tab: 'tasks', taskSub: k, from: null }, true)}>
                  {ui.taskSub === k && <motion.span layoutId="sub-pill" className="sub-pill" transition={SPRING} />}
                  <span className="sub-l">{label}</span>
                </button>
              ))}
            </div>
          )}

          {ui.tab === 'attendance' && ready && (
            <div className="subnav" role="tablist" aria-label="Attendance pages">
              {(me.is_owner ? ATT_OWNER : look ? ATT_LOOK : ATT_TEAM).map(([k, label]) => (
                <button key={k} role="tab" aria-selected={ui.attSub === k} onClick={() => set({ attSub: k, from: null }, true)}>
                  {ui.attSub === k && <motion.span layoutId="sub-pill" className="sub-pill" transition={SPRING} />}
                  <span className="sub-l">{label}{k === 'requests' && leavePending > 0 && <i className="sub-b">{leavePending}</i>}</span>
                </button>
              ))}
            </div>
          )}

          <main id="app" ref={main} className={ui.tab === 'proposals' || ui.tab === 'documents' ? 'wide' : undefined}>
            {tasksErr && <p className="note" role="alert" style={{ marginBottom: 14, color: 'var(--bad)' }}>{tasksErr}</p>}
            {!ready ? <Skeleton /> : (
              <AnimatePresence mode="wait" initial={false}>
                <motion.div key={pageKey} initial={{ opacity: 0, x: dx }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -dx / 2 }} transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}>
                  {page}
                </motion.div>
              </AnimatePresence>
            )}
            {ui.tab !== 'proposals' && ui.tab !== 'documents' && ui.tab !== 'salary' && <p className="note" style={{ marginTop: 14 }}>{cMode === 'local' ? 'Tasks and comments are shared with your team. Content is still saved in this browser only (run supabase/07_content.sql to share it).' : 'Tasks, comments, content and attendance are shared with your team.'}</p>}
          </main>
        </div>

        <Dock onPick={pick} />
        {ready && <Chat hidden={detail} />}

        <AnimatePresence>
          {drawer && (
            <>
              <motion.div key="bg" className="drawer-bg" onClick={() => setDrawer(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
              <motion.nav key="panel" id="phone-menu" className="drawer" aria-label="Sections" role="dialog" aria-modal="true"
                initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }} transition={{ type: 'spring', stiffness: 420, damping: 40 }}>
                <div className="drawer-head">
                  <div className="rail-brand"><Logo className="rb-logo" /><em>Work Tracker</em></div>
                  <button className="icon-btn" aria-label="Close menu" autoFocus onClick={() => setDrawer(false)}><IconClose /></button>
                </div>
                <div className="rail-items"><NavItems kind="drawer" onPick={pick} /></div>
                <div className="rail-cal"><PhoneAppButtons /><CalendarConnect compact /></div>
                <div className="rail-me">
                  <Avatar name={me.full_name} />
                  <div className="rail-who"><b>{me.full_name}</b><span>{me.role_title}</span></div>
                  <button className="icon-btn" aria-label="Sign out" title="Sign out" onClick={(e) => signOut(e.currentTarget)}><IconOut /></button>
                </div>
              </motion.nav>
            </>
          )}
        </AnimatePresence>
      </div>
    </LayoutGroup>
  )
}

export default function Tracker() {
  const [me, setMe] = useState<Profile | null>(null)

  useEffect(() => {
    document.title = 'Shaff Edits Work Tracker'
    const toLogin = () => goPage('login')
    // Signed out in another tab, or the session could not be refreshed.
    const { data } = api.sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') toLogin() })
    api.currentProfile().then((p) => {
      if (p && p.status === 'approved') setMe(p)
      else api.sb.auth.signOut().finally(toLogin)
    }).catch(toLogin)
    return () => data.subscription.unsubscribe()
  }, [])

  if (!me) return null
  return (
    <MotionConfig reducedMotion="user">
      <StoreProvider me={me}><App /></StoreProvider>
    </MotionConfig>
  )
}
