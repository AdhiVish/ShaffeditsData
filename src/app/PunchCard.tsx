// Overview cards: a big Punch in / Punch out card for teammates, and "Who's in today" for owners.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import * as api from '../supa'
import { WORK_STATUSES, type WorkStatus } from '../supa'
import { clock, hm, STATUS_COLOR, summarize, ymd, type DaySummary } from './attendanceData'
import { DayBar } from './Calendar'
import { burstAt, toast } from './lib'
import { MSG, useTimer } from './Punch'
import { useStore } from './store'

function useNow() {
  const [n, setN] = useState(() => new Date())
  useEffect(() => { const iv = setInterval(() => setN(new Date()), 1000); return () => clearInterval(iv) }, [])
  return n
}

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

export function PunchCard() {
  const { me, punch, punchAction, go } = useStore()
  const nowD = useNow()
  const timer = useTimer(punch.open?.punch_in ?? null)
  const today = useToday(me.id)?.[0]
  const [busy, setBusy] = useState(false)
  if (!punch.ok) return null
  const cur: WorkStatus | null = punch.open ? (punch.status?.status ?? 'Working') : null
  const lateNow = nowD.getHours() * 60 + nowD.getMinutes() >= 18 * 60 + 30

  async function act(what: 'in' | 'out' | WorkStatus, el?: HTMLElement) {
    if (busy) return
    setBusy(true)
    try {
      await punchAction(what)
      if (what === 'in') { toast('Punched in at ' + clock(new Date()) + '. Have a great day!'); if (el) burstAt(el) }
      else if (what === 'out') toast('Punched out at ' + clock(new Date()) + '. See you tomorrow!')
      else toast(MSG[what])
    } catch { toast('Could not update your attendance. Check your connection and try again.') } finally { setBusy(false) }
  }

  return (
    <section className={'pcard' + (cur ? ' on' : '')} style={cur ? { ['--st' as string]: STATUS_COLOR[cur] } : undefined}>
      <div className="pc-left">
        <div className="pc-date">{nowD.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
        <AnimatePresence mode="wait" initial={false}>
          {cur ? (
            <motion.div key="on" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
              <div className="pc-big num">{timer}</div>
              <div className="pc-sub">Punched in at <b>{clock(punch.open!.punch_in)}</b> · now <span className="st-chip" style={{ ['--st' as string]: STATUS_COLOR[cur] }}><span className="punch-dot" />{cur}</span></div>
            </motion.div>
          ) : (
            <motion.div key="off" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
              <div className="pc-big num">{nowD.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</div>
              <div className="pc-sub">{today ? <>Punched out at <b>{today.lastOut ? clock(today.lastOut) : ''}</b>{today.missedOut ? ' (automatically)' : ''} · worked <b>{hm(today.worked)}</b> today</> : 'You have not punched in today.'}</div>
            </motion.div>
          )}
        </AnimatePresence>
        {today && today.segments.length > 0 && <div className="pc-bar"><DayBar d={today} /></div>}
      </div>
      <div className="pc-right">
        {cur ? (
          <>
            <div className="pc-sts" role="group" aria-label="Your status">
              {WORK_STATUSES.map((s) => (
                <button key={s} className={'pc-st' + (s === cur ? ' on' : '')} disabled={busy} aria-pressed={s === cur} onClick={() => act(s)} style={{ ['--st' as string]: STATUS_COLOR[s] }}>
                  {s === cur && <motion.span layoutId="pc-pill" className="pc-pill" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
                  <span className="punch-dot" /><span className="pc-l">{s}</span>
                </button>
              ))}
            </div>
            <button className="pc-btn out" disabled={busy} onClick={() => act('out')}>Punch out</button>
          </>
        ) : (
          <motion.button className="pc-btn in" disabled={busy} whileTap={{ scale: 0.95 }} onClick={(e) => act('in', e.currentTarget)}>
            {today ? 'Punch in again' : 'Punch in'}
          </motion.button>
        )}
        <div className="pc-foot">
          <button className="go" onClick={() => go('attendance', {}, true)}>My calendar →</button>
          <span>{lateNow && !cur ? 'Punch-ins after 6:30 pm close at midnight.' : 'Auto punch-out at 6:30 pm.'}</span>
        </div>
      </div>
    </section>
  )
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
