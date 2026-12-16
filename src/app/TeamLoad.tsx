// Team load (Overview, Founder / Developer): content division numbers and each person's workload.
// Everything is counted from the tasks and content already loaded, so it changes the moment a
// task is added, edited, reassigned or finished; teammates' changes are picked up every minute.
//
// The six stages map onto the data the tracker already keeps (no new task statuses):
//   Assigned         = tasks with this person as owner (To do = not started yet)
//   Ideating         = their ideation entries not yet finalized
//   Writing          = their copywriting entries not yet sent to the client
//   In progress      = tasks "In progress"
//   Pending approval = tasks "In review"
//   Completed        = tasks "Shared with client"
import { useEffect, useState, type ReactNode } from 'react'
import type { ContentEntry, Task } from '../types'
import { Empty, Go } from './bits'
import { CSTAT, ISTAT, isDone, isLate, isoToOff, now } from './lib'
import { useStore, type GoParams } from './store'

/** Open items (tasks + ideas + copy) that count as a full plate: 100% load. */
const CAPACITY = 8
type Period = 'all' | 'today' | 'week' | 'month' | 'custom'
const PERIODS: Array<[Period, string]> = [['all', 'All time'], ['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['custom', 'Custom']]

const ideaOpen = (c: ContentEntry) => c.kind === 'ideation' && c.status !== ISTAT[3] && c.status !== ISTAT[4] // not Finalized / Moved to copywriting
const copyOpen = (c: ContentEntry) => c.kind === 'copy' && c.status !== CSTAT[4] // not Sent to client

/** The period as day offsets from today [from, to], or null for all time. */
function range(p: Period, from: string, to: string): [number, number] | null {
  if (p === 'today') return [0, 0]
  if (p === 'week') { const d = (now.getDay() + 6) % 7; return [-d, 6 - d] } // Monday to Sunday
  if (p === 'month') return [1 - now.getDate(), new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate()]
  if (p === 'custom' && (from || to)) return [from ? isoToOff(from) : -1e5, to ? isoToOff(to) : 1e5]
  return null
}

const I = ({ d }: { d: string }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)
const ICON = {
  total: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  open: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  prog: 'M12 2v4M12 18v4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M2 12h4M18 12h4M4.9 19.1l2.8-2.8M16.3 7.7l2.8-2.8',
  done: 'M20 6 9 17l-5-5',
  wait: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  late: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
}

function Stat({ k, n, icon, p, tone }: { k: string; n: number; icon: string; p: GoParams; tone?: string }) {
  return (
    <Go tab="tasks" p={p} className={'tl-stat' + (tone ? ' ' + tone : '')}>
      <span className="tl-stat-i"><I d={icon} /></span>
      <span className="tl-stat-v num">{n}</span>
      <span className="tl-stat-k">{k}</span>
    </Go>
  )
}

export default function TeamLoad({ L, people }: { L: Task[]; people: string[] }) {
  const { content, names, loadTasks, loadContent, hasPending } = useStore()
  const [period, setPeriod] = useState<Period>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [who, setWho] = useState('')

  // Pick up teammates' changes every minute while the Overview is open and nothing is being typed.
  useEffect(() => {
    const iv = setInterval(() => {
      if (document.hidden || hasPending() || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) return
      loadTasks(); loadContent()
    }, 60000)
    return () => clearInterval(iv)
  }, [loadTasks, loadContent, hasPending])

  const r = range(period, from, to)
  const inT = (t: Task) => !r || (t.due >= r[0] && t.due <= r[1]) || (t.done !== null && t.done >= r[0] && t.done <= r[1])
  const inC = (c: ContentEntry) => !r || (!!c.date && isoToOff(c.date) >= r[0] && isoToOff(c.date) <= r[1])
  const T = L.filter((t) => inT(t) && (!who || t.owner === who))
  const per = r ? ' (' + PERIODS.find((x) => x[0] === period)![1].toLowerCase() + ')' : ''
  const base: GoParams = who ? { fPerson: who } : {}

  const shownPeople = who ? [who] : people
  const rows = shownPeople.map((name) => {
    const mine = T.filter((t) => t.owner === name)
    const open = mine.filter((t) => !isDone(t))
    const ideating = content.filter((c) => c.author === name && ideaOpen(c) && inC(c)).length
    const writing = content.filter((c) => c.author === name && copyOpen(c) && inC(c)).length
    const gave = L.filter((t) => inT(t) && !isDone(t) && t.created_by && names.nameById[t.created_by] === name && t.owner !== name).length
    // Load is about right now: every open task, idea and copy, whatever the period.
    const nowBusy = L.filter((t) => t.owner === name && !isDone(t)).length + content.filter((c) => c.author === name && (ideaOpen(c) || copyOpen(c))).length
    const pct = Math.round(nowBusy / CAPACITY * 100)
    return { name, total: mine.length, open: open.length, done: mine.length - open.length, late: mine.filter(isLate).length, todo: open.filter((t) => t.status === 'To do').length, ideating, writing, gave, pct }
  }).filter((x) => who || x.total || x.ideating || x.writing || x.gave || x.pct)
    .sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name))

  let body: ReactNode
  if (!people.length) body = <Empty>No approved team members yet. Approve sign-ups in the Team tab.</Empty>
  else if (!rows.length) body = <Empty>{r ? 'No work for the team in this period.' : 'No work assigned yet.'}</Empty>
  else body = rows.map((x) => {
    const p: GoParams = { fPerson: x.name }
    return (
      <div className="tl-person" key={x.name}>
        <div className="tl-head">
          <Go tab="tasks" p={p} className="go tl-name">{x.name}</Go>
          <div className={'meter load' + (x.pct > 100 ? ' over' : '')} role="img" aria-label={x.pct + '% workload'}><b style={{ width: Math.min(100, x.pct) + '%' }} /></div>
          <span className={'tl-pct num' + (x.pct > 100 ? ' late' : '')}>{x.pct}%</span>
        </div>
        <div className="tl-facts sub">
          <Go tab="tasks" p={p}>Assigned <b className="num">{x.total}</b></Go>
          <Go tab="tasks" p={{ ...p, fStatus: 'Open' }}>Open <b className="num">{x.open}</b></Go>
          <Go tab="tasks" p={{ ...p, fStatus: 'Shared with client' }}>Completed <b className="num">{x.done}</b></Go>
          <Go tab="tasks" p={{ ...p, fStatus: 'Overdue' }} className={'go' + (x.late ? ' late' : '')}>Overdue <b className="num">{x.late}</b></Go>
        </div>
        {(x.todo > 0 || x.ideating > 0 || x.writing > 0 || x.gave > 0) && (
          <div className="tl-doing">
            {x.todo > 0 && <Go tab="tasks" p={{ ...p, fStatus: 'To do' }} className="tl-chip">Not started {x.todo}</Go>}
            {x.ideating > 0 && <Go tab="content" p={{ cDiv: 'ideation' }} className="tl-chip">Ideating {x.ideating} idea{x.ideating === 1 ? '' : 's'}</Go>}
            {x.writing > 0 && <Go tab="content" p={{ cDiv: 'copy' }} className="tl-chip">Writing {x.writing} cop{x.writing === 1 ? 'y' : 'ies'}</Go>}
            {x.gave > 0 && <span className="tl-chip">Gave out {x.gave} task{x.gave === 1 ? '' : 's'}</span>}
          </div>
        )}
      </div>
    )
  })

  return (
    <section className="panel wide tl-panel">
      <div className="tl-top">
        <h2>Team load</h2>
        <div className="tl-filters">
          <div className="tl-seg" role="group" aria-label="Period">
            {PERIODS.map(([k, label]) => <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>{label}</button>)}
          </div>
          <select aria-label="Team member" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Everyone</option>{people.map((n) => <option key={n}>{n}</option>)}
          </select>
        </div>
      </div>
      {period === 'custom' && (
        <div className="tl-range">
          <label>From <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>To <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></label>
          {!from && !to && <span className="sub">Pick dates to filter.</span>}
        </div>
      )}

      <div className="tl-stats" aria-label={'Task numbers' + per}>
        <Stat k="Total tasks" n={T.length} icon={ICON.total} p={base} />
        <Stat k="Open" n={T.filter((t) => !isDone(t)).length} icon={ICON.open} p={{ ...base, fStatus: 'Open' }} tone="lime" />
        <Stat k="In progress" n={T.filter((t) => t.status === 'In progress').length} icon={ICON.prog} p={{ ...base, fStatus: 'In progress' }} tone="blue" />
        <Stat k="Pending approval" n={T.filter((t) => t.status === 'In review').length} icon={ICON.wait} p={{ ...base, fStatus: 'In review' }} />
        <Stat k="Completed" n={T.filter(isDone).length} icon={ICON.done} p={{ ...base, fStatus: 'Shared with client' }} />
        <Stat k="Overdue" n={T.filter(isLate).length} icon={ICON.late} p={{ ...base, fStatus: 'Overdue' }} tone={T.some(isLate) ? 'bad' : ''} />
      </div>

      <div className="tl-people">{body}</div>
      <p className="sub tl-note">Tasks count in a period when they are due or completed in it; ideas and copy by their publish date. Load is open tasks, ideas and copy right now: {CAPACITY} = 100%.</p>
    </section>
  )
}
