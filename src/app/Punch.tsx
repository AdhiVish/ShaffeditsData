// Punch in / Punch out button in the title bar, with a status picker while punched in.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { WORK_STATUSES, type WorkStatus } from '../supa'
import { STATUS_COLOR } from './attendanceData'
import { burstAt, toast } from './lib'
import { useStore } from './store'

const pad = (n: number) => String(n).padStart(2, '0')
export function useTimer(since: string | null) {
  const [, tick] = useState(0)
  useEffect(() => { if (!since) return; const iv = setInterval(() => tick((t) => t + 1), 1000); return () => clearInterval(iv) }, [since])
  if (!since) return ''
  const s = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 1000))
  return Math.floor(s / 3600) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60)
}

export const MSG: Record<WorkStatus, string> = {
  Working: 'Back to work. Let’s go!',
  'In a meeting': 'In a meeting. Good luck!',
  Break: 'Enjoy your break.',
  Lunch: 'Enjoy your lunch!',
  'Personal time': 'Take the time you need.',
}

export default function Punch() {
  const { punch, loadPunch, punchAction } = useStore()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const btn = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const timer = useTimer(punch.open?.punch_in ?? null)
  const phone = window.matchMedia('(max-width: 899px)').matches

  useEffect(() => { loadPunch() }, [loadPunch])
  // At 6:30 pm the server punches people out; refresh so the button shows it.
  const openAt = punch.open?.punch_in
  useEffect(() => {
    if (!openAt) return
    const iv = setInterval(() => {
      const n = new Date(), cut = new Date(); cut.setHours(18, 30, 0, 0)
      if (n >= cut && new Date(openAt) < cut) loadPunch().then(() => toast('It’s 6:30 pm, so you were punched out automatically.'))
    }, 60000)
    return () => clearInterval(iv)
  }, [openAt, loadPunch])
  useEffect(() => {
    if (!open) return
    const click = (e: MouseEvent) => { const t = e.target as Node; if (!panel.current?.contains(t) && !btn.current?.contains(t)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('click', click); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('click', click); document.removeEventListener('keydown', key) }
  }, [open])

  if (!punch.ok) return null
  const cur = punch.status?.status ?? (punch.open ? 'Working' : null)

  async function act(what: 'in' | 'out' | WorkStatus, el?: HTMLElement) {
    if (busy) return
    setBusy(true)
    try {
      await punchAction(what)
      if (what === 'in') { toast('Punched in. Have a great day!'); if (el) burstAt(el) }
      else if (what === 'out') { toast('Punched out. See you tomorrow!'); setOpen(false) }
      else { toast(MSG[what]); setOpen(false) }
    } catch {
      toast('Could not update your attendance. Check your connection and try again.')
    } finally { setBusy(false) }
  }

  if (!punch.open) return (
    <motion.button layout ref={btn} className="punch in" disabled={busy} onClick={(e) => act('in', e.currentTarget)}>
      <span className="punch-ic" aria-hidden="true">●</span>Punch in
    </motion.button>
  )

  const wrap = (x: React.ReactNode) => (phone ? createPortal(x, document.body) : x)
  return (
    <>
      <motion.button layout ref={btn} className="punch on" aria-expanded={open} aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); setOpen(!open) }}
        style={{ ['--st' as string]: STATUS_COLOR[cur as WorkStatus] }}>
        <span className="punch-dot" aria-hidden="true" />
        <span className="punch-st">{cur}</span>
        <span className="punch-t num">{timer}</span>
      </motion.button>
      {wrap(
        <AnimatePresence>
          {open && phone && <motion.div key="bg" className="sheet-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />}
          {open && (
            <motion.div key="p" ref={panel} className={'punch-panel' + (phone ? ' sheet' : '')} role="dialog" aria-label="Your status"
              initial={phone ? { y: '100%' } : { opacity: 0, scale: 0.96, y: -8 }} animate={phone ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
              exit={phone ? { y: '100%' } : { opacity: 0, scale: 0.97, y: -6 }} transition={phone ? { type: 'spring', stiffness: 420, damping: 40 } : { duration: 0.16 }}
              drag={phone ? 'y' : false} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, i) => { if (i.offset.y > 90 || i.velocity.y > 500) setOpen(false) }}>
              {phone && <span className="sheet-grab" aria-hidden="true" />}
              <div className="pp-head"><b>Punched in at {new Date(punch.open.punch_in).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</b><span className="num">{timer}</span></div>
              <p className="sub">What are you doing now? <span className="pp-note">Forget to punch out? It happens automatically at 6:30 pm.</span></p>
              <div className="pp-list">
                {WORK_STATUSES.map((s) => (
                  <button key={s} className={'pp-st' + (s === cur ? ' on' : '')} disabled={busy} onClick={() => act(s)} style={{ ['--st' as string]: STATUS_COLOR[s] }}>
                    <span className="punch-dot" aria-hidden="true" />{s}
                    {s === cur && <motion.span layoutId="pp-check" className="pp-check">✓</motion.span>}
                  </button>
                ))}
              </div>
              <button className="btn ghost danger pp-out" disabled={busy} onClick={() => act('out')}>Punch out</button>
            </motion.div>
          )}
        </AnimatePresence>,
      )}
    </>
  )
}
