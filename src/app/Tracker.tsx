// The tracker: checks sign-in, then shows the header, tabs and the current screen.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { go as goPage } from '../routes'
import * as api from '../supa'
import type { Profile } from '../types'
import '../styles/app.css'
import Content from './Content'
import { now, RM } from './lib'
import Overview from './Overview'
import Reminders from './Reminders'
import { StoreProvider, useStore, type Tab } from './store'
import Tasks from './Tasks'
import Team from './Team'
import { initVoice, stopVoice } from './voice'

function App() {
  const { me, full, ui, set, tasksErr, loadTasks, refreshMembers, setDirectory, hasPending } = useStore()
  const [ready, setReady] = useState(false)
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    let live = true
    ;(async () => {
      if (full) await refreshMembers()
      else setDirectory(await api.teamDirectory().catch(() => []))
      await loadTasks()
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

  // Entrance animation when the screen changes.
  useLayoutEffect(() => {
    const el = main.current
    if (!ready || !el || RM) return
    el.querySelectorAll<HTMLElement>('.hero,.tile,.panel,.card,.editor,.tbl,.filters').forEach((x, i) => {
      x.classList.remove('rise')
      void x.offsetWidth
      x.classList.add('rise')
      x.style.animationDelay = Math.min(i * 45, 450) + 'ms'
    })
    el.classList.add('enter')
    const t = setTimeout(() => el.classList.remove('enter'), 1500)
    return () => clearTimeout(t)
  }, [ui.anim, ready])

  async function signOut(btn: HTMLButtonElement) {
    btn.disabled = true
    stopVoice()
    try { await api.sb.auth.signOut() } catch { /* signed out anyway */ }
    goPage(me.is_owner ? 'owner' : 'login')
  }

  const tabs: Array<[Tab, string]> = [['overview', 'Overview'], ['tasks', 'Tasks'], ['content', 'Content']]
  if (ui.viewer === 'Owner') tabs.push(['team', 'Team'])
  const screen = ui.tab === 'overview' ? <Overview /> : ui.tab === 'tasks' ? <Tasks /> : ui.tab === 'content' ? <Content /> : <Team />

  return (
    <div style={{ visibility: ready ? undefined : 'hidden' }}>
      <header>
        <div className="bar">
          <div className="brand"><h1><span className="dot" />Shaff Edits <em>Work Tracker</em></h1>
            <p id="stamp">Live status as of {now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p></div>
          <div className="who" id="whobox">
            {ready && <Reminders />}
            <span>Signed in as <b>{me.full_name}</b> · {me.role_title}</span>
            <button className="btn ghost" id="so" type="button" onClick={(e) => signOut(e.currentTarget)}>Sign out</button>
          </div>
        </div>
        <nav role="tablist" id="tabs">
          {tabs.map(([k, label]) => (
            <button key={k} role="tab" aria-selected={ui.tab === k}
              onClick={() => set({ tab: k, editId: null, taskEdit: null, delArm: false, from: null }, true)}>{label}</button>
          ))}
        </nav>
      </header>
      <main id="app" ref={main}>
        {tasksErr && <p className="note" role="alert" style={{ marginBottom: 14, color: 'var(--bad)' }}>{tasksErr}</p>}
        {ready && screen}
        <p className="note" style={{ marginTop: 14 }}>Tasks and comments are shared with your team. Content is still saved in this browser only.</p>
      </main>
    </div>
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
  return <StoreProvider me={me}><App /></StoreProvider>
}
