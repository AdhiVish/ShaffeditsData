// A person's attendance calendar for one month, with the day's detail when you tap a day.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import * as api from '../supa'
import { WORK_STATUSES } from '../supa'
import { clock, hm, hShort, isOff, monthGrid, STATUS_COLOR, summarize, ymd, type DaySummary } from './attendanceData'
import { fmtRange, LEAVE_COLOR, StatusChip } from './Leave'
import { useStore } from './store'

/** Day (yyyy-mm-dd) -> approved or pending leave covering it. */
export function leaveByDay(rows: api.LeaveRow[]): Map<string, api.LeaveRow> {
  const m = new Map<string, api.LeaveRow>()
  for (const r of rows) {
    if (r.status !== 'Approved' && r.status !== 'Pending') continue
    for (let d = new Date(r.start_date + 'T00:00'); ymd(d) <= r.end_date; d.setDate(d.getDate() + 1)) {
      const k = ymd(d)
      if (!m.has(k) || r.status === 'Approved') m.set(k, r)
    }
  }
  return m
}

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
/** 9:21 (no am/pm) for small cells. */
const d2 = (d: Date) => { const h = d.getHours() % 12 || 12; return h + ':' + String(d.getMinutes()).padStart(2, '0') + (d.getHours() < 12 ? 'a' : 'p') }

/** Twelve small months; tap one to open it. */
function YearView({ y, days, today, joined, leaves, onMonth }: { y: number; days: Map<string, DaySummary>; today: string; joined: string; leaves: Map<string, api.LeaveRow>; onMonth: (m: number) => void }) {
  return (
    <div className="yv">
      {Array.from({ length: 12 }, (_, m) => {
        let n = 0, ms = 0
        const cells = monthGrid(y, m)
        cells.forEach((d) => { const s = d && days.get(ymd(d)); if (s) { n++; ms += s.worked } })
        return (
          <motion.button key={m} className="yv-m" onClick={() => onMonth(m)} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: m * 0.02 }}>
            <div className="yv-h"><b>{new Date(y, m, 1).toLocaleDateString('en-IN', { month: 'long' })}</b>{n > 0 && <span className="sub num">{n}d · {hShort(ms)}</span>}</div>
            <div className="yv-w">{WEEK.map((w) => <i key={w}>{w[0]}</i>)}</div>
            <div className="yv-g">
              {cells.map((d, i) => {
                if (!d) return <span key={i} />
                const k = ymd(d), s = days.get(k)
                const lv = !s && !isOff(d) ? leaves.get(k) : undefined
                const absent = !s && !lv && k < today && k >= joined && !isOff(d)
                return <span key={k} className={(s ? (s.missedOut ? 'miss' : 'has') : lv ? (lv.status === 'Approved' ? 'lvd' : 'lvp') : absent ? 'abs' : '') + (isOff(d) ? ' off' : '') + (k === today ? ' today' : '')}
                  style={s ? { ['--lvl' as string]: String(0.25 + Math.min(1, s.worked / FULL_DAY) * 0.75) } : lv ? { ['--lc' as string]: LEAVE_COLOR[lv.leave_type] } : undefined}>{d.getDate()}</span>
              })}
            </div>
          </motion.button>
        )
      })}
    </div>
  )
}
const FULL_DAY = 8 * 3600e3

/** Calendars run from January 2026 (when the tracker started) to 3 years past this year. */
export const MIN_YEAR = 2026
export const maxYear = () => new Date().getFullYear() + 3
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString('en-IN', { month: 'long' }))

export function useMonth() {
  const t = new Date()
  const [ym, setYmRaw] = useState({ y: t.getFullYear(), m: t.getMonth() })
  const clamp = (y: number, m: number) => {
    const d = new Date(y, m, 1)
    if (d.getFullYear() < MIN_YEAR) return { y: MIN_YEAR, m: 0 }
    if (d.getFullYear() > maxYear()) return { y: maxYear(), m: 11 }
    return { y: d.getFullYear(), m: d.getMonth() }
  }
  const setYm = (y: number, m: number) => setYmRaw(clamp(y, m))
  const shift = (n: number) => setYmRaw(({ y, m }) => clamp(y, m + n))
  const label = new Date(ym.y, ym.m, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
  const from = ymd(new Date(ym.y, ym.m, 1))
  const to = ymd(new Date(ym.y, ym.m + 1, 0))
  const isNow = ym.y === t.getFullYear() && ym.m === t.getMonth()
  const atStart = ym.y === MIN_YEAR && ym.m === 0
  const atEnd = ym.y === maxYear() && ym.m === 11
  return { ...ym, shift, setYm, label, from, to, isNow, atStart, atEnd, reset: () => setYmRaw({ y: t.getFullYear(), m: t.getMonth() }) }
}

const YEARS = () => Array.from({ length: maxYear() - MIN_YEAR + 1 }, (_, i) => MIN_YEAR + i)

export function MonthNav({ mo, dir, yearOnly }: { mo: ReturnType<typeof useMonth>; dir?: (n: number) => void; yearOnly?: boolean }) {
  const step = yearOnly ? 12 : 1
  return (
    <div className="mnav">
      <button className="icon-btn light" aria-label={yearOnly ? 'Previous year' : 'Previous month'} disabled={yearOnly ? mo.y <= MIN_YEAR : mo.atStart} onClick={() => { dir?.(-1); mo.shift(-step) }}>‹</button>
      {!yearOnly && (
        <select className="mnav-sel" aria-label="Month" value={mo.m} onChange={(e) => { const m = +e.target.value; dir?.(m > mo.m ? 1 : -1); mo.setYm(mo.y, m) }}>
          {MONTHS.map((n, i) => <option key={n} value={i}>{n}</option>)}
        </select>
      )}
      <select className="mnav-sel" aria-label="Year" value={mo.y} onChange={(e) => { const y = +e.target.value; dir?.(y > mo.y ? 1 : -1); mo.setYm(y, mo.m) }}>
        {YEARS().map((y) => <option key={y} value={y}>{y}</option>)}
      </select>
      <button className="icon-btn light" aria-label={yearOnly ? 'Next year' : 'Next month'} disabled={yearOnly ? mo.y >= maxYear() : mo.atEnd} onClick={() => { dir?.(1); mo.shift(step) }}>›</button>
      {!mo.isNow && <button className="go" onClick={() => { dir?.(0); mo.reset() }}>Today</button>}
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

function LeaveNote({ r }: { r: api.LeaveRow }) {
  return (
    <div className="lv-day" style={{ ['--lc' as string]: LEAVE_COLOR[r.leave_type] }}>
      <div className="lv-top"><b>{r.leave_type} leave</b><StatusChip s={r.status} /></div>
      <div className="sub">{fmtRange(r.start_date, r.end_date)}</div>
      <p className="lv-reason">{r.reason}</p>
    </div>
  )
}

/** Monthly calendar for one person. */
export default function Calendar({ userId, name }: { userId: string; name?: string }) {
  const { attTick } = useStore()
  // Leave is counted only from the first day this person ever punched in (none before that).
  const [joined, setJoined] = useState('9999-12-31')
  useEffect(() => { api.firstPunchDays([userId]).then((r) => setJoined(r[userId] || '9999-12-31')).catch(() => {}) }, [userId, attTick])
  const mo = useMonth()
  const [dir, setDir] = useState(0)
  const [data, setData] = useState<{ rows: api.AttendanceRow[]; statuses: api.StatusRow[] } | null>(null)
  const [err, setErr] = useState('')
  const [pick, setPick] = useState<string | null>(ymd(new Date()))
  const [view, setView] = useState<'month' | 'year'>('month')
  const from = view === 'year' ? mo.y + '-01-01' : mo.from
  const to = view === 'year' ? mo.y + '-12-31' : mo.to

  useEffect(() => {
    let live = true
    setData(null)
    api.listAttendance(from, to, userId).then((r) => { if (live) { setData(r); setErr('') } })
      .catch((e) => { if (live) setErr(/attendance|schema cache|does not exist/i.test(String(e?.message)) ? 'setup' : 'load') })
    return () => { live = false }
  }, [from, to, userId, attTick])

  const days = useMemo(() => new Map(summarize(data?.rows || [], data?.statuses || []).map((d) => [d.day, d])), [data])
  const { leaveTick } = useStore()
  const [leaveRows, setLeaveRows] = useState<api.LeaveRow[]>([])
  useEffect(() => { api.listLeave({ from, to, userId }).then(setLeaveRows).catch(() => setLeaveRows([])) }, [from, to, userId, leaveTick])
  const leaves = useMemo(() => leaveByDay(leaveRows), [leaveRows])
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
        <div className="cal-ctl">
          <div className="seg2" role="group" aria-label="View">
            {(['month', 'year'] as const).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{view === v && <motion.span layoutId={'cv-' + userId} className="seg2-pill" />}<span>{v === 'month' ? 'Month' : 'Year'}</span></button>)}
          </div>
          <MonthNav mo={mo} dir={setDir} yearOnly={view === 'year'} />
        </div>
      </div>
      <div className="cal-stats">
        <span><b className="num">{present}</b> days present</span>
        <span><b className="num">{hm(worked)}</b> worked</span>
        <span><b className="num">{present ? hm(worked / present) : '–'}</b> a day on average</span>
        {missed > 0 && <span className="bad"><b className="num">{missed}</b> auto punch-out{missed === 1 ? '' : 's'}</span>}
      </div>
      {view === 'year' ? (
        <YearView y={mo.y} days={days} today={today} joined={joined} leaves={leaves} onMonth={(m) => { mo.setYm(mo.y, m); setView('month') }} />
      ) : <>
      <div className="cal-week">{WEEK.map((w) => <span key={w}>{w}</span>)}</div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={mo.from} className="cal-grid" initial={{ opacity: 0, x: dir * 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -dir * 30 }} transition={{ duration: 0.2 }}>
          {monthGrid(mo.y, mo.m).map((d, i) => {
            if (!d) return <span key={i} className="cd pad" />
            const k = ymd(d)
            const s = days.get(k)
            const future = k > today
            const lv = !s && !isOff(d) ? leaves.get(k) : undefined
            const absent = !s && !lv && !future && !isOff(d) && k !== today && k >= joined
            const lvl = s ? Math.min(1, s.worked / FULL_DAY) : 0
            return (
              <button key={k} className={'cd' + (s ? ' has' : '') + (k === today ? ' today' : '') + (isOff(d) ? ' off' : '') + (absent ? ' abs' : '') + (lv ? (lv.status === 'Approved' ? ' lvd' : ' lvp') : '') + (future && !lv ? ' fut' : '') + (s?.missedOut ? ' miss' : '') + (s?.open ? ' live' : '') + (pick === k ? ' sel' : '')}
                style={s ? { ['--lvl' as string]: String(0.25 + lvl * 0.75) } : lv ? { ['--lc' as string]: LEAVE_COLOR[lv.leave_type] } : undefined} onClick={() => setPick(k)} disabled={future && !lv}
                aria-label={d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }) + (s ? ', worked ' + hm(s.worked) : absent ? ', leave' : '')}>
                <span className="cd-n">{d.getDate()}</span>
                {s && <span className="cd-in num"><span className="cd-inl">In </span>{d2(s.firstIn)}</span>}
                {s && <span className="cd-h num">{hShort(s.worked)}</span>}
                {absent && <span className="cd-x">Leave</span>}
                {lv && <span className="cd-lv">{lv.status === 'Pending' ? 'Pending' : lv.leave_type}</span>}
              </button>
            )
          })}
        </motion.div>
      </AnimatePresence>
      </>}
      <div className="cal-key"><span><i className="k-has" />Worked (darker = longer)</span><span><i className="k-miss" />Auto punched out (forgot)</span><span><i className="k-lv" />Approved leave</span><span><i className="k-abs" />Leave (not applied)</span><span><i className="k-off" />Sunday</span></div>
      <AnimatePresence mode="wait">
        {pick && view === 'month' && pick >= mo.from && pick <= mo.to && (
          <motion.div key={pick} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
            <h3 className="dd-title">{new Date(pick + 'T00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
            {leaves.get(pick) && <LeaveNote r={leaves.get(pick)!} />}
            {!data ? <p className="empty">Loading…</p> : picked ? <DayDetail d={picked} /> : !leaves.get(pick) && <p className="empty">{pick === today ? 'Not punched in yet today.' : 'No attendance this day.'}</p>}
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  )
}
