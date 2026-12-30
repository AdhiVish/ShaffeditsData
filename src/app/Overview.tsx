// Overview: greeting, then four views (Today, Planner, Pipeline, Team) under a sticky switch.
// Today: what needs you now. Planner: this week, then results. Pipeline: every service, stage by stage.
// Team (Founder and Developer): who is in and team load.
import { motion, MotionConfig } from 'motion/react'
import '../styles/insights.css'
import { useLayoutEffect, useState, type ReactNode } from 'react'
import type { ContentEntry, Task } from '../types'
import { tasksHaveStage } from '../supa'
import { CPill, Empty, Go } from './bits'
import ClientLogo from './ClientLogo'
import { AreaChart, buckets, Delta, downloadCsv, inPeriod, Num, PERIODS, Progress, rise, Seg, series, Spark, Words, type Period } from './charts'
import { joinNames, whoText, ago, burstAt, codeCopy, copyFor, COPY_DONE, CSTAT, fmtD, IDEA_DONE, iso, isoToOff, ISTAT, isDone, isLate, now, PIPES, SERV_NEW, SERV_OLD, stageOf, STAT, stats, toast, type Pipe } from './lib'
import type { OvTab, Tab } from './nav'
import { WhoIsIn } from './PunchCard'
import { CalendarNudge } from './CalendarConnect'
import { PhoneAppNudge } from './PhoneApp'
import { downloadPdf } from './report'
import { useClients, useStore, type GoParams } from './store'
import TeamLoad from './TeamLoad'

const LINES = ['Small steps, shipped daily.', 'Make something people remember.', 'Clear status, calm team.', 'Ship it, then celebrate it.', 'Good work deserves a good finish.']
const PKEY = 'shaff-ov-period'
const FKEY = 'shaff-ov-folds'
const readPeriod = (): Period => { const v = +(localStorage.getItem(PKEY) || 30); return v === 7 || v === 90 ? v : 30 }
const ALL_SERV = [...new Set([...SERV_NEW, ...SERV_OLD])]
const DAY = (o: number) => new Date(now.getTime() + o * 864e5)

/** A copy that is behind its task (e.g. the reel is Approved but its copy still says To write). */
function copyBehind(t: Task, content: ContentEntry[]): ContentEntry | null {
  const cp = copyFor(t, content) || codeCopy(t, content)
  if (!cp) return null
  return STAT.indexOf(t.status) >= 3 && CSTAT.indexOf(cp.status) < 3 ? cp : null
}
function CopyNote({ t }: { t: Task }) {
  const { content } = useStore()
  const cp = copyBehind(t, content)
  if (!cp) return null
  const late = cp.date && cp.date < iso(0) ? -isoToOff(cp.date) : 0
  return (
    <Go tab="content" p={{ cDiv: 'copy', edit: cp.id }} className="ov-warn">
      Its copy still says <b>{cp.status}</b>{cp.author ? ' (' + cp.author + (cp.date ? ', ' + fmtD(cp.date).replace(/ \d{4}$/, '') : '') + ')' : ''}.{late > 0 && <span className="late"> {late} day{late === 1 ? '' : 's'} past</span>}
    </Go>
  )
}

/** "Share with client" for work that is approved and waiting. */
function ShareBtn({ t }: { t: Task }) {
  const { setStatus, canEditT, ui, sharesToCalendar, shareTask } = useStore()
  const [busy, setBusy] = useState(false)
  // Only the owner shares work with the client: approved work, or work someone marked Completed.
  if (!(t.status === 'Approved' || (isDone(t) && t.delivered === false)) || !canEditT(t) || ui.viewer !== 'Owner') return null
  return (
    <button type="button" className="btn ov-share" disabled={busy} onClick={(e) => {
      if (sharesToCalendar) { setBusy(true); shareTask(t.id).finally(() => setBusy(false)); return }
      setStatus(t.id, 'Shared with client')
      burstAt(e.currentTarget)
      toast('Shared with the client. Great work' + (t.owners.length ? ', ' + joinNames(t.owners.map((n) => n.split(' ')[0])) : '') + '!')
    }}>Share with client</button>
  )
}

/** One task row: opens the task; late, stage and copy warnings; Share button when ready. */
function TaskRow({ t }: { t: Task }) {
  const late = isLate(t)
  return (
    <div className={'item ov-row ' + (late ? 'o' : t.status === 'Approved' ? 'r' : '')}>
      <Go tab="tasks" p={{ open: t.id }} className="ov-row-l">
        <div className="t">{t.title || 'Untitled task'}</div>
        <div className="sub">{[t.client, whoText(t)].filter(Boolean).join(' · ')}{' · '}{t.status === 'Approved' ? 'Approved, not yet shared' : stageOf(t) || t.status}</div>
      </Go>
      <div className="ov-row-r">
        {late ? <span className="late">{-t.due}d overdue</span> : t.due === 0 ? <span className="tag st1">Due today</span> : null}
        <ShareBtn t={t} />
      </div>
      <CopyNote t={t} />
    </div>
  )
}

/** Greeting and the chips for what needs you. */
function Head({ L, mine }: { L: Task[]; mine: boolean }) {
  const { ui, ownerName, leavePending, me, content } = useStore()
  const hr = new Date().getHours()
  const g = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'
  const s = stats(L)
  const today = L.filter((t) => !isDone(t) && t.due === 0).length
  const cToday = content.filter((c) => c.kind === 'copy' && c.date === iso(0) && c.status !== COPY_DONE).length
  const leave = me.is_owner ? leavePending : 0
  const n = s.late + today + (mine ? 0 : s.ready) + leave + cToday
  const date = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <section className="ovh">
      <div className="ovh-l">
        <h2><Words text={g + ','} /> <span><Words text={mine ? ui.viewer : ownerName} /></span></h2>
        <p className="ovh-d">{date} · {n ? <><b className="num">{n}</b> thing{n === 1 ? '' : 's'} need{n === 1 ? 's' : ''} you today</> : 'Nothing needs you today. ' + LINES[now.getDate() % LINES.length]}</p>
        <div className="chips">
          {s.late > 0 && <Go tab="tasks" p={{ fStatus: 'Overdue' }} className="chip c-red">{s.late} overdue</Go>}
          {s.ready > 0 && <Go tab="tasks" p={{ fStatus: 'Approved' }} className="chip c-lime">{s.ready} ready to share</Go>}
          {today > 0 && <Go tab="tasks" p={{ fStatus: 'Due today' }} className="chip c-blue">{today} due today</Go>}
          {leave > 0 && <Go tab="attendance" p={{ attSub: 'requests' }} className="chip c-lime">{leave} leave request{leave === 1 ? '' : 's'}</Go>}
          {cToday > 0 && <Go tab="content" p={{ cDiv: 'copy' }} className="chip c-blue">{cToday} post{cToday === 1 ? '' : 's'} due today</Go>}
        </div>
      </div>
    </section>
  )
}

function Panel({ title, note, wide, children }: { title: string; note?: ReactNode; wide?: boolean; children: ReactNode }) {
  return <motion.section {...rise.item} className={'panel' + (wide ? ' wide' : '')}><h2>{title}{note && <small className="ov-note">{note}</small>}</h2>{children}</motion.section>
}

/** A card that opens and closes; remembers how you left it. */
function Fold({ id, title, note, open: def, children }: { id: string; title: string; note?: ReactNode; open?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState<boolean>(() => { try { const v = JSON.parse(localStorage.getItem(FKEY) || '{}')[id]; return typeof v === 'boolean' ? v : !!def } catch { return !!def } })
  const toggle = (o: boolean) => {
    if (o === open) return
    setOpen(o)
    try { const m = JSON.parse(localStorage.getItem(FKEY) || '{}'); m[id] = o; localStorage.setItem(FKEY, JSON.stringify(m)) } catch { /* private mode */ }
  }
  return (
    <motion.div {...rise.item}>
      <details className="panel ovf" open={open} onToggle={(e) => toggle(e.currentTarget.open)}>
        <summary><h2>{title}</h2>{note !== undefined && <small className="ov-note">{note}</small>}</summary>
        <div className="ovf-b">{children}</div>
      </details>
    </motion.div>
  )
}

/* ---------------- Today ---------------- */

function Attention({ L }: { L: Task[] }) {
  const l = L.filter((t) => isLate(t) || t.status === 'Approved').sort((a, b) => a.due - b.due)
  const late = l.filter(isLate).length
  return (
    <Panel title="Needs attention" note={late ? <span className="late">{late} late</span> : l.length ? l.length + ' to share' : undefined}>
      {l.length ? l.slice(0, 8).map((t) => <TaskRow key={t.id} t={t} />) : <Empty>Nothing late or waiting to be shared.</Empty>}
      {l.length > 8 && <Go tab="tasks" p={{ fStatus: 'Overdue' }} className="ov-more">See all {l.length} →</Go>}
    </Panel>
  )
}

/** Today: what was shared, what is due, live. */
function Today({ L }: { L: Task[] }) {
  const { content, leavePending, me } = useStore()
  const due = L.filter((t) => t.due === 0)
  const dueDone = due.filter(isDone).length
  const shared = L.filter((t) => isDone(t) && t.done === 0).length
  const added = L.filter((t) => t.created === 0).length
  const posts = content.filter((c) => c.kind === 'copy' && c.date === iso(0))
  const rows: Array<[string, number, Tab, GoParams]> = [
    ['Due today', due.length - dueDone, 'tasks', { fStatus: 'Due today' }],
    ['Added today', added, 'tasks', {}],
    ['Posts due today', posts.filter((c) => c.status !== COPY_DONE).length, 'content', { cDiv: 'copy' }],
  ]
  if (me.is_owner) rows.push(['Leave requests', leavePending, 'attendance', { attSub: 'requests' }])
  return (
    <motion.section {...rise.item} className="panel ov-today">
      <h2>Today <span className="live"><i />Live</span></h2>
      <div className="sub">{now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      <div className="ovt-big num"><Num n={shared} /></div>
      <div className="sub">task{shared === 1 ? '' : 's'} shared with clients today</div>
      <Progress v={due.length ? dueDone / due.length : 0} label="Tasks due today that are done" />
      <div className="sub ovt-p">{due.length ? <><b className="num">{dueDone}</b> of <b className="num">{due.length}</b> due today done</> : 'Nothing was due today'}</div>
      <div className="ovt-rows">
        {rows.map(([k, v, tab, p]) => <Go key={k} tab={tab} p={p} className="ovt-r"><span>{k}</span><b className="num"><Num n={v} /></b></Go>)}
      </div>
    </motion.section>
  )
}

function RecentComments({ L }: { L: Task[] }) {
  const arr = L.flatMap((t) => t.comments.map((c) => ({ c, t }))).sort((a, b) => b.c.ts - a.c.ts).slice(0, 4)
  if (!arr.length) return null
  return (
    <Panel title="Recent comments">
      {arr.map(({ c, t }) => (
        <Go key={c.id} tab="tasks" p={{ open: t.id }} className="item">
          <div><div className="t">{c.author} on {t.title || 'Untitled task'}</div><div className="sub">{c.text.length > 90 ? c.text.slice(0, 90) + '…' : c.text}</div></div>
          <div className="sub" style={{ whiteSpace: 'nowrap' }}>{ago(c.ts)}</div>
        </Go>
      ))}
    </Panel>
  )
}

/* ---------------- Planner: this week ---------------- */

/** Monday to Sunday of this week, as day offsets from today. */
const weekDays = () => { const dow = (now.getDay() + 6) % 7; return Array.from({ length: 7 }, (_, i) => i - dow) }

function CarryOver({ L }: { L: Task[] }) {
  const { content } = useStore()
  const late = L.filter(isLate).sort((a, b) => a.due - b.due)
  const lateCopy = content.filter((c) => c.kind === 'copy' && c.date && c.date < iso(0) && c.status !== COPY_DONE).sort((a, b) => (a.date < b.date ? -1 : 1))
  const n = late.length + lateCopy.length
  return (
    <Panel title="1. Carry over" note={n ? <span className="late">clear first</span> : undefined}>
      {late.slice(0, 6).map((t) => <TaskRow key={t.id} t={t} />)}
      {lateCopy.slice(0, 4).map((c) => (
        <Go key={'c' + c.id} tab="content" p={{ cDiv: 'copy', edit: c.id }} className="item o">
          <div><div className="t">{c.title || 'Untitled copy'}</div><div className="sub">{[c.author, 'dated ' + fmtD(c.date).replace(/ \d{4}$/, '')].filter(Boolean).join(' · ')}</div></div>
          <div style={{ textAlign: 'right' }}><span className="late">Late</span><div><CPill s={c.status} /></div></div>
        </Go>
      ))}
      {!n && <Empty>Nothing carried over. A clean start to the week.</Empty>}
      {late.length > 6 && <Go tab="tasks" p={{ fStatus: 'Overdue' }} className="ov-more">See all {late.length} overdue →</Go>}
    </Panel>
  )
}

function Deadlines({ L }: { L: Task[] }) {
  const { content } = useStore()
  const days = weekDays()
  const [pick, setPick] = useState(0)
  const tasksOn = (o: number) => L.filter((t) => !isDone(t) && t.due === o)
  const copyOn = (o: number) => content.filter((c) => c.kind === 'copy' && c.date === iso(o) && c.status !== COPY_DONE)
  const tl = tasksOn(pick), cl = copyOn(pick)
  return (
    <Panel title="2. Deadlines by day" note={DAY(days[0]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + ' to ' + DAY(days[6]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}>
      <div className="ov-week" role="group" aria-label="Days of this week">
        {days.map((o) => {
          const n = tasksOn(o).length + copyOn(o).length
          return (
            <button key={o} type="button" aria-pressed={o === pick} className={'ov-day' + (o === 0 ? ' today' : '') + (o < 0 ? ' past' : '')} onClick={() => setPick(o)}>
              <span>{DAY(o).toLocaleDateString('en-IN', { weekday: 'short' })}</span>
              <b className="num">{DAY(o).getDate()}</b>
              <span className="num">{n ? n + ' due' : '–'}</span>
            </button>
          )
        })}
      </div>
      <div className="sub ov-dayh">{pick === 0 ? 'Today' : DAY(pick).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}</div>
      {tl.map((t) => <TaskRow key={t.id} t={t} />)}
      {cl.map((c) => (
        <Go key={'c' + c.id} tab="content" p={{ cDiv: 'copy', edit: c.id }} className="item">
          <div><div className="t">{c.title || 'Untitled copy'}</div><div className="sub">{[c.client, c.format, c.author].filter(Boolean).join(' · ')}</div></div>
          <CPill s={c.status} />
        </Go>
      ))}
      {!tl.length && !cl.length && <Empty>Nothing due{pick < 0 ? ' was left open' : ''} on this day.</Empty>}
    </Panel>
  )
}

function ReadyToPlan() {
  const { content } = useStore()
  const brain = content.filter((c) => c.kind === 'ideation' && c.status === 'Brainstorm').length
  const toWrite = content.filter((c) => c.kind === 'copy' && c.status === 'To write').length
  const noCopy = content.filter((c) => c.kind === 'ideation' && c.status === IDEA_DONE && !content.some((x) => x.ideaId === c.id)).length
  return (
    <Panel title="3. Ready to plan" note="not yet scheduled">
      <div className="ov-boxes">
        <Go tab="content" p={{ cDiv: 'ideation', cStatus: 'Brainstorm' }} className="ov-box"><b className="num">{brain}</b><span>Ideas in brainstorm</span></Go>
        <Go tab="content" p={{ cDiv: 'copy', cStatus: 'To write' }} className="ov-box"><b className="num">{toWrite}</b><span>Copy to write</span></Go>
        {noCopy > 0 && <Go tab="content" p={{ cDiv: 'ideation', cStatus: IDEA_DONE }} className="ov-box"><b className="num">{noCopy}</b><span>Finalized, copy not opened</span></Go>}
      </div>
    </Panel>
  )
}

/* ---------------- Planner: results ---------------- */

function Kpi({ k, n, fmt, delta, s, spark, c, p, extra }: { k: string; n: number; fmt?: (v: number) => string; delta?: ReactNode; s: ReactNode; spark?: number[]; c: string; p: GoParams; extra?: ReactNode }) {
  return (
    <motion.div {...rise.item} className="kpi-w">
      <Go tab="tasks" p={p} className={'tile kpi ' + c}>
        <div className="kpi-top"><span className="k">{k}</span>{delta}</div>
        <div className="kpi-mid">
          <div className="v num"><Num n={n} fmt={fmt} /></div>
          {spark && <Spark v={spark} label={k + ' per ' + (spark.length > 20 ? 'day' : spark.length > 8 ? 'week' : 'day')} />}
        </div>
        {extra}
        <div className="s">{s}</div>
      </Go>
    </motion.div>
  )
}

function Kpis({ L, period }: { L: Task[]; period: Period }) {
  const s = stats(L)
  const b = buckets(period)
  const doneOff = L.filter(isDone).map((t) => t.done ?? 0)
  const shared = doneOff.filter((o) => inPeriod(o, period)).length
  const sharedB = doneOff.filter((o) => inPeriod(o, period, period)).length
  const added = L.filter((t) => inPeriod(t.created, period)).length
  const addedB = L.filter((t) => inPeriod(t.created, period, period)).length
  const ot = (shift: number) => { const l = L.filter((t) => isDone(t) && inPeriod(t.done, period, shift)); return l.length ? Math.round(l.filter((t) => (t.done ?? 0) <= t.due).length / l.length * 100) : null }
  const on = ot(0), onB = ot(period)
  const oldest = L.filter(isLate).reduce((m, t) => Math.max(m, -t.due), 0)
  return (
    <div className="kpis">
      <Kpi k="Shared with client" n={shared} c="t-lime" p={{ fStatus: 'Shared with client' }} delta={<Delta cur={shared} prev={sharedB} />}
        spark={series(doneOff, b)} s={on === null ? 'Nothing shared in this period' : <>{on}% on time{onB !== null && <> · <Delta cur={on} prev={onB} pts /></>}</>} />
      <Kpi k="New tasks" n={added} c="t-blue" p={{ fStatus: 'Open' }} delta={<Delta cur={added} prev={addedB} invert={false} />}
        spark={series(L.map((t) => t.created), b)} s={'Added in the last ' + period + ' days'} />
      <Kpi k="Open work" n={s.open} c="t-white" p={{ fStatus: 'Open' }}
        extra={<Progress v={s.total ? s.done / s.total : 0} label="Share of all tasks shared with client" />}
        s={<>{s.inprog} in progress · {s.total ? Math.round(s.done / s.total * 100) : 0}% of all work shared</>} />
      <Kpi k="Overdue" n={s.late} c={'t-white' + (s.late ? ' bad' : '')} p={{ fStatus: 'Overdue' }}
        s={s.late ? 'Oldest is ' + oldest + ' day' + (oldest === 1 ? '' : 's') + ' late' : 'All on schedule'} />
    </div>
  )
}

/** The big chart: tasks shared (or added) per day, against the period before. */
function Trend({ L, period }: { L: Task[]; period: Period }) {
  const [mode, setMode] = useState<'shared' | 'added'>('shared')
  const b = buckets(period), bp = buckets(period, period)
  const offs = mode === 'shared' ? L.filter(isDone).map((t) => t.done ?? 0) : L.map((t) => t.created)
  const cur = series(offs, b), prev = series(offs, bp)
  const tot = cur.reduce((a, x) => a + x, 0), totB = prev.reduce((a, x) => a + x, 0)
  const word = mode === 'shared' ? 'shared with client' : 'added'
  return (
    <motion.section {...rise.item} className="panel ov-chart">
      <div className="ovc-h">
        <div>
          <h2>Work over time</h2>
          <div className="ovc-big"><span className="num"><Num n={tot} /></span> <small>tasks {word}</small> <Delta cur={tot} prev={totB} /></div>
        </div>
        <Seg label="Chart shows" value={mode} options={[['shared', 'Shared'], ['added', 'Added']]} onChange={setMode} />
      </div>
      <div className="ovc-leg" aria-hidden="true"><span><i className="k-cur" />Last {period} days</span><span><i className="k-prev" />The {period} days before</span></div>
      <AreaChart b={b} cur={cur} prev={prev} unit={'tasks ' + word} label={'Tasks ' + word + ' per ' + (period === 90 ? 'week' : 'day') + ', last ' + period + ' days'} />
    </motion.section>
  )
}

/** Rows for By service / By client. */
function Rows({ list, all, field }: { list: string[]; all: Task[]; field: 'service' | 'client' }) {
  const key = field === 'service' ? 'fService' : 'fClient'
  const rows = list.map((v) => {
    const l = all.filter((t) => t[field] === v)
    if (!l.length) return null
    const q = stats(l)
    const base: GoParams = { [key]: v }
    return (
      <div className="row" key={v}>
        <Go tab="tasks" p={base} className={field === 'client' ? 'go lg-name' : 'go'}>{field === 'client' && <ClientLogo name={v} size={24} />}<span>{v}</span></Go>
        <div className="meter"><b style={{ width: q.done / q.total * 100 + '%' }} /></div>
        <span className="sub num">
          <Go tab="tasks" p={{ ...base, fStatus: 'Shared with client' }}>{q.done}/{q.total}</Go>
          {q.late > 0 && <> · <Go tab="tasks" p={{ ...base, fStatus: 'Overdue' }} className="go late">{q.late} late</Go></>}
        </span>
      </div>
    )
  }).filter(Boolean)
  return rows.length ? <>{rows}</> : null
}

function Results({ L, mine }: { L: Task[]; mine: boolean }) {
  const { content } = useStore()
  const clients = useClients()
  const [period, setP] = useState<Period>(readPeriod)
  const setPeriod = (p: Period) => { setP(p); try { localStorage.setItem(PKEY, String(p)) } catch { /* private mode */ } }
  const [busy, setBusy] = useState(false)
  const copyStage = (t: Task) => (copyFor(t, content) || codeCopy(t, content))?.status || ''
  const csv = () => downloadCsv('shaff-tasks-' + iso(0) + '.csv', ['Task', 'Client', 'Service', 'Stage', 'Assigned to', 'Status', 'Copy stage', 'Due', 'Days late', 'Shared on', 'Added on'],
    L.map((t) => [t.title, t.client, t.service, stageOf(t), whoText(t), t.status, copyStage(t), iso(t.due), isLate(t) ? -t.due : '', t.done === null ? '' : iso(t.done), iso(t.created)]))
  const pdf = async () => {
    setBusy(true)
    try {
      const s = stats(L)
      const shared = L.filter((t) => isDone(t) && inPeriod(t.done, period))
      const by = (field: 'client' | 'service', list: string[]) => list.map((v) => { const l = L.filter((t) => t[field] === v); const q = stats(l); return l.length ? [v, q.total, q.done, q.open, q.late] : null }).filter((r): r is Array<string | number> => !!r)
      const week = weekDays().map((o) => [DAY(o).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }), L.filter((t) => !isDone(t) && t.due === o).length, content.filter((c) => c.kind === 'copy' && c.date === iso(o) && c.status !== COPY_DONE).length])
      await downloadPdf('shaff-overview-' + iso(0) + '.pdf', 'Shaff Edits: week and results', 'Last ' + period + ' days · made ' + now.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }), [
        { head: 'Results', cols: ['Shared with client', 'New tasks', 'Open work', 'Overdue'], rows: [[shared.length, L.filter((t) => inPeriod(t.created, period)).length, s.open, s.late]] },
        { head: 'This week', cols: ['Day', 'Tasks due', 'Posts due'], rows: week },
        { head: 'Carry over (overdue)', cols: ['Task', 'Client', 'Assigned to', 'Stage', 'Days late'], rows: L.filter(isLate).sort((a, b) => a.due - b.due).map((t) => [t.title, t.client, whoText(t), stageOf(t) || t.status, -t.due]) },
        ...(mine ? [] : [{ head: 'By client', cols: ['Client', 'Tasks', 'Shared', 'Open', 'Late'], rows: by('client', clients) }]),
        { head: 'By service', cols: ['Service', 'Tasks', 'Shared', 'Open', 'Late'], rows: by('service', ALL_SERV) },
        { head: 'Shared with client in this period', cols: ['Task', 'Client', 'Service', 'Shared on'], rows: shared.map((t) => [t.title, t.client, t.service, fmtD(iso(t.done ?? 0))]) },
      ])
    } catch { toast('The PDF could not be made. Try CSV instead.') }
    setBusy(false)
  }
  return (
    <>
      <div className="ov-sec">
        <h3>Results · last {period} days</h3>
        <div className="ovh-r">
          <Seg label="Period" value={period} options={PERIODS} onChange={setPeriod} />
          <button type="button" className="exp" onClick={csv} disabled={!L.length} title="Download the tasks as a spreadsheet (CSV)">↓ CSV</button>
          <button type="button" className="exp" onClick={pdf} disabled={!L.length || busy} title="Download this week and the results as a PDF">{busy ? 'Making…' : '↓ PDF'}</button>
        </div>
      </div>
      <motion.div {...rise.wrap} key={period}>
        <Kpis L={L} period={period} />
        <div className="grid ov-two">
          <Trend L={L} period={period} />
          {!mine && <Panel title="By client">{clients.length && L.some((t) => t.client) ? <Rows list={clients} all={L} field="client" /> : <Empty>Clients appear here once tasks have a client.</Empty>}</Panel>}
          <Panel title="By service"><Rows list={ALL_SERV} all={L} field="service" />{!L.length && <Empty>No tasks yet.</Empty>}</Panel>
        </div>
      </motion.div>
    </>
  )
}

/* ---------------- Pipeline ---------------- */

function Overall({ L }: { L: Task[] }) {
  const counts = STAT.map((x) => L.filter((t) => t.status === x).length)
  return (
    <Panel title="Overall pipeline" note="all tasks" wide>
      <div className="stack" role="group" aria-label="Tasks by status">
        {counts.map((c, i) => c ? <Go key={i} tab="tasks" p={{ fStatus: STAT[i] }} className="" style={{ flex: c, background: 'var(--s' + i + ')' }} aria-label={STAT[i] + ': ' + c} title={STAT[i] + ': ' + c}>{''}</Go> : null)}
      </div>
      <div className="legend">
        {STAT.map((x, i) => <Go key={x} tab="tasks" p={{ fStatus: x }}><i style={{ background: 'var(--s' + i + ')' }} />{x} <b className="num">{counts[i]}</b></Go>)}
      </div>
    </Panel>
  )
}

function Boxes({ items }: { items: Array<{ k: string; n: number; tab: Tab; p: GoParams }> }) {
  return (
    <div className="ov-boxes">
      {items.map((x) => <Go key={x.k} tab={x.tab} p={x.p} className={'ov-box' + (x.n ? ' on' : '')}><b className="num">{x.n}</b><span>{x.k}</span></Go>)}
    </div>
  )
}

function ContentFold() {
  const { content } = useStore()
  const ide = content.filter((c) => c.kind === 'ideation')
  const cp = content.filter((c) => c.kind === 'copy')
  const ready = ide.filter((c) => c.status === IDEA_DONE && !cp.some((x) => x.ideaId === c.id)).length
  const up = cp.filter((c) => c.status !== COPY_DONE && c.date).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 4)
  const active = ide.filter((c) => c.status !== IDEA_DONE).length + cp.filter((c) => c.status !== COPY_DONE).length
  const box = (list: ContentEntry[], div: 'ideation' | 'copy') => (s: string) => ({ k: s, n: list.filter((c) => c.status === s).length, tab: 'content' as Tab, p: { cDiv: div, cStatus: s } })
  return (
    <Fold id="content" title="Content" open note={active ? active + ' active' : 'Nothing active'}>
      {ready > 0 && <Go tab="content" p={{ cDiv: 'ideation', cStatus: IDEA_DONE }} className="nudge"><b>{ready}</b> finalized idea{ready === 1 ? '' : 's'} without copywriting yet →</Go>}
      <div className="sub ov-grp">Ideation</div>
      <Boxes items={ISTAT.map(box(ide, 'ideation'))} />
      <div className="sub ov-grp">Copywriting</div>
      <Boxes items={CSTAT.map(box(cp, 'copy'))} />
      {up.map((c) => {
        const late = c.date < iso(0)
        return (
          <Go key={c.id} tab="content" p={{ cDiv: 'copy', edit: c.id }} className={'item' + (late ? ' o' : '')}>
            <div><div className="t">{c.title || 'Untitled entry'}</div><div className="sub">{[c.client, c.format, c.author].filter(Boolean).join(' · ')}</div></div>
            <div style={{ textAlign: 'right' }}><div className={'num' + (late ? ' late' : '')}>{fmtD(c.date)}{late ? ', late' : ''}</div><CPill s={c.status} /></div>
          </Go>
        )
      })}
    </Fold>
  )
}

/** One service card: a stage strip per service in it, then the work in progress. */
function ServiceFold({ id, title, pipes, L, open, extra }: { id: string; title: string; pipes: Pipe[]; L: Task[]; open?: boolean; extra?: ReactNode }) {
  const mineL = (p: Pipe) => L.filter((t) => t.service === p.service)
  const live = pipes.flatMap((p) => mineL(p).filter((t) => !isDone(t))).sort((a, b) => a.due - b.due)
  return (
    <Fold id={id} title={title} open={open} note={live.length ? live.length + ' active' : 'No projects'}>
      {pipes.map((p) => {
        const l = mineL(p)
        return (
          <div key={p.key}>
            {pipes.length > 1 && <div className="sub ov-grp">{p.name}</div>}
            <Boxes items={p.stages.map(([s, st]) => ({ k: s, n: l.filter((t) => stageOf(t) === s).length, tab: 'tasks' as Tab, p: { fService: p.service, fStatus: st } }))} />
          </div>
        )
      })}
      {extra}
      {live.slice(0, 4).map((t) => <TaskRow key={t.id} t={t} />)}
      {live.length > 4 && <Go tab="tasks" p={{ fService: pipes[0].service, fStatus: 'Open' }} className="ov-more">See all {live.length} →</Go>}
    </Fold>
  )
}

function PipelineView({ L }: { L: Task[] }) {
  const pipe = (k: string) => PIPES.filter((p) => p.key === k)
  const oldAds = L.filter((t) => t.service === 'Google Ads & SEO' && !isDone(t))
  return (
    <>
      <Overall L={L} />
      {!tasksHaveStage && <p className="note ov-hint">Stages below are worked out from each task's status. Once the database update (25_workflow.sql) is run, each task gets its own stage picker.</p>}
      <ContentFold />
      <ServiceFold id="web" title="Website design and development" pipes={pipe('web')} L={L} />
      <ServiceFold id="gfx" title="Graphic design" pipes={pipe('gfx')} L={L} />
      <ServiceFold id="vid" title="Video editing" pipes={pipe('vid')} L={L} open />
      <ServiceFold id="ads" title="SEO, Meta Ads and Google Ads" pipes={PIPES.filter((p) => ['seo', 'meta', 'gads'].includes(p.key))} L={L}
        extra={oldAds.length > 0 && <Go tab="tasks" p={{ fService: 'Google Ads & SEO', fStatus: 'Open' }} className="nudge"><b>{oldAds.length}</b> open task{oldAds.length === 1 ? '' : 's'} still under “Google Ads & SEO”{tasksHaveStage ? ': open each and pick SEO or Google Ads' : ''} →</Go>} />
      <ServiceFold id="anim" title="Animation" pipes={pipe('anim')} L={L} />
      <ServiceFold id="tech" title="Technical graphics" pipes={pipe('tech')} L={L} />
    </>
  )
}

/** Keep the view switch just under the page's title bar (its height changes on phones). */
function useTopHeight() {
  useLayoutEffect(() => {
    const top = document.querySelector<HTMLElement>('header.top')
    if (!top) return
    const put = () => document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px')
    put()
    const ro = new ResizeObserver(put)
    ro.observe(top)
    return () => ro.disconnect()
  }, [])
}

export default function Overview() {
  const { look, allTasks: L, ui, set, PEOPLE, me } = useStore()
  const mine = ui.viewer !== 'Owner'
  const people = Object.keys(PEOPLE)
  const tab: OvTab = mine && ui.ovTab === 'team' ? 'today' : ui.ovTab
  const tabs: Array<[OvTab, string]> = [['today', 'Today'], ['planner', 'Planner'], ['pipeline', 'Pipeline']]
  if (!mine) tabs.push(['team', 'Team'])
  useTopHeight()
  const pick = (v: OvTab) => {
    if (v === tab) return
    set({ ovTab: v }, true)
    // If you had scrolled down, start the new view at its top (just under the switch).
    const mark = document.querySelector<HTMLElement>('.ov-mark')
    const topH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--top-h')) || 84
    if (mark) { const y = mark.getBoundingClientRect().top + window.scrollY - topH; if (window.scrollY > y) window.scrollTo({ top: y }) }
  }
  return (
    <MotionConfig reducedMotion="user">
      <Head L={L} mine={mine} />
      <div className="ov-mark" aria-hidden="true" />
      <div className="ov-tabs"><Seg label="Overview view" value={tab} options={tabs} onChange={pick} /></div>
      <motion.div {...rise.wrap} key={ui.anim + tab} className="ov-pane">
        {tab === 'today' && <>
          <PhoneAppNudge />
          <CalendarNudge />
          <div className="grid ov-two">
            <Attention L={L} />
            <Today L={L} />
          </div>
          {(me.is_owner || look) && <WhoIsIn />}
          <RecentComments L={L} />
        </>}
        {tab === 'planner' && <>
          <div className="ov-sec"><h3>This week</h3></div>
          <div className="grid ov-two">
            <CarryOver L={L} />
            <Deadlines L={L} />
            <ReadyToPlan />
          </div>
          <Results L={L} mine={mine} />
        </>}
        {tab === 'pipeline' && <PipelineView L={L} />}
        {tab === 'team' && <>
          {(me.is_owner || look) && <WhoIsIn />}
          <motion.div {...rise.item} className="tl-wrap"><TeamLoad L={L} people={people} /></motion.div>
        </>}
      </motion.div>
    </MotionConfig>
  )
}
