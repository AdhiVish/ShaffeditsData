// Turns punches and status changes into per-day summaries for calendars and boards.
import { AWAY, type AttendanceRow, type StatusRow, type WorkStatus } from '../supa'

export const STATUS_COLOR: Record<WorkStatus, string> = {
  Working: '#aeff00',
  'In a meeting': '#2641ff',
  Break: '#8e9cff',
  Lunch: '#ffb547',
  'Personal time': '#ff7ac6',
}

/** yyyy-mm-dd in local time. */
export const ymd = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
export const parseYmd = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }

export function hm(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60000))
  if (m < 60) return m + 'm'
  return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'
}
/** Short hours for small cells: 7h, 6.5h, 45m. */
export function hShort(ms: number): string {
  const h = ms / 3600e3
  if (h < 1) return Math.round(ms / 60000) + 'm'
  const r = Math.round(h * 2) / 2
  return (Number.isInteger(r) ? r : r.toFixed(1)) + 'h'
}
export const clock = (iso: string | Date) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })

export interface DaySummary {
  day: string
  userId: string
  firstIn: Date
  lastOut: Date | null
  /** Still punched in right now. */
  open: boolean
  /** Forgot to punch out: closed automatically at 6:30 pm. */
  missedOut: boolean
  worked: number
  away: number
  byStatus: Partial<Record<WorkStatus, number>>
  segments: Array<{ status: WorkStatus; start: Date; end: Date }>
  punches: Array<{ in: Date; out: Date | null }>
  current: WorkStatus | null
}

/** Group punches by person and day, splitting time by status. */
export function summarize(rows: AttendanceRow[], statuses: StatusRow[], now = Date.now()): DaySummary[] {
  const byAtt = new Map<number, StatusRow[]>()
  for (const s of statuses) { const l = byAtt.get(s.attendance_id) || []; l.push(s); byAtt.set(s.attendance_id, l) }
  const map = new Map<string, DaySummary>()
  for (const r of rows) {
    const key = r.user_id + '|' + r.day
    let d = map.get(key)
    const pin = new Date(r.punch_in)
    const pout = r.punch_out ? new Date(r.punch_out) : null
    if (!d) {
      d = { day: r.day, userId: r.user_id, firstIn: pin, lastOut: pout, open: false, missedOut: false, worked: 0, away: 0, byStatus: {}, segments: [], punches: [], current: null }
      map.set(key, d)
    }
    if (pin < d.firstIn) d.firstIn = pin
    if (pout && (!d.lastOut || pout > d.lastOut)) d.lastOut = pout
    d.punches.push({ in: pin, out: pout })
    if (!pout) d.open = true
    const segs = byAtt.get(r.id) || []
    if (r.auto_out) d.missedOut = true
    if (!segs.length) {
      const ms = (pout ? pout.getTime() : now) - pin.getTime()
      d.worked += ms
      d.byStatus.Working = (d.byStatus.Working || 0) + ms
      d.segments.push({ status: 'Working', start: pin, end: pout || new Date(now) })
    }
    for (const s of segs) {
      const st = new Date(s.started_at)
      const en = s.ended_at ? new Date(s.ended_at) : (pout || new Date(now))
      const ms = Math.max(0, en.getTime() - st.getTime())
      d.byStatus[s.status] = (d.byStatus[s.status] || 0) + ms
      if (AWAY.includes(s.status)) d.away += ms; else d.worked += ms
      if (ms > 0) d.segments.push({ status: s.status, start: st, end: en })
      if (!s.ended_at && !pout) d.current = s.status
    }
  }
  for (const d of map.values()) { if (d.open) d.lastOut = null; d.segments.sort((a, b) => a.start.getTime() - b.start.getTime()) }
  return [...map.values()]
}

/** Days of a month as a calendar grid starting Monday (null = padding). */
export function monthGrid(year: number, month: number): Array<Date | null> {
  const first = new Date(year, month, 1)
  const pad = (first.getDay() + 6) % 7
  const days = new Date(year, month + 1, 0).getDate()
  const cells: Array<Date | null> = Array(pad).fill(null)
  for (let i = 1; i <= days; i++) cells.push(new Date(year, month, i))
  while (cells.length % 7) cells.push(null)
  return cells
}

/** Sundays are off. */
export const isOff = (d: Date) => d.getDay() === 0
