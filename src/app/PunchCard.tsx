// Overview card for owners: who punched in today, when, and what they are doing.
import { useEffect, useState } from 'react'
import * as api from '../supa'
import { clock, STATUS_COLOR, summarize, ymd, type DaySummary } from './attendanceData'
import { useStore } from './store'

/** Today's attendance for one person (or everyone, for owners), refreshed after each punch. */
function useToday(userId?: string) {
  const { attTick } = useStore()
  const [days, setDays] = useState<DaySummary[] | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => { const iv = setInterval(() => setTick((t) => t + 1), 60000); return () => clearInterval(iv) }, [])
  useEffect(() => {
    let live = true
    const t = ymd(new Date())
    api.listAttendance(t, t, userId).then((r) => { if (live) setDays(summarize(r.rows, r.statuses)) }).catch(() => { if (live) setDays(null) })
    return () => { live = false }
  }, [userId, attTick, tick])
  return days
}

/** Owners: who punched in today and when. */
export function WhoIsIn() {
  const { members, go } = useStore()
  const days = useToday()
  if (days === null) return null
  const team = members.filter((m) => m.status === 'approved' && !m.is_owner)
  const by = new Map(days.map((d) => [d.userId, d]))
  const rows = team.map((m) => ({ m, d: by.get(m.id) })).sort((a, b) => (a.d ? a.d.firstIn.getTime() : 9e15) - (b.d ? b.d.firstIn.getTime() : 9e15))
  const inNow = rows.filter((r) => r.d?.open).length
  return (
    <section className="panel whoin">
      <div className="cal-head"><h2>Who's in today <span className="sub">{inNow} of {team.length} punched in</span></h2>
        <button className="go" onClick={() => go('attendance', { attSub: 'today' }, true)}>Team attendance →</button></div>
      {!team.length ? <p className="empty">No approved teammates yet.</p> : (
        <div className="wi-list">
          {rows.map(({ m, d }) => {
            const st = d?.open ? d.current || 'Working' : null
            return (
              <button key={m.id} className={'wi' + (d ? '' : ' idle')} onClick={() => go('attendance', { attSub: 'calendars' }, true)}>
                <span className="act-av" style={st ? { boxShadow: '0 0 0 2.5px ' + STATUS_COLOR[st] } : undefined}>{m.full_name.charAt(0).toUpperCase()}</span>
                <span className="wi-t"><b>{m.full_name}</b>
                  <span className="sub">{d ? <>In <b className="num">{clock(d.firstIn)}</b> · {st || (d.missedOut ? 'Auto punched out' : 'Punched out ' + (d.lastOut ? clock(d.lastOut) : ''))}</> : 'Not punched in'}</span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
