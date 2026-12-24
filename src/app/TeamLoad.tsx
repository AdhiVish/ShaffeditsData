// Team load (Overview, Founder / Developer): Ideation and Copywriting counted separately, per person and overall.
//
// One piece of content is one idea plus, once the idea is Finalized, its copy (linked by ideaId):
//   Ideation:    Brainstorm, Under review, Revisions = open · Finalized = ideation completed
//   Copywriting: Open, In progress = open · Completed = copywriting completed (the piece is done)
// An idea is counted for whoever ideated it, its copy for whoever writes it, so reassigning the copy
// moves only the copywriting count. "Write copy" tasks are not counted again under Tasks.
// Counted from what the app has loaded: it changes as soon as anything is edited here, and picks up
// teammates' changes live (24_workflow.sql) or at least every minute.
import { useEffect, useState, type ReactNode } from 'react'
import type { ContentEntry, Task } from '../types'
import { Empty, Go } from './bits'
import { COPY_DONE, CSTAT, IDEA_DONE, isCopyTask, isDone, isLate, ISTAT, isoToOff, now } from './lib'
import { useStore, type GoParams } from './store'

type Period = 'all' | 'today' | 'week' | 'month' | 'custom'
const PERIODS: Array<[Period, string]> = [['all', 'All time'], ['today', 'Today'], ['week', 'This week'], ['month', 'This month'], ['custom', 'Custom']]
const CAP_KEY = 'shaff-team-capacity'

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
  idea: 'M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z',
  open: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  done: 'M20 6 9 17l-5-5',
  copy: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
}

function Stat({ k, n, icon, tone, tab, p }: { k: string; n: number; icon: string; tone?: string; tab: 'content' | 'tasks'; p?: GoParams }) {
  return (
    <Go tab={tab} p={p} className={'tl-stat' + (tone ? ' ' + tone : '')}>
      <span className="tl-stat-i"><I d={icon} /></span>
      <span className="tl-stat-v num">{n}</span>
      <span className="tl-stat-k">{k}</span>
    </Go>
  )
}

/** A strip of stage counts: Brainstorm 2 · Under review 1 ... */
function Stages({ list, counts, div }: { list: string[]; counts: Record<string, number>; div: 'ideation' | 'copy' }) {
  return (
    <div className="legend tl-stages">
      {list.map((s, i) => <Go key={s} tab="content" p={{ cDiv: div, cStatus: s }}><i style={{ background: 'var(--s' + (div === 'copy' ? [0, 1, 3][i] : [0, 1, 2, 3][i]) + ')' }} />{s} <b className="num">{counts[s] || 0}</b></Go>)}
    </div>
  )
}

const count = (list: ContentEntry[], stages: string[]) => Object.fromEntries(stages.map((s) => [s, list.filter((c) => c.status === s).length]))

export default function TeamLoad({ L, people }: { L: Task[]; people: string[] }) {
  const { content, loadTasks, loadContent, hasPending } = useStore()
  const [period, setPeriod] = useState<Period>('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [who, setWho] = useState('')
  const [cap, setCap] = useState(() => Math.max(1, Number(localStorage.getItem(CAP_KEY)) || 8))

  // Fallback for teammates' changes when live updates are not set up: reload every minute while open.
  useEffect(() => {
    const iv = setInterval(() => {
      if (document.hidden || hasPending() || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) return
      loadTasks(); loadContent()
    }, 60000)
    return () => clearInterval(iv)
  }, [loadTasks, loadContent, hasPending])

  // One date rule for everything: a task by its due or completed date; ideas and copy by their
  // publish date, or the day they were added when they have none.
  const r = range(period, from, to)
  const inR = (o: number) => !r || (o >= r[0] && o <= r[1])
  const inT = (t: Task) => !r || inR(t.due) || (t.done !== null && inR(t.done))
  const inC = (c: ContentEntry) => !r || (c.date ? inR(isoToOff(c.date)) : !!c.created && inR(isoToOff(c.created)))
  const mineC = (c: ContentEntry) => !who || c.author === who

  const ideas = content.filter((c) => c.kind === 'ideation' && inC(c) && mineC(c))
  const copies = content.filter((c) => c.kind === 'copy' && inC(c) && mineC(c))
  const tasks = L.filter((t) => !isCopyTask(t) && inT(t) && (!who || t.owners.includes(who)))
  const iOpen = ideas.filter((c) => c.status !== IDEA_DONE)
  const cOpen = copies.filter((c) => c.status !== COPY_DONE)

  // Pieces of content (each counted once): still in ideation, in copywriting, or completed.
  const allCopies = content.filter((c) => c.kind === 'copy')
  const copyFor = (id: number) => allCopies.find((c) => c.ideaId === id)
  const pieceIdeas = content.filter((c) => c.kind === 'ideation' && inC(c) && (!who || c.author === who || copyFor(c.id)?.author === who))
  const orphanCopies = allCopies.filter((c) => (c.ideaId === null || !content.some((x) => x.id === c.ideaId)) && inC(c) && mineC(c))
  const inIdeation = pieceIdeas.filter((c) => c.status !== IDEA_DONE).length
  const piecesDone = pieceIdeas.filter((c) => c.status === IDEA_DONE && copyFor(c.id)?.status === COPY_DONE).length + orphanCopies.filter((c) => c.status === COPY_DONE).length
  const pieces = pieceIdeas.length + orphanCopies.length
  const inCopy = pieces - inIdeation - piecesDone

  // Everyone with work in view: the team, plus anyone else credited on content (e.g. the Founder).
  const names = who ? [who] : [...new Set([...people, ...content.map((c) => c.author).filter(Boolean)])]
  const rows = names.map((name) => {
    const myI = ideas.filter((c) => c.author === name)
    const myC = copies.filter((c) => c.author === name)
    const myT = tasks.filter((t) => t.owners.includes(name))
    // Load is right now, whatever the period: open ideation + open copywriting + open other tasks.
    const nowOpen = content.filter((c) => c.author === name && (c.kind === 'ideation' ? c.status !== IDEA_DONE : c.status !== COPY_DONE)).length
      + L.filter((t) => !isCopyTask(t) && t.owners.includes(name) && !isDone(t)).length
    return {
      name, pct: Math.round(nowOpen / cap * 100),
      i: { total: myI.length, open: myI.filter((c) => c.status !== IDEA_DONE).length, done: myI.filter((c) => c.status === IDEA_DONE).length, st: count(myI, ISTAT) },
      c: { total: myC.length, open: myC.filter((c) => c.status !== COPY_DONE).length, done: myC.filter((c) => c.status === COPY_DONE).length, st: count(myC, CSTAT) },
      t: { total: myT.length, open: myT.filter((t) => !isDone(t)).length, done: myT.filter(isDone).length, late: myT.filter(isLate).length },
    }
  }).filter((x) => who || x.i.total || x.c.total || x.t.total || x.pct)
    .sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name))

  const line = (label: string, x: { total: number; open: number; done: number }, div: 'ideation' | 'copy', extra: ReactNode) => (
    <div className="tl-div">
      <span className={'tl-div-k ' + div}>{label}</span>
      <span className="tl-facts sub">
        <span>Assigned <b className="num">{x.total}</b></span>
        <span>Open <b className="num">{x.open}</b></span>
        <span>Completed <b className="num">{x.done}</b></span>
      </span>
      <span className="tl-doing">{extra}</span>
    </div>
  )
  const chip = (n: number, label: string, div: 'ideation' | 'copy', status: string) =>
    n > 0 ? <Go key={label} tab="content" p={{ cDiv: div, cStatus: status }} className="tl-chip">{label} {n}</Go> : null

  let body: ReactNode
  if (!names.length) body = <Empty>No approved team members yet. Approve sign-ups in the Team tab.</Empty>
  else if (!rows.length) body = <Empty>{r ? 'No work for the team in this period.' : 'No work assigned yet.'}</Empty>
  else body = rows.map((x) => (
    <div className="tl-person" key={x.name}>
      <div className="tl-head">
        <Go tab="tasks" p={{ fPerson: x.name }} className="go tl-name">{x.name}</Go>
        <div className={'meter load' + (x.pct > 100 ? ' over' : '')} role="img" aria-label={x.pct + '% workload'}><b style={{ width: Math.min(100, x.pct) + '%' }} /></div>
        <span className={'tl-pct num' + (x.pct > 100 ? ' late' : '')}>{x.pct}%</span>
      </div>
      {x.i.total > 0 && line('Ideation', x.i, 'ideation', ISTAT.map((s) => chip(x.i.st[s], s, 'ideation', s)))}
      {x.c.total > 0 && line('Copywriting', x.c, 'copy', CSTAT.slice(0, -1).map((s) => chip(x.c.st[s], s, 'copy', s)))}
      {x.t.total > 0 && (
        <div className="tl-div">
          <span className="tl-div-k tasks">Tasks</span>
          <span className="tl-facts sub">
            <Go tab="tasks" p={{ fPerson: x.name }}>Assigned <b className="num">{x.t.total}</b></Go>
            <Go tab="tasks" p={{ fPerson: x.name, fStatus: 'Open' }}>Open <b className="num">{x.t.open}</b></Go>
            <Go tab="tasks" p={{ fPerson: x.name, fStatus: 'Shared with client' }}>Completed <b className="num">{x.t.done}</b></Go>
            {x.t.late > 0 && <Go tab="tasks" p={{ fPerson: x.name, fStatus: 'Overdue' }} className="go late">Overdue <b className="num">{x.t.late}</b></Go>}
          </span>
        </div>
      )}
    </div>
  ))

  const tOpen = tasks.filter((t) => !isDone(t)).length, tLate = tasks.filter(isLate).length
  return (
    <section className="panel wide tl-panel">
      <div className="tl-top">
        <h2>Team load</h2>
        <div className="tl-filters">
          <div className="tl-seg" role="group" aria-label="Period">
            {PERIODS.map(([k, label]) => <button key={k} aria-pressed={period === k} onClick={() => setPeriod(k)}>{label}</button>)}
          </div>
          <select aria-label="Team member" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Everyone</option>{[...new Set([...people, ...content.map((c) => c.author).filter(Boolean)])].map((n) => <option key={n}>{n}</option>)}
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

      <div className="tl-stats">
        <Stat k="Ideation tasks" n={ideas.length} icon={ICON.idea} tab="content" p={{ cDiv: 'ideation' }} />
        <Stat k="Ideation open" n={iOpen.length} icon={ICON.open} tone="lime" tab="content" p={{ cDiv: 'ideation', fStatus: 'Open' }} />
        <Stat k="Ideation completed" n={ideas.length - iOpen.length} icon={ICON.done} tab="content" p={{ cDiv: 'ideation', cStatus: IDEA_DONE }} />
        <Stat k="Copywriting tasks" n={copies.length} icon={ICON.copy} tab="content" p={{ cDiv: 'copy' }} />
        <Stat k="Copywriting open" n={cOpen.length} icon={ICON.open} tone="blue" tab="content" p={{ cDiv: 'copy', fStatus: 'Open' }} />
        <Stat k="Copywriting completed" n={copies.length - cOpen.length} icon={ICON.done} tab="content" p={{ cDiv: 'copy', cStatus: COPY_DONE }} />
      </div>

      <div className="tl-flow">
        <div><b>Ideation</b><Stages list={ISTAT} counts={count(ideas, ISTAT)} div="ideation" /></div>
        <div><b>Copywriting</b><Stages list={CSTAT} counts={count(copies, CSTAT)} div="copy" /></div>
        <p className="sub tl-sum">
          <b className="num">{pieces}</b> piece{pieces === 1 ? '' : 's'} of content: <b className="num">{inIdeation}</b> in ideation · <b className="num">{inCopy}</b> in copywriting · <b className="num">{piecesDone}</b> completed
          {tasks.length > 0 && <> · Other tasks: <b className="num">{tOpen}</b> open of {tasks.length}{tLate > 0 && <>, <Go tab="tasks" p={{ fStatus: 'Overdue', ...(who ? { fPerson: who } : {}) }} className="go late">{tLate} overdue</Go></>}</>}
        </p>
      </div>

      <div className="tl-people">{body}</div>
      <p className="sub tl-note">
        In a period: ideas and copy by publish date (or the day added), tasks by due or completed date. Load is everything open right now; 100% =
        {' '}<input className="tl-cap" type="number" min={1} max={50} value={cap} aria-label="Open items that make 100% load"
          onChange={(e) => { const v = Math.max(1, Math.min(50, Number(e.target.value) || 1)); setCap(v); localStorage.setItem(CAP_KEY, String(v)) }} /> open items.
      </p>
    </section>
  )
}
