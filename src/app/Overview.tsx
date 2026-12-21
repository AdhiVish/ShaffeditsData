// Overview: greeting, headline numbers, pipeline and panels that drill into lists.
import { motion, MotionConfig } from 'motion/react'
import '../styles/insights.css'
import { useState, type ReactNode } from 'react'
import type { Task } from '../types'
import { CPill, Empty, Go } from './bits'
import { AreaChart, buckets, Delta, downloadCsv, inPeriod, Num, PERIODS, Progress, rise, Seg, series, Spark, Words, type Period } from './charts'
import { ago, CSTAT, fmtD, iso, ISTAT, isDone, isLate, now, SERV, STAT, stats } from './lib'
import type { Tab } from './nav'
import { WhoIsIn } from './PunchCard'
import { CalendarNudge } from './CalendarConnect'
import { PhoneAppNudge } from './PhoneApp'
import { useClients, useStore, type GoParams } from './store'
import TeamLoad from './TeamLoad'

const LINES = ['Small steps, shipped daily.', 'Make something people remember.', 'Clear status, calm team.', 'Ship it, then celebrate it.', 'Good work deserves a good finish.']
const PKEY = 'shaff-ov-period'
const readPeriod = (): Period => { const v = +(localStorage.getItem(PKEY) || 30); return v === 7 || v === 90 ? v : 30 }

/** Greeting, what needs you today, period switch and Export. */
function Head({ L, mine, period, setPeriod }: { L: Task[]; mine: boolean; period: Period; setPeriod: (p: Period) => void }) {
  const { ui, ownerName, leavePending, me, content } = useStore()
  const hr = new Date().getHours()
  const g = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'
  const s = stats(L)
  const today = L.filter((t) => !isDone(t) && t.due === 0).length
  const cToday = content.filter((c) => c.kind === 'copy' && c.date === iso(0) && c.status !== 'Sent to client').length
  const leave = me.is_owner ? leavePending : 0
  const n = s.late + today + (mine ? 0 : s.ready) + leave + cToday
  const date = now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
  const exp = () => downloadCsv('shaff-tasks-' + iso(0) + '.csv', ['Task', 'Client', 'Service', 'Assigned to', 'Status', 'Due', 'Shared on', 'Added on'],
    L.map((t) => [t.title, t.client, t.service, t.owner || t.role, t.status, iso(t.due), t.done === null ? '' : iso(t.done), iso(t.created)]))
  return (
    <section className="ovh">
      <div className="ovh-l">
        <h2><Words text={g + ','} /> <span><Words text={mine ? ui.viewer : ownerName} /></span></h2>
        <p className="ovh-d">{date} · {n ? <><b className="num">{n}</b> thing{n === 1 ? '' : 's'} need{n === 1 ? 's' : ''} you today</> : 'Nothing needs you today. ' + LINES[now.getDate() % LINES.length]}</p>
        <div className="chips">
          {s.late > 0 && <Go tab="tasks" p={{ fStatus: 'Overdue' }} className="chip c-red">{s.late} overdue</Go>}
          {today > 0 && <Go tab="tasks" p={{ fStatus: 'Due today' }} className="chip c-blue">{today} due today</Go>}
          {!mine && s.ready > 0 && <Go tab="tasks" p={{ fStatus: 'Approved' }} className="chip c-lime">{s.ready} ready to share</Go>}
          {leave > 0 && <Go tab="attendance" p={{ attSub: 'requests' }} className="chip c-lime">{leave} leave request{leave === 1 ? '' : 's'}</Go>}
          {cToday > 0 && <Go tab="content" p={{ cDiv: 'copy' }} className="chip c-blue">{cToday} post{cToday === 1 ? '' : 's'} due today</Go>}
        </div>
      </div>
      <div className="ovh-r">
        <Seg label="Period" value={period} options={PERIODS} onChange={setPeriod} />
        <button type="button" className="exp" onClick={exp} disabled={!L.length} title="Download these tasks as a spreadsheet (CSV)">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14" /></svg>
          Export
        </button>
      </div>
    </section>
  )
}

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
    ['Posts due today', posts.filter((c) => c.status !== 'Sent to client').length, 'content', { cDiv: 'copy' }],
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

function Attention({ L }: { L: Task[] }) {
  const l = L.filter((t) => isLate(t) || t.status === 'Approved').sort((a, b) => a.due - b.due).slice(0, 8)
  if (!l.length) return <Empty>Nothing needs attention right now.</Empty>
  return <>{l.map((t) => {
    const late = isLate(t)
    return (
      <Go key={t.id} tab="tasks" p={{ open: t.id }} className={'item ' + (late ? 'o' : 'r')}>
        <div><div className="t">{t.title || 'Untitled task'}</div><div className="sub">{t.client} · {t.owner}</div></div>
        <div style={{ textAlign: 'right' }}>
          {late ? <><span className="late">{-t.due}d overdue</span><div className="sub">{t.status}</div></> : <span className="tag st3">Ready to share</span>}
        </div>
      </Go>
    )
  })}</>
}

/** Rows for By service / By client / Team load. */
function Rows({ list, all, field, load }: { list: string[]; all: Task[]; field: 'service' | 'client' | 'owner'; load: boolean }) {
  const key = load ? 'fPerson' : field === 'service' ? 'fService' : 'fClient'
  const rows = list.map((v) => {
    const l = all.filter((t) => t[field] === v)
    if (!l.length) return null
    const q = stats(l)
    const base: GoParams = { [key]: v }
    return (
      <div className="row" key={v}>
        <Go tab="tasks" p={base}>{v}</Go>
        <div className={'meter' + (load ? ' load' : '')}><b style={{ width: (load ? Math.min(100, q.open / 6 * 100) : q.done / q.total * 100) + '%' }} /></div>
        <span className="sub num">
          {load ? <Go tab="tasks" p={{ ...base, fStatus: 'Open' }}>{q.open} open</Go> : <Go tab="tasks" p={{ ...base, fStatus: 'Shared with client' }}>{q.done}/{q.total}</Go>}
          {q.late > 0 && <> · <Go tab="tasks" p={{ ...base, fStatus: 'Overdue' }} className="go late">{q.late} late</Go></>}
        </span>
      </div>
    )
  }).filter(Boolean)
  return rows.length ? <>{rows}</> : null
}

function Panel({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return <motion.section {...rise.item} className={'panel' + (wide ? ' wide' : '')}><h2>{title}</h2>{children}</motion.section>
}


function Pipeline({ L }: { L: Task[] }) {
  const counts = STAT.map((x) => L.filter((t) => t.status === x).length)
  return (
    <Panel title="Pipeline" wide>
      <div className="stack" role="group" aria-label="Tasks by status">
        {counts.map((c, i) => c ? <Go key={i} tab="tasks" p={{ fStatus: STAT[i] }} className="" style={{ flex: c, background: 'var(--s' + i + ')' }} aria-label={STAT[i] + ': ' + c} title={STAT[i] + ': ' + c}>{''}</Go> : null)}
      </div>
      <div className="legend">
        {STAT.map((x, i) => <Go key={x} tab="tasks" p={{ fStatus: x }}><i style={{ background: 'var(--s' + i + ')' }} />{x} <b className="num">{counts[i]}</b></Go>)}
      </div>
    </Panel>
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

function ContentPipeline() {
  const { content } = useStore()
  const ide = content.filter((c) => c.kind === 'ideation')
  const cp = content.filter((c) => c.kind === 'copy')
  const ready = ide.filter((c) => c.status === 'Finalized').length
  const up = cp.filter((c) => c.status !== 'Sent to client' && c.date).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 4)
  const leg = (arr: string[], list: typeof content, div: 'ideation' | 'copy') => (
    <div className="legend" style={{ margin: '6px 0 10px' }}>
      {arr.map((x, i) => <Go key={x} tab="content" p={{ cDiv: div, cStatus: x }}><i style={{ background: 'var(--s' + i + ')' }} />{x} <b className="num">{list.filter((c) => c.status === x).length}</b></Go>)}
    </div>
  )
  return (
    <Panel title="Content pipeline">
      {ready > 0 && <Go tab="content" p={{ cDiv: 'ideation', cStatus: 'Finalized' }} className="nudge"><b>{ready}</b> finalized idea{ready === 1 ? '' : 's'} waiting to move to copywriting →</Go>}
      <div className="sub"><b>Ideation</b></div>{leg(ISTAT, ide, 'ideation')}
      <div className="sub"><b>Copywriting</b></div>{leg(CSTAT, cp, 'copy')}
      {up.length ? up.map((c) => (
        <Go key={c.id} tab="content" p={{ cDiv: 'copy', edit: c.id }} className="item">
          <div><div className="t">{c.title || 'Untitled entry'}</div><div className="sub">{c.client} · {c.format} · {c.author}</div></div>
          <div style={{ textAlign: 'right' }}><div className="num">{fmtD(c.date)}</div><CPill s={c.status} /></div>
        </Go>
      )) : <Empty>No upcoming copy.</Empty>}
    </Panel>
  )
}

export default function Overview() {
  const { tasks: L, ui, PEOPLE, me } = useStore()
  const clients = useClients()
  const mine = ui.viewer !== 'Owner'
  const people = Object.keys(PEOPLE)
  const [period, setP] = useState<Period>(readPeriod)
  const setPeriod = (p: Period) => { setP(p); try { localStorage.setItem(PKEY, String(p)) } catch { /* private mode */ } }
  return (
    <MotionConfig reducedMotion="user">
      <Head L={L} mine={mine} period={period} setPeriod={setPeriod} />
      <PhoneAppNudge />
      <CalendarNudge />
      {me.is_owner && <WhoIsIn />}
      <motion.div {...rise.wrap} key={ui.anim}>
        <Kpis L={L} period={period} />
        <div className="ov-main">
          <Trend L={L} period={period} />
          <Today L={L} />
        </div>
        <motion.div className="grid" variants={rise.wrap.variants}>
          <Pipeline L={L} />
          <Panel title="Needs attention"><Attention L={L} /></Panel>
          <Panel title="By service"><Rows list={SERV} all={L} field="service" load={false} />{!L.length && <Empty>No tasks yet.</Empty>}</Panel>
          <RecentComments L={L} />
          <ContentPipeline />
          {!mine && <>
            <Panel title="By client">{clients.length && L.some((t) => t.client) ? <Rows list={clients} all={L} field="client" load={false} /> : <Empty>Clients appear here once tasks have a client.</Empty>}</Panel>
            <motion.div {...rise.item} className="tl-wrap"><TeamLoad L={L} people={people} /></motion.div>
          </>}
        </motion.div>
      </motion.div>
    </MotionConfig>
  )
}
