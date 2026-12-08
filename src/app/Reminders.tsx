// Reminders: a bell in the header lists overdue, due today and coming-up tasks.
// Once a day you also get a pop-up and, if allowed, a device notification (while the tracker is open).
import { useEffect, useRef, useState } from 'react'
import type { Task } from '../types'
import { DueText } from './bits'
import { iso, isDone, SOON_DAYS, toast } from './lib'
import { useStore } from './store'

const BELL = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>

export function remGroups(tasks: Task[]) {
  const open = tasks.filter((t) => !isDone(t))
  const byDue = (a: Task, b: Task) => a.due - b.due
  return {
    late: open.filter((t) => t.due < 0).sort(byDue),
    today: open.filter((t) => t.due === 0),
    soon: open.filter((t) => t.due > 0 && t.due <= SOON_DAYS).sort(byDue),
  }
}
type Groups = ReturnType<typeof remGroups>

export function remSummary(g: Groups): string {
  const parts: string[] = []
  if (g.late.length) parts.push(g.late.length + ' overdue')
  if (g.today.length) parts.push(g.today.length + ' due today')
  if (g.soon.length) parts.push(g.soon.length + ' coming up')
  return parts.join(', ')
}

const perm = () => ('Notification' in window ? Notification.permission : 'unsupported')

export default function Reminders() {
  const { tasks, ui, me, go } = useStore()
  const [open, setOpen] = useState(false)
  const [, setPermTick] = useState(0)
  const bell = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const g = remGroups(tasks)
  const owner = ui.viewer === 'Owner'
  const n = g.late.length + g.today.length
  const sum = remSummary(g)

  function notify(gr: Groups) {
    if (perm() !== 'granted') return
    const first = gr.late[0] || gr.today[0] || gr.soon[0]
    try {
      const nt = new Notification('Shaff Edits: ' + remSummary(gr), {
        body: first ? (gr.late[0] ? 'Overdue: ' : gr.today[0] ? 'Due today: ' : 'Coming up: ') + (first.title || 'Untitled task') : '',
        tag: 'shaff-remind',
      })
      nt.onclick = () => { window.focus(); setOpen(true); nt.close() }
    } catch { /* notifications not allowed here */ }
  }

  // Once a day per person, shortly after the tasks load.
  const tasksRef = useRef(tasks)
  tasksRef.current = tasks
  useEffect(() => {
    const t = setTimeout(() => {
      const gr = remGroups(tasksRef.current)
      const s = remSummary(gr)
      if (!s) return
      const key = 'shaff-remind-' + me.id + '-' + iso(0)
      try {
        if (localStorage.getItem(key)) return
        localStorage.setItem(key, '1')
      } catch { /* storage blocked: remind anyway */ }
      toast((owner ? 'Team reminders: ' : 'Reminder: you have ') + s + '. Tap the bell to see them.')
      notify(gr)
    }, 1200)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Close on a click outside or Escape.
  useEffect(() => {
    if (!open) return
    const click = (e: MouseEvent) => {
      const el = e.target as Node
      if (!panel.current?.contains(el) && !bell.current?.contains(el)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); bell.current?.focus() } }
    document.addEventListener('click', click)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('click', click); document.removeEventListener('keydown', key) }
  }, [open])

  const group = (title: string, cls: string, list: Task[], empty: string) => (
    <div className={'rg ' + cls}>
      <h3>{title} <span className="num">{list.length}</span></h3>
      {list.length ? <>
        {list.slice(0, 12).map((t) => (
          <button key={t.id} className="ri" onClick={() => { setOpen(false); go('tasks', { open: t.id }, false) }}>
            <span className="rt">{t.title || 'Untitled task'}</span>
            <span className="sub">{t.client || 'No client'}{owner && t.owner ? ' · ' + t.owner : ''} · <DueText t={t} /></span>
          </button>
        ))}
        {list.length > 12 && <p className="sub">and {list.length - 12} more</p>}
      </> : <p className="sub">{empty}</p>}
    </div>
  )

  const p = perm()
  return (
    <>
      <button ref={bell} className={'bell' + (g.late.length ? ' bad' : '')} id="bell" type="button" aria-expanded={open} aria-haspopup="dialog"
        aria-label={'Reminders' + (sum ? ': ' + sum : '')} onClick={(e) => { e.stopPropagation(); setOpen(!open) }}>
        {BELL}<span className="bdg" hidden={!n}>{n > 99 ? '99+' : n}</span>
      </button>
      <div ref={panel} id="rem" className="rem" hidden={!open} role="dialog" aria-label="Reminders">
        {open && <>
          <div className="rh"><h2>Reminders</h2><button className="rx" aria-label="Close reminders" onClick={() => { setOpen(false); bell.current?.focus() }}>×</button></div>
          {owner && <p className="sub" style={{ margin: '-4px 0 6px' }}>Everyone's open tasks.</p>}
          {group('Overdue', 'late', g.late, 'Nothing overdue. Nice.')}
          {group('Due today', 'today', g.today, 'Nothing due today.')}
          {group('Coming up (next ' + SOON_DAYS + ' days)', 'soon', g.soon, 'Nothing in the next ' + SOON_DAYS + ' days.')}
          <div className="rf">
            {p === 'granted' && <p className="sub ron">Alerts are on for this device.</p>}
            {p === 'default' && <button className="btn" onClick={async () => {
              const r = await Notification.requestPermission()
              if (r === 'granted') { toast('Alerts are on. You will get a daily reminder here.'); notify(remGroups(tasks)) }
              setPermTick((x) => x + 1)
            }}>Turn on alerts on this device</button>}
            {p === 'denied' && <p className="sub">Alerts are blocked. Allow notifications for this site in your browser settings.</p>}
          </div>
        </>}
      </div>
    </>
  )
}
