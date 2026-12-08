// Attendance pages. Everyone: their own calendar. Owner accounts only: today's board
// and every teammate's calendar.
import { motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import * as api from '../supa'
import type { Profile } from '../types'
import { clock, hm, hShort, isOff, monthGrid, STATUS_COLOR, summarize, ymd } from './attendanceData'
import Calendar, { DayBar, MonthNav, useMonth } from './Calendar'
import { useStore } from './store'

export function MyAttendance() {
  const { me } = useStore()
  return <Calendar userId={me.id} />
}

/** Teammates whose attendance the owner tracks (approved, not owner accounts). */
function useTeam(): Profile[] {
  const { members } = useStore()
  return members.filter((m) => m.status === 'approved' && !m.is_owner)
}

function useAttendance(from: string, to: string) {
  const { attTick } = useStore()
  const [data, setData] = useState<Awaited<ReturnType<typeof api.listAttendance>> | null>(null)
  const [err, setErr] = useState('')
  const [tick, setTick] = useState(0)
  useEffect(() => { const iv = setInterval(() => setTick((t) => t + 1), 60000); return () => clearInterval(iv) }, [])
  useEffect(() => {
    let live = true
    api.listAttendance(from, to).then((r) => { if (live) { setData(r); setErr('') } })
      .catch((e) => { if (live) setErr(/attendance|schema cache|does not exist/i.test(String(e?.message)) ? 'setup' : 'load') })
    return () => { live = false }
  }, [from, to, attTick, tick])
  return { data, err }
}

const Setup = () => <section className="panel"><h2>Attendance is not switched on yet</h2><p className="sub">Run <b>supabase/06_attendance.sql</b> in the Supabase SQL Editor.</p></section>

/** Owner: who is working, in a meeting, away, done, or not in yet. */
export function TeamToday() {
  const team = useTeam()
  const today = ymd(new Date())
  const { data, err } = useAttendance(today, today)
  if (err === 'setup') return <Setup />
  const days = new Map(summarize(data?.rows || [], data?.statuses || []).map((d) => [d.userId, d]))
  const rows = team.map((m) => ({ m, d: days.get(m.id) }))
    .sort((a, b) => Number(!!b.d?.open) - Number(!!a.d?.open) || Number(!!b.d) - Number(!!a.d) || a.m.full_name.localeCompare(b.m.full_name))
  const working = rows.filter((r) => r.d?.open).length
  const notIn = rows.filter((r) => !r.d).length
  return (
    <section className="panel att-today">
      <h2>Today <span className="sub">{working} punched in · {notIn} not in yet</span></h2>
      {!data && !err ? <p className="empty">Loading…</p> : err ? <p className="empty">Could not load attendance. Check your connection.</p> : !rows.length ? <p className="empty">No approved teammates yet.</p> : (
        <div className="att-list">
          {rows.map(({ m, d }) => {
            const st = d?.open ? d.current || 'Working' : null
            return (
              <motion.div layout key={m.id} className={'att-row' + (d ? '' : ' idle')}>
                <span className="act-av" style={st ? { boxShadow: '0 0 0 2.5px ' + STATUS_COLOR[st] } : undefined}>{m.full_name.charAt(0).toUpperCase()}</span>
                <span className="att-who"><b>{m.full_name}</b><span className="sub">{m.role_title}</span></span>
                <span className="att-st">
                  {st ? <span className="st-chip" style={{ ['--st' as string]: STATUS_COLOR[st] }}><span className="punch-dot" />{st}</span>
                    : d ? <span className="st-chip done">{d.missedOut ? 'Auto punched out' : 'Punched out'} {d.lastOut ? clock(d.lastOut) : ''}</span>
                      : <span className="st-chip none">Not punched in</span>}
                </span>
                {d && <span className="att-times"><span className="sub">In</span> <b className="num">{clock(d.firstIn)}</b> · <span className="sub">Worked</span> <b className="num">{hm(d.worked)}</b>{d.away > 0 && <> · <span className="sub">Away</span> <b className="num">{hm(d.away)}</b></>}</span>}
                {d && <div className="att-bar"><DayBar d={d} /></div>}
              </motion.div>
            )
          })}
        </div>
      )}
    </section>
  )
}

/** Owner: month grid of every teammate, and one person's full calendar. */
export function TeamCalendars() {
  const team = useTeam()
  const mo = useMonth()
  const { data, err } = useAttendance(mo.from, mo.to)
  const [who, setWho] = useState<string>('')
  const today = ymd(new Date())
  const cells = monthGrid(mo.y, mo.m).filter(Boolean) as Date[]
  const map = useMemo(() => new Map(summarize(data?.rows || [], data?.statuses || []).map((d) => [d.userId + '|' + d.day, d])), [data])
  const person = team.find((m) => m.id === who)
  const [firsts, setFirsts] = useState<Record<string, string>>({})
  const ids = team.map((m) => m.id).join(',')
  useEffect(() => { if (ids) api.firstPunchDays(ids.split(',')).then(setFirsts).catch(() => {}) }, [ids, data])
  if (err === 'setup') return <Setup />
  return (
    <>
      <section className="panel att-matrix">
        <div className="cal-head"><h2>Everyone's month</h2><MonthNav mo={mo} /></div>
        {!team.length ? <p className="empty">No approved teammates yet.</p> : (
          <div className="mx-wrap">
            <table className="mx">
              <thead><tr><th>Teammate</th>{cells.map((d) => <th key={ymd(d)} className={isOff(d) ? 'off' : ''}><span>{d.toLocaleDateString('en-IN', { weekday: 'narrow' })}</span>{d.getDate()}</th>)}<th>Days</th><th>Hours</th></tr></thead>
              <tbody>
                {team.map((m) => {
                  let days = 0, ms = 0
                  return (
                    <tr key={m.id} className={who === m.id ? 'sel' : ''}>
                      <th><button className="go" onClick={() => setWho(who === m.id ? '' : m.id)}>{m.full_name}</button><span className="sub">{m.role_title}</span></th>
                      {cells.map((d) => {
                        const k = ymd(d)
                        const s = map.get(m.id + '|' + k)
                        if (s) { days++; ms += s.worked }
                        const absent = !s && k < today && k >= (firsts[m.id] || '9999-12-31') && !isOff(d)
                        return <td key={k} className={(isOff(d) ? 'off ' : '') + (s ? (s.missedOut ? 'miss' : 'has') : absent ? 'abs' : '') + (s?.open ? ' live' : '')}
                          title={m.full_name + ', ' + d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ': ' + (s ? hm(s.worked) + ' worked' + (s.missedOut ? ' (auto punched out at 6:30 pm)' : '') : absent ? 'leave' : '')}
                          style={s ? { ['--lvl' as string]: String(0.25 + Math.min(1, s.worked / (8 * 3600e3)) * 0.75) } : undefined}
                          onClick={() => setWho(m.id)}><i /></td>
                      })}
                      <td className="num tot">{days}</td><td className="num tot">{hShort(ms)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="sub" style={{ marginTop: 8 }}>Tap a name or a day to open that teammate's calendar below.</p>
      </section>
      {person && <Calendar key={person.id} userId={person.id} name={person.full_name} />}
    </>
  )
}
