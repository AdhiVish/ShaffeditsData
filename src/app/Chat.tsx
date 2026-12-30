// The chat box: a round button in the corner that answers questions from the tracker's own data.
// The answers are worked out in the browser (chatAnswers.ts): no AI service, no key, nothing sent out.
// It reads with the signed-in person's own access and is kept only until the page is reloaded.
import { AnimatePresence, motion } from 'motion/react'
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react'
import * as api from '../supa'
import '../styles/chat.css'
import { clock, hm, summarize } from './attendanceData'
import { answer, attendanceDays, type Ask, type Contact, type World } from './chatAnswers'
import { listClients } from './clientData'
import { IconChat } from './icons'
import { listLeads } from './leadData'
import { COPY_DONE, IDEA_DONE, iso, isDone, isLate, isoToOff, now, shownStatus, tsToOff } from './lib'
import { canSeeProposals, listProposals } from './proposalData'
import { useStore, type Store } from './store'

interface Msg { mine: boolean; text: string }
type Lists = Pick<World, 'meetings' | 'leave' | 'days' | 'clients' | 'leads' | 'offers'>
const ASK = ['What is due today?', 'Which tasks are late?', 'Meetings this week', 'Who is on leave?']

/** The lists the app does not keep loaded. One that fails is marked, so the chat never takes it for "nothing there". */
async function loadLists({ me, names }: Store): Promise<Lists> {
  const people = await api.meetingPeople().catch(() => [])
  const nameOf = (id: string) => (id === me.id ? me.full_name : people?.find((p) => p.id === id)?.full_name || names.nameById[id] || 'the Founder')
  const safe = <T,>(p: Promise<T>) => p.catch(() => 'failed' as const)
  const sees = canSeeProposals(me)
  const contact = (c: Omit<Contact, 'services' | 'notes' | 'contact' | 'money' | 'date' | 'status' | 'source' | 'added'> & { contact_person: string; services: string[]; notes: string }, status: string, money: number | null, date: string | null, source = '', added: string | null = null): Contact =>
    ({ name: c.name, status, contact: c.contact_person, phone: c.phone, email: c.email, instagram: c.instagram, website: c.website, location: c.location, services: c.services, money, date: date ? isoToOff(date) : null, notes: c.notes, source, added: added ? tsToOff(added) : null })
  const [meetings, leave, days, clients, leads, offers] = await Promise.all([
    safe(api.listMeetings().then((l) => l.map((m) => ({ title: m.title, people: m.attendees.map(nameOf), day: tsToOff(m.starts_at), time: clock(m.starts_at), agenda: m.agenda || '' })))),
    safe(api.listLeave().then((l) => l.map((x) => ({ person: nameOf(x.user_id), type: x.leave_type, from: isoToOff(x.start_date), to: isoToOff(x.end_date), status: x.status })))),
    safe(api.listAttendance(iso(-attendanceDays), iso(0)).then((r) => summarize(r.rows, r.statuses).map((d) => ({ person: nameOf(d.userId), day: isoToOff(d.day), in: clock(d.firstIn), out: d.lastOut ? clock(d.lastOut) : '', worked: hm(d.worked), now: d.open ? d.current || 'Working' : '' })).sort((a, b) => b.day - a.day))),
    sees ? safe(listClients().then((l) => l.filter((c) => !c.hidden).map((c) => contact(c, c.status, c.monthly_fee, c.start_date)))) : null,
    sees ? safe(listLeads().then((l) => l.map((c) => contact(c, c.stage, c.budget, c.follow_up, c.source, c.created_at)))) : null,
    sees ? safe(listProposals().then((l) => l.map((p) => ({ client: p.client, updated: tsToOff(p.updated_at) })))) : null,
  ])
  return { meetings, leave, days, clients, leads, offers }
}

/** Tasks, ideas and copy as they are on the screen right now, with the lists above. */
function worldOf({ me, full, look, names, allTasks: tasks, content }: Store, lists: Lists): World {
  return {
    ...lists, today: now, me: me.full_name, allTasks: full, allDays: me.is_owner || look,
    team: Object.entries(names.idByName).map(([name, id]) => ({ name, role: names.roleById[id] || '' })).sort((a, b) => a.name.localeCompare(b.name)),
    work: [
      ...tasks.map((t) => ({ kind: 'task' as const, type: t.service, title: t.title, client: t.client, people: t.owners, roles: t.roles, status: shownStatus(t), due: t.due, time: t.time, done: isDone(t), doneOn: t.done, late: isLate(t), notes: t.notes })),
      ...content.map((c) => {
        const done = c.status === IDEA_DONE || c.status === COPY_DONE, due = c.date ? isoToOff(c.date) : null
        return { kind: 'content' as const, type: c.kind === 'copy' ? 'Copy' : 'Idea', title: c.title, client: c.client, people: c.author ? [c.author] : [], roles: [], status: c.status, due, time: '', done, doneOn: null, late: !done && due !== null && due < 0, notes: c.body }
      }),
    ],
  }
}

/** Shows **bold**; everything else stays plain text, so nothing typed in the tracker can add links or code to the page. */
const rich = (s: string): ReactNode => s.split(/\*\*([^*\n]+)\*\*/g).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : <Fragment key={i}>{x}</Fragment>))

export default function Chat({ hidden }: { hidden: boolean }) {
  const store = useStore()
  const latest = useRef(store)
  latest.current = store
  const [open, setOpen] = useState(false)
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const before = useRef<Ask | null>(null)
  const lists = useRef<{ at: number; get: Promise<Lists> } | null>(null)
  const turn = useRef(0)
  const log = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLInputElement>(null)
  const fab = useRef<HTMLButtonElement>(null)

  // Fresh when the chat opens, then again at most once a minute.
  function fresh() {
    if (!lists.current || Date.now() - lists.current.at > 60000) lists.current = { at: Date.now(), get: loadLists(latest.current) }
    return lists.current.get
  }
  useEffect(() => { if (open) { fresh(); box.current?.focus() } }, [open])
  useEffect(() => { const el = log.current; if (el) el.scrollTop = el.scrollHeight }, [msgs, busy, open])

  function close() { setOpen(false); setTimeout(() => fab.current?.focus(), 0) }
  function clear() { turn.current++; before.current = null; setBusy(false); setMsgs([]); box.current?.focus() }

  async function send(q: string) {
    q = q.trim()
    if (!q || busy) return
    const mine = ++turn.current
    setText(''); setBusy(true)
    setMsgs((l) => [...l, { mine: true, text: q }])
    let out: string
    try {
      const data = await fresh()
      if (mine !== turn.current) return
      if (Object.values(data).includes('failed')) lists.current = null // try again on the next question
      const r = answer(worldOf(latest.current, data), q, before.current)
      before.current = r.ask
      out = r.text
    } catch (e) {
      console.error(e)
      out = 'Something went wrong while looking that up. Please ask again.'
    }
    if (mine !== turn.current) return
    setBusy(false)
    setMsgs((l) => [...l, { mine: false, text: out }])
  }

  return (
    <>
      {!open && !hidden && <button ref={fab} className="chat-fab" aria-label="Ask the assistant" title="Ask the assistant" onClick={() => setOpen(true)}><IconChat /></button>}
      <AnimatePresence>
        {open && (
          <motion.section className="chat" role="dialog" aria-label="Assistant" onKeyDown={(e) => { if (e.key === 'Escape') close() }}
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 24 }} transition={{ duration: 0.18 }}>
            <header className="chat-head">
              <span className="chat-ic"><IconChat /></span>
              <div><h2>Assistant</h2><p>Answers only from this tracker</p></div>
              {msgs.length > 0 && <button className="chat-new" onClick={clear}>New chat</button>}
              <button className="chat-x" aria-label="Close chat" onClick={close}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
            </header>
            <div className="chat-log" ref={log} role="log" aria-live="polite">
              {!msgs.length && (
                <div className="chat-hi">
                  <p><b>Hi {store.me.full_name.split(' ')[0]}.</b> Ask about {canSeeProposals(store.me) ? 'tasks, clients, leads, meetings, leave or attendance' : 'your tasks, meetings, leave or attendance'}.</p>
                  {ASK.map((q) => <button key={q} onClick={() => send(q)}>{q}</button>)}
                </div>
              )}
              {msgs.map((m, i) => <div key={i} className={'chat-m ' + (m.mine ? 'mine' : 'ai')}><div className="chat-t">{m.mine ? m.text : rich(m.text)}</div></div>)}
              {busy && <div className="chat-m ai"><div className="chat-dots" aria-label="Looking it up"><i /><i /><i /></div></div>}
            </div>
            <form className="chat-form" onSubmit={(e) => { e.preventDefault(); send(text) }}>
              <input ref={box} maxLength={300} value={text} placeholder="Ask a question" aria-label="Your question" autoComplete="off" onChange={(e) => setText(e.target.value)} />
              <button type="submit" disabled={busy || !text.trim()}>Send</button>
            </form>
          </motion.section>
        )}
      </AnimatePresence>
    </>
  )
}
