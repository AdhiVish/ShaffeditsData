// Team > Activity (Founder and Developer): when each member signed in and out.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import * as api from '../supa'
import type { SessionRow } from '../supa'
import { useStore } from './store'

const ONLINE_MS = 5 * 60 * 1000
const RANGES = [['today', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days']] as const
type Range = (typeof RANGES)[number][0]

const time = (d: Date) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
const dayLabel = (d: Date) => {
  const t = new Date(); t.setHours(0, 0, 0, 0)
  const x = new Date(d); x.setHours(0, 0, 0, 0)
  const diff = Math.round((t.getTime() - x.getTime()) / 864e5)
  return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}
function dur(ms: number) {
  const m = Math.max(0, Math.round(ms / 60000))
  if (m < 1) return 'under a minute'
  if (m < 60) return m + ' min'
  return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'
}

interface Visit { id: number; uid: string; start: Date; end: Date; ended: boolean; online: boolean; device: string }

function toVisit(r: SessionRow, nowMs: number): Visit {
  const seen = new Date(r.last_seen_at)
  const online = !r.ended_at && nowMs - seen.getTime() < ONLINE_MS
  return { id: r.id, uid: r.user_id, start: new Date(r.started_at), end: r.ended_at ? new Date(r.ended_at) : online ? new Date(nowMs) : seen, ended: !!r.ended_at, online, device: r.device }
}

export default function Activity() {
  const { members } = useStore()
  const [range, setRange] = useState<Range>('today')
  const [who, setWho] = useState('')
  const [rows, setRows] = useState<SessionRow[] | null>(null)
  const [err, setErr] = useState('')
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const since = new Date(); since.setHours(0, 0, 0, 0)
    if (range !== 'today') since.setDate(since.getDate() - (+range - 1))
    let live = true
    api.listSessions(since.toISOString()).then((r) => { if (live) { setRows(r); setErr('') } })
      .catch((e) => { if (live) setErr(/member_sessions|schema cache|does not exist/i.test(String(e?.message)) ? 'setup' : 'load') })
    return () => { live = false }
  }, [range, tick])

  // Refresh every minute so "online now" stays true to life.
  useEffect(() => { const iv = setInterval(() => setTick((t) => t + 1), 60000); return () => clearInterval(iv) }, [])

  const nowMs = Date.now()
  const people = members.filter((m) => m.status === 'approved')
  const name = (id: string) => members.find((m) => m.id === id)
  const visits = useMemo(() => (rows || []).map((r) => toVisit(r, nowMs)), [rows, nowMs])
  const shown = visits.filter((v) => !who || v.uid === who)

  if (err === 'setup') return (
    <section className="panel"><h2>Activity log is not switched on yet</h2>
      <p className="sub">Run <b>supabase/05_activity.sql</b> in the Supabase SQL Editor. Sign-in and sign-out times are recorded from then on.</p></section>
  )

  // Today, per person: first sign-in, last sign-out, time spent, online now.
  const today = new Date(); today.setHours(0, 0, 0, 0)
  const summary = people.map((m) => {
    const v = visits.filter((x) => x.uid === m.id && x.start >= today)
    const first = v.length ? v.reduce((a, b) => (a.start < b.start ? a : b)) : null
    const last = v.length ? v.reduce((a, b) => (a.end > b.end ? a : b)) : null
    return { m, v, first, last, online: v.some((x) => x.online), total: v.reduce((s, x) => s + (x.end.getTime() - x.start.getTime()), 0) }
  }).sort((a, b) => Number(b.online) - Number(a.online) || (b.last?.end.getTime() ?? 0) - (a.last?.end.getTime() ?? 0))

  // Log grouped by day.
  const days: Array<[string, Visit[]]> = []
  for (const v of shown) {
    const k = dayLabel(v.start)
    const g = days.find((d) => d[0] === k)
    if (g) g[1].push(v); else days.push([k, [v]])
  }

  return (
    <>
      <section className="panel act-today">
        <h2>Today <span className="sub">{summary.filter((s) => s.online).length} online now</span></h2>
        {!rows && !err ? <p className="empty">Loading…</p> : err ? <p className="empty">Could not load activity. Check your connection.</p> : (
          <div className="act-grid">
            {summary.map(({ m, v, first, last, online, total }) => (
              <motion.button layout key={m.id} className={'act-card' + (online ? ' online' : '') + (v.length ? '' : ' idle')} onClick={() => setWho(who === m.id ? '' : m.id)} aria-pressed={who === m.id}>
                <span className="act-av">{m.full_name.charAt(0).toUpperCase()}<i className="act-dot" /></span>
                <span className="act-main">
                  <b>{m.full_name}</b><span className="sub">{m.role_title}</span>
                  <span className="act-line">
                    {!v.length ? 'Not signed in today' : <>
                      In <b>{time(first!.start)}</b>
                      {online ? <> · <span className="act-on">online now</span></> : <> · Out <b>{time(last!.end)}</b>{!last!.ended && <span className="sub"> (closed app)</span>}</>}
                    </>}
                  </span>
                </span>
                {v.length > 0 && <span className="act-total num">{dur(total)}</span>}
              </motion.button>
            ))}
            {!summary.length && <p className="empty">No approved members yet.</p>}
          </div>
        )}
      </section>

      <section className="panel act-log">
        <div className="act-head">
          <h2>Sign-in log</h2>
          <div className="act-filters">
            <select aria-label="Member" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Everyone</option>
              {people.map((m) => <option key={m.id} value={m.id}>{m.full_name}</option>)}
            </select>
            <select aria-label="Period" value={range} onChange={(e) => setRange(e.target.value as Range)}>
              {RANGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </div>
        </div>
        {rows && !shown.length && <p className="empty">No sign-ins in this period.</p>}
        <AnimatePresence initial={false}>
          {days.map(([day, list]) => (
            <motion.div key={day + who + range} className="act-day" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <h3>{day}</h3>
              {list.map((v) => {
                const p = name(v.uid)
                return (
                  <div className="act-row" key={v.id}>
                    <span className="act-who"><b>{p?.full_name || 'Former member'}</b><span className="sub">{p?.role_title || ''}{v.device ? ' · ' + v.device : ''}</span></span>
                    <span className="act-t"><span className="sub">In</span> <b className="num">{time(v.start)}</b></span>
                    <span className="act-t">{v.online ? <span className="act-on">Online now</span> : <><span className="sub">{v.ended ? 'Out' : 'Last seen'}</span> <b className="num">{time(v.end)}</b></>}</span>
                    <span className="act-d num">{dur(v.end.getTime() - v.start.getTime())}</span>
                  </div>
                )
              })}
            </motion.div>
          ))}
        </AnimatePresence>
        <p className="sub" style={{ marginTop: 10 }}>"Last seen" means they closed the app without signing out. Times are recorded by the server.</p>
      </section>
    </>
  )
}
