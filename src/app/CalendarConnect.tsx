// "Connect Google Calendar": each teammate allows calendar access once; tasks, meetings
// and approved leave then appear in their own Google Calendar.
import { useEffect, useRef, useState } from 'react'
import { ARRIVED_GCAL } from '../arrived'
import { forgetDriveKey } from '../drive'
import * as api from '../supa'
import { toast } from './lib'
import { useStore } from './store'

const GCAL_ICON = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <rect x="3" y="4" width="18" height="17" rx="3" fill="#fff" stroke="#4285F4" strokeWidth="1.6" />
    <path d="M3 9h18" stroke="#4285F4" strokeWidth="1.6" />
    <path d="M8 2.5v3M16 2.5v3" stroke="#4285F4" strokeWidth="1.6" strokeLinecap="round" />
    <text x="12" y="18.2" textAnchor="middle" fontSize="8" fontWeight="700" fill="#1a73e8" fontFamily="Arial">31</text>
  </svg>
)

/** Finish the connection when Google sends the person back to /gcal. Call once from the tracker. */
export function useFinishCalendarConnect() {
  const { loadCal } = useStore()
  const done = useRef(false)
  useEffect(() => {
    loadCal()
    if (done.current || !ARRIVED_GCAL) return
    done.current = true
    history.replaceState(null, '', window.location.pathname) // drop ?code= from the address
    const code = ARRIVED_GCAL.get('code')
    const err = ARRIVED_GCAL.get('error')
    if (err) { toast(err === 'access_denied' ? 'Google Calendar was not connected (you pressed Cancel).' : 'Google Calendar was not connected: ' + err); return }
    if (!code) return
    api.gcalConnect(code)
      .then((email) => { toast('Google connected' + (email ? ' (' + email + ')' : '') + '. Tasks and meetings go to your Calendar, and Drive works in the tracker.'); loadCal() })
      .catch((e) => toast('Could not connect Google Calendar: ' + (e as Error).message))
  }, [loadCal])
}

/** Connect / connected pill (side rail, account menu, Overview banner). */
export function CalendarConnect({ compact }: { compact?: boolean }) {
  const { cal, loadCal } = useStore()
  const [busy, setBusy] = useState(false)
  const [arm, setArm] = useState(false)
  if (!cal.ready) return null

  async function connect() {
    setBusy(true)
    try { window.location.href = await api.gcalAuthUrl() } catch (e) { toast('Could not start: ' + (e as Error).message); setBusy(false) }
  }
  async function disconnect() {
    if (!arm) { setArm(true); setTimeout(() => setArm(false), 4000); return }
    setBusy(true)
    try { await api.gcalDisconnect(); forgetDriveKey(); toast('Google disconnected (Calendar and Drive).'); await loadCal() } catch (e) { toast('Could not disconnect: ' + (e as Error).message) } finally { setBusy(false); setArm(false) }
  }

  if (!cal.connected) return (
    <button className={'gcal-btn' + (compact ? ' compact' : '')} disabled={busy} onClick={connect} title="Google Calendar and Google Drive">
      {GCAL_ICON}<span>{busy ? 'Opening Google…' : 'Connect Google'}</span>
    </button>
  )
  return (
    <div className={'gcal-on' + (compact ? ' compact' : '')}>
      {GCAL_ICON}
      <span className="gcal-t"><b>Google connected</b><span className="sub">{cal.email}</span></span>
      <button className="go" disabled={busy} onClick={disconnect}>{arm ? 'Tap again' : 'Disconnect'}</button>
    </div>
  )
}

/** Overview: a one-time nudge for people who have not connected yet. */
export function CalendarNudge() {
  const { cal } = useStore()
  const [hide, setHide] = useState(() => sessionStorage.getItem('gcal-nudge') === '1')
  if (!cal.ready || cal.connected || hide) return null
  return (
    <section className="gcal-nudge">
      <div><b>Connect Google: Calendar and Drive</b><span className="sub">Connect once with your @shaffedits.com account. Tasks and meetings go to your Calendar, and you can attach Drive files here.</span></div>
      <CalendarConnect />
      <button className="gcal-x" aria-label="Hide" onClick={() => { sessionStorage.setItem('gcal-nudge', '1'); setHide(true) }}>×</button>
    </section>
  )
}
