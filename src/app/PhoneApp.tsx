// "Install app" and "Turn on notifications": side rail, account menu and a one-time Overview banner.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import * as api from '../supa'
import { installMode, onPwaChange, promptInstall, pushState, subscribePush, unsubscribePush, type PushState } from '../pwa'
import { toast } from './lib'

const PHONE = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="6" y="2" width="12" height="20" rx="3" /><path d="M11 18h2" />
  </svg>
)
const BELL = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
  </svg>
)
const SHARE = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#1a73e8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
  </svg>
)

function usePhoneApp() {
  const [mode, setMode] = useState(installMode)
  const [push, setPush] = useState<PushState | null>(null)
  useEffect(() => {
    const off = onPwaChange(() => setMode(installMode()))
    pushState().then(setPush)
    return off
  }, [])
  return { mode, push, setPush }
}

async function turnOn(setPush: (s: PushState) => void) {
  try {
    const sub = await subscribePush()
    await api.savePush(sub)
    setPush('on')
    toast('Notifications are on. You will hear about new tasks, finished and approved work, due and overdue tasks, meetings and leave.')
  } catch (e) {
    const msg = (e as { message?: string }).message ?? String(e)
    toast(/save_push|function|schema/i.test(msg) ? 'Notifications are not set up on the server yet. Ask the Web Developer.' : msg)
    pushState().then(setPush)
  }
}

async function turnOff(setPush: (s: PushState) => void) {
  const endpoint = await unsubscribePush()
  if (endpoint) await api.dropPush(endpoint).catch(() => {})
  setPush('off')
  toast('Notifications are off on this device.')
}

/** iPhone: Safari has no install button, so show the steps. */
function IosSteps({ onClose }: { onClose: () => void }) {
  return createPortal(
    <>
      <motion.div className="sheet-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div className="ios-steps" role="dialog" aria-label="Install on iPhone"
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 30, stiffness: 320 }}>
        <div className="grab" />
        <h3>Add Shaff Tracker to your Home Screen</h3>
        <ol>
          <li>Tap the <b>Share</b> button {SHARE} at the bottom of Safari.</li>
          <li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
          <li>Open <b>Shaff Tracker</b> from your Home Screen and tap <b>Turn on notifications</b>.</li>
        </ol>
        <p className="sub">Using Chrome on iPhone? Open this page in Safari first.</p>
        <button className="btn" onClick={onClose}>Got it</button>
      </motion.div>
    </>,
    document.body,
  )
}

/** Buttons for the side rail and the account menu. */
export function PhoneAppButtons() {
  const { mode, push, setPush } = usePhoneApp()
  const [ios, setIos] = useState(false)
  const [busy, setBusy] = useState(false)
  const run = (f: () => Promise<unknown>) => async () => { setBusy(true); try { await f() } finally { setBusy(false) } }
  return (
    <div className="app-btns">
      {mode && (
        <button className="app-btn" onClick={mode === 'ios' ? () => setIos(true) : run(async () => { if (await promptInstall()) toast('Installed. Open Shaff Tracker from your home screen or desktop.') })}>
          {PHONE} Install app
        </button>
      )}
      {push === 'off' && <button className="app-btn" disabled={busy} onClick={run(() => turnOn(setPush))}>{BELL} Turn on notifications</button>}
      {push === 'on' && (
        <button className="app-btn on" disabled={busy} title="Tap to turn off on this device" onClick={run(() => turnOff(setPush))}>
          {BELL} Notifications on
        </button>
      )}
      {push === 'denied' && <p className="app-note">Notifications are blocked. Allow them for this site in your browser or phone settings.</p>}
      <AnimatePresence>{ios && <IosSteps onClose={() => setIos(false)} />}</AnimatePresence>
    </div>
  )
}

/** Overview: one-time banner until the app is installed and notifications are on. */
export function PhoneAppNudge() {
  const { mode, push, setPush } = usePhoneApp()
  const [hide, setHide] = useState(() => localStorage.getItem('app-nudge') === '1')
  const [ios, setIos] = useState(false)
  const close = () => { localStorage.setItem('app-nudge', '1'); setHide(true) }
  if (hide || push === null) return null
  const phone = window.matchMedia('(max-width: 899px)').matches
  const wantInstall = phone && (mode === 'prompt' || mode === 'ios' || push === 'ios-install-first')
  if (!wantInstall && push !== 'off') return null
  return (
    <section className="gcal-nudge app-nudge">
      {wantInstall ? (
        <>
          <div><b>Get the Shaff Tracker app</b><span className="sub">Add it to your home screen: it opens full screen and can send you notifications.</span></div>
          <button className="app-btn" onClick={mode === 'prompt' ? () => promptInstall() : () => setIos(true)}>{PHONE} Install app</button>
        </>
      ) : (
        <>
          <div><b>Turn on notifications</b><span className="sub">Hear about new tasks, meetings, leave decisions and due times, even when the app is closed.</span></div>
          <button className="app-btn" onClick={() => turnOn(setPush)}>{BELL} Turn on notifications</button>
        </>
      )}
      <button className="gcal-x" aria-label="Hide" onClick={close}>×</button>
      <AnimatePresence>{ios && <IosSteps onClose={() => setIos(false)} />}</AnimatePresence>
    </section>
  )
}
