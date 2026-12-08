// A person's attendance calendar for one month, with the day's detail when you tap a day.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import * as api from '../supa'
import { WORK_STATUSES } from '../supa'
import { clock, hm, hShort, isOff, monthGrid, STATUS_COLOR, summarize, ymd, type DaySummary } from './attendanceData'
import { useStore } from './store'

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const FULL_DAY = 8 * 3600e3

export function useMonth() {
  const t = new Date()
  const [ym, setYm] = useState({ y: t.getFullYear(), m: t.getMonth() })
  const shift = (n: number) => setYm(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() } })
  const label = new Date(ym.y, ym.m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  const from = ymd(new Date(ym.y, ym.m, 1))
  const to = ymd(new Date(ym.y, ym.m + 1, 0))
  const isNow = ym.y === t.getFullYear() && ym.m === t.getMonth()
  return { ...ym, shift, label, from, to, isNow, reset: () => setYm({ y: t.getFullYear(), m: t.getMonth() }) }
}

export function MonthNav({ mo, dir }: { mo: ReturnType<typeof useMonth>; dir?: (n: number) => void }) {
  return (
    <div className="mnav">
      <button className="icon-btn light" aria-label="Previous month" onClick={() => { dir?.(-1); mo.shift(-1) }}>‹</button>
      <b>{mo.label}</b>
      <button className="icon-btn light" aria-label="Next month" onClick={() => { dir?.(1); mo.shift(1) }} disabled={mo.isNow}>›</button>
      {!mo.isNow && <button className="go" onClick={mo.reset}>This month</button>}
    </div>
  )
}

/** Coloured bar of the day split by status. */
export function DayBar({ d }: { d: DaySummary }) {
  const total = d.segments.reduce((s, x) => s + (x.end.getTime() - x.start.getTime()), 0) || 1
  return (
    <div className="daybar" aria-hidden="true">
      {d.segments.map((s, i) => <motion.i key={i} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: i * 0.04, duration: 0.4 }}
        style={{ flex: (s.end.getTime() - s.start.getTime()) / total, background: STATUS_COLOR[s.status] }} />)}
    </div>
  )
}

export function DayDetail({ d }: { d: DaySummary }) {
  return (
    <div className="dd">
      <div className="dd-top">
        <span><span className="sub">In</span> <b>{clock(d.firstIn)}</b></span>
        <span><span className="sub">Out</span> <b>{d.open ? 'still working' : d.lastOut ? clock(d.lastOut) + (d.missedOut ? ' (auto)' : '') : '–'}</b></span>
        <span><span className="sub">Worked</span> <b>{hm(d.worked)}</b></span>
        <span><span className="sub">Away</span> <b>{hm(d.away)}</b></span>
      </div>
      <DayBar d={d} />
      <div className="dd-legend">
        {WORK_STATUSES.filter((s) => d.byStatus[s]).map((s) => <span key={s}><i style={{ background: STATUS_COLOR[s] }} />{s} <b className="num">{hm(d.byStatus[s]!)}</b></span>)}
      </div>
      <ul className="dd-segs">
        {d.segments.map((s, i) => <li key={i}><i style={{ background: STATUS_COLOR[s.status] }} /><span className="num">{clock(s.start)} – {clock(s.end)}</span> {s.status}</li>)}
      </ul>
      {d.missedOut && <p className="sub dd-warn">Forgot to punch out, so it was done automatically at 6:30 pm.</p>}
    </div>
  )
}

/** Monthly calendar for one person. */
export default function Calendar({ userId, name }: { userId: string; name?: string }) {
  const { attTick } = useStore()
  const mo = useMonth()
  const [dir, setDir] = useState(0)
  const [data, setData] = useState<{ rows: api.AttendanceRow[]; statuses: api.StatusRow[] } | null>(null)
  const [err, setErr] = useState('')
  const [pick, setPick] = useState<string | null>(ymd(new Date()))

  useEffect(() => {
    let live = true
    setData(null)
    api.listAttendance(mo.from, mo.to, userId).then((r) => { if (live) { setData(r); setErr('') } })
      .catch((e) => { if (live) setErr(/attendance|schema cache|does not exist/i.test(String(e?.message)) ? 'setup' : 'load') })
    return () => { live = false }
  }, [mo.from, mo.to, userId, attTick])

  const days = useMemo(() => new Map(summarize(data?.rows || [], data?.statuses || []).map((d) => [d.day, d])), [data])
  const today = ymd(new Date())
  const worked = [...days.values()].reduce((s, d) => s + d.worked, 0)
  const present = days.size
  const missed = [...days.values()].filter((d) => d.missedOut).length
  const picked = pick ? days.get(pick) : undefined

  if (err === 'setup') return <section className="panel"><h2>Attendance is not switched on yet</h2><p className="sub">Run <b>supabase/06_attendance.sql</b> in the Supabase SQL Editor.</p></section>

  return (
    <section className="panel cal">
      <div className="cal-head">
        <h2>{name ? name + ' · ' : ''}Attendance</h2>
        <MonthNav mo={mo} dir={setDir} />
      </div>
      <div className="cal-stats">
        <span><b className="num">{present}</b> days present</span>
        <span><b className="num">{hm(worked)}</b> worked</span>
        <span><b className="num">{present ? hm(worked / present) : '–'}</b> a day on average</span>
        {missed > 0 && <span className="bad"><b className="num">{missed}</b> auto punch-out{missed === 1 ? '' : 's'}</span>}
      </div>
      <div className="cal-week">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={mo.from} className="cal-grid" initial={{ opacity: 0, x: dir * 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -dir * 30 }} transition={{ duration: 0.2 }}>
          {monthGrid(mo.y, mo.m).map((d, i) => {
            if (!d) return <span key={i} className="cd pad" />
            const k = ymd(d)
            const s = days.get(k)
            const future = k > today
            const absent = !s && !future && !isOff(d) && k !== today
            const lvl = s ? Math.min(1, s.worked / FULL_DAY) : 0
            return (
              <button key={k} className={'cd' + (s ? ' has' : '') + (k === today ? ' today' : '') + (isOff(d) ? ' off' : '') + (absent ? ' abs' : '') + (future ? ' fut' : '') + (s?.missedOut ? ' miss' : '') + (s?.open ? ' live' : '') + (pick === k ? ' sel' : '')}
                style={s ? { ['--lvl' as string]: String(0.25 + lvl * 0.75) } : undefined} onClick={() => setPick(k)} disabled={future}
                aria-label={d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }) + (s ? ', worked ' + hm(s.worked) : absent ? ', absent' : '')}>
                <span className="cd-n">{d.getDate()}</span>
                {s && <span className="cd-h num">{hShort(s.worked)}</span>}
                {absent && <span className="cd-x">Absent</span>}
              </button>
            )
          })}
        </motion.div>
      </AnimatePresence>
      <div className="cal-key"><span><i className="k-has" />Worked (darker = longer)</span><span><i className="k-miss" />Auto punched out (forgot)</span><span><i className="k-abs" />Absent</span><span><i className="k-off" />Sunday</span></div>
      <AnimatePresence mode="wait">
        {pick && (
          <motion.div key={pick} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            <h3 className="dd-title">{new Date(pick + 'T00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            {!data ? <p className="empty">Loading…</p> : picked ? <DayDetail d={picked} /> : <p className="empty">{pick === today ? 'Not punched in yet today.' : 'No attendance this day.'}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}
