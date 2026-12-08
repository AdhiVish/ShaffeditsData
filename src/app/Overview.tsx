// Overview: greeting, headline numbers, pipeline and panels that drill into lists.
import type { ReactNode } from 'react'
import type { Task } from '../types'
import { CountUp, CPill, Empty, Go } from './bits'
import { ago, CAD, CSTAT, fmtD, ISTAT, isDone, isLate, now, SERV, STAT, stats } from './lib'
import { PunchCard, WhoIsIn } from './PunchCard'
import { useClients, useStore, type GoParams } from './store'

const LINES = ['Small steps, shipped daily.', 'Make something people remember.', 'Clear status, calm team.', 'Ship it, then celebrate it.', 'Good work deserves a good finish.']

function Hero({ L, mine }: { L: Task[]; mine: boolean }) {
  const { ui, ownerName } = useStore()
  const s = stats(L)
  const hr = now.getHours()
  const g = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening'
  const today = L.filter((t) => !isDone(t) && t.due === 0).length
  const wk = L.filter((t) => isDone(t) && (t.done ?? -99) >= -6).length
  let msg: ReactNode
  if (!s.total) msg = mine ? 'No tasks assigned to you yet.' : 'No tasks yet. Add the first one in the Tasks tab.'
  else if (mine) msg = s.open ? <>You have <b>{s.open}</b> open task{s.open === 1 ? '' : 's'}{s.late ? <>, <b>{s.late}</b> overdue</> : ''}.</> : 'You are all caught up. Enjoy it.'
  else msg = s.late ? <><b>{s.late}</b> overdue and <b>{s.ready}</b> ready to share with clients.</> : <>Everything is on schedule. <b>{s.ready}</b> ready to share.</>
  return (
    <section className="hero">
      <h2>{g}, <span>{mine ? ui.viewer : ownerName}</span></h2>
      <p>{msg} {LINES[now.getDate() % LINES.length]}</p>
      <div className="chips">
        <Go tab="tasks" p={{ fStatus: 'Shared this week' }} className="chip c-lime">{wk} shared this week</Go>
        <Go tab="tasks" p={{ fStatus: 'Due today' }} className="chip c-blue">{today} due today</Go>
        {s.late > 0 && <Go tab="tasks" p={{ fStatus: 'Overdue' }} className="chip c-red">{s.late} overdue</Go>}
      </div>
    </section>
  )
}

function Tile({ k, n, suf = '', s, c, p }: { k: string; n: number; suf?: string; s: string; c: string; p: GoParams }) {
  return (
    <Go tab="tasks" p={p} className={'tile ' + c}>
      <div className="k">{k}</div>
      <div className="v num"><CountUp n={n} suf={suf} /></div>
      <div className="s">{s}</div>
    </Go>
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
  return <section className={'panel' + (wide ? ' wide' : '')}><h2>{title}</h2>{children}</section>
}

function CadencePanel({ L }: { L: Task[] }) {
  return (
    <Panel title="Shared with client by cadence" wide>
      <div className="cad">{CAD.map((c) => {
        const q = stats(L.filter((t) => t.cadence === c))
        return (
          <Go key={c} tab="tasks" p={{ fStatus: 'Shared with client', fCad: c }} className="go cadc" aria-label={c + ': ' + q.done + ' of ' + q.total + ' shared'}>
            <span className="ck">{c}</span>
            <b className="num">{q.done}<small> / {q.total}</small></b>
            <span className="sub">{q.total ? (q.ontime === null ? 'None shared yet' : q.ontime + '% on time') : 'No ' + c.toLowerCase() + ' tasks'}</span>
          </Go>
        )
      })}</div>
    </Panel>
  )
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
  const s = stats(L)
  const mine = ui.viewer !== 'Owner'
  const people = Object.keys(PEOPLE)
  return (
    <>
      <Hero L={L} mine={mine} />
      {me.is_owner ? <WhoIsIn /> : <PunchCard />}
      <div className="tiles">
        <Tile k="Open work" n={s.open} s={s.inprog + ' in progress'} c="t-lime" p={{ fStatus: 'Open' }} />
        <Tile k="Overdue" n={s.late} s={s.late ? 'Needs a nudge today' : 'All on schedule'} c={'t-white' + (s.late ? ' bad' : '')} p={{ fStatus: 'Overdue' }} />
        <Tile k="Approved, not shared" n={s.ready} s={s.ready ? 'Waiting to go to client' : 'Nothing waiting'} c="t-blue" p={{ fStatus: 'Approved' }} />
        <Tile k="Shared with client" n={s.done} suf={' / ' + s.total} s={s.ontime === null ? '' : s.ontime + '% shared on time'} c="t-white" p={{ fStatus: 'Shared with client' }} />
      </div>
      <div className="grid">
        <CadencePanel L={L} />
        <Pipeline L={L} />
        <Panel title="Needs attention"><Attention L={L} /></Panel>
        <Panel title="By service"><Rows list={SERV} all={L} field="service" load={false} />{!L.length && <Empty>No tasks yet.</Empty>}</Panel>
        <RecentComments L={L} />
        <ContentPipeline />
        {!mine && <>
          <Panel title="By client">{clients.length && L.some((t) => t.client) ? <Rows list={clients} all={L} field="client" load={false} /> : <Empty>Clients appear here once tasks have a client.</Empty>}</Panel>
          <Panel title="Team load">{people.length && L.some((t) => people.includes(t.owner)) ? <Rows list={people} all={L} field="owner" load /> : <Empty>{people.length ? 'No work assigned yet.' : 'No approved team members yet. Approve sign-ups in the Team tab.'}</Empty>}</Panel>
        </>}
      </div>
    </>
  )
}
