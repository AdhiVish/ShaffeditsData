// Meetings: full access, the coordinator and anyone in meeting_makers set them up; they go to Google Calendar
// as invites (with a Google Meet link) for everyone attending.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import * as api from '../supa'
import type { MeetingPerson, MeetingRow } from '../supa'
import { burstAt, toast } from './lib'
import { useStore } from './store'
import { fmtTime, REMINDERS } from './Tasks'

const pad = (n: number) => String(n).padStart(2, '0')
/** India time pieces of an ISO timestamp. */
function parts(isoTs: string) {
  const d = new Date(isoTs)
  return { date: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()), time: pad(d.getHours()) + ':' + pad(d.getMinutes()) }
}
const toIso = (date: string, time: string) => new Date(date + 'T' + time + ':00+05:30').toISOString()
const addMin = (time: string, m: number) => { const [h, mm] = time.split(':').map(Number); const t = Math.min(23 * 60 + 59, h * 60 + mm + m); return pad(Math.floor(t / 60)) + ':' + pad(t % 60) }

function useMeetings() {
  const [rows, setRows] = useState<MeetingRow[] | null>(null)
  const [err, setErr] = useState('')
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let live = true
    api.listMeetings().then((r) => { if (live) { setRows(r); setErr('') } })
      .catch((e) => { if (live) setErr(/meetings|schema cache|does not exist/i.test(String(e?.message)) ? 'setup' : 'load') })
    return () => { live = false }
  }, [tick])
  return { rows, err, reload: () => setTick((t) => t + 1) }
}

const FOUNDER_NAME = 'Shafeeq'
/** The team plus the Founder. Before 35_meeting_people.sql is run: the names the tracker already has. */
function usePeople(): MeetingPerson[] {
  const { me, names, members } = useStore()
  const [list, setList] = useState<MeetingPerson[] | null>(null)
  useEffect(() => {
    let live = true
    api.meetingPeople().then((r) => { if (live) setList(r) }).catch(() => { /* keep the names we have */ })
    return () => { live = false }
  }, [])
  return useMemo(() => {
    const l = [...(list || Object.entries(names.idByName).map(([full_name, id]) => ({ id, full_name, role_title: names.roleById[id] || '', founder: false })))]
    if (!list) members.filter((m) => m.is_owner && m.status === 'approved' && api.isCalendarOwner(m)).forEach((m) => l.push({ id: m.id, full_name: m.full_name, role_title: m.role_title, founder: true }))
    if (!l.some((p) => p.id === me.id)) l.push({ id: me.id, full_name: me.full_name, role_title: me.role_title, founder: api.isCalendarOwner(me) })
    // The Founder's account carries the company's name; in meetings he goes by his own.
    return l.map((p) => (p.founder ? { ...p, full_name: FOUNDER_NAME } : p)).sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : +b.founder - +a.founder || a.full_name.localeCompare(b.full_name)))
  }, [list, names, members, me])
}

/** Send to Google Calendar and say what happened. */
async function pushToCalendar(id: number, attendees: number, organiserConnected: boolean, el?: HTMLElement) {
  if (!organiserConnected) { toast('Saved. Connect your Google Calendar (account menu) to send invites and get a Meet link.'); return }
  try {
    const r = await api.gcalSync('meeting', id)
    if (r.ok) { toast('Added to Google Calendar' + (attendees ? ' and invites sent to ' + attendees + (attendees === 1 ? ' person' : ' people') : '') + (r.meet ? '. Meet link ready.' : '.')); if (el) burstAt(el) }
    else toast('Saved, but Google Calendar said no: ' + (r.results?.[0]?.detail || r.results?.[0]?.reason || 'unknown') + '.')
  } catch (e) { toast('Saved, but could not reach Google Calendar: ' + (e as Error).message) }
}

function MeetingForm({ m, people, onDone }: { m?: MeetingRow; people: MeetingPerson[]; onDone: (changed: boolean) => void }) {
  const { me, cal } = useStore()
  const now = new Date(); now.setMinutes(now.getMinutes() < 30 ? 30 : 60, 0, 0)
  const start0 = m ? parts(m.starts_at) : parts(now.toISOString())
  const end0 = m ? parts(m.ends_at).time : addMin(start0.time, 30)
  const [title, setTitle] = useState(m?.title || '')
  const [date, setDate] = useState(start0.date)
  const [start, setStart] = useState(start0.time)
  const [end, setEnd] = useState(end0)
  const [who, setWho] = useState<string[]>(m?.attendees || [me.id])
  const [meet, setMeet] = useState(m ? m.with_meet : true)
  const [rem, setRem] = useState(m?.reminder_minutes ?? 10)
  const [agenda, setAgenda] = useState(m?.agenda || '')
  const [busy, setBusy] = useState(false)
  const toggle = (id: string) => setWho((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]))

  async function save(el: HTMLElement) {
    if (!title.trim()) { toast('Give the meeting a title.'); return }
    if (end <= start) { toast('The meeting has to end after it starts.'); return }
    if (!who.some((x) => x !== me.id)) { toast('Pick at least one person to invite.'); return }
    setBusy(true)
    const input: api.MeetingInput = { title: title.trim(), agenda, starts_at: toIso(date, start), ends_at: toIso(date, end), attendees: who.includes(me.id) ? who : [me.id, ...who], with_meet: meet, reminder_minutes: rem }
    try {
      const id = m ? (await api.updateMeeting(m.id, input), m.id) : (await api.createMeeting(input)).id
      await pushToCalendar(id, input.attendees.filter((x) => x !== me.id).length, cal.connected, el)
      onDone(true)
    } catch { toast('Could not save the meeting. Check your connection and try again.') } finally { setBusy(false) }
  }

  return (
    <div className="editor meet-form">
      <label>Meeting<input className="ttl" value={title} placeholder="e.g. Weekly content review" onChange={(e) => setTitle(e.target.value)} /></label>
      <div className="fields">
        <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Starts<input type="time" value={start} onChange={(e) => { const d = e.target.value; setStart(d); if (end <= d) setEnd(addMin(d, 30)) }} /></label>
        <label>Ends<input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        <label>Reminder<select value={rem} onChange={(e) => setRem(+e.target.value)}>{REMINDERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </div>
      <div className="meet-who">
        <b>Who is coming</b>
        <div className="who-chips">
          {people.map((p) => (
            <button type="button" key={p.id} className={'who' + (who.includes(p.id) ? ' on' : '')} aria-pressed={who.includes(p.id)} onClick={() => p.id !== me.id && toggle(p.id)} disabled={p.id === me.id}>
              <span className="act-av">{p.full_name.charAt(0).toUpperCase()}</span>{p.id === me.id ? 'You (organiser)' : p.full_name}{p.founder && p.id !== me.id && <em>Founder</em>}
              {cal.ready && p.id !== me.id && !cal.ids.includes(p.id) && <i title="Has not connected Google Calendar. They still get the email invite.">✉</i>}
            </button>
          ))}
        </div>
      </div>
      <label className="meet-toggle"><input type="checkbox" checked={meet} onChange={(e) => setMeet(e.target.checked)} /> <span><b>Add a Google Meet link</b><span className="sub">Turn off for meetings in person.</span></span></label>
      <label>Agenda<textarea value={agenda} placeholder="What will you cover? Links to review?" onChange={(e) => setAgenda(e.target.value)} /></label>
      {cal.ready && !cal.connected && <p className="cal-note">Connect your Google Calendar first (account menu) so invites go out and a Meet link is created.</p>}
      <div className="confirm-bar">
        <button className="btn ghost" disabled={busy} onClick={() => onDone(false)}>Cancel</button>
        <button className="btn cb-go" disabled={busy} onClick={(e) => save(e.currentTarget)}>{busy ? 'Sending…' : m ? 'Save & update invites' : 'Schedule & invite'}</button>
      </div>
    </div>
  )
}

export default function Meetings() {
  const { me, assigner, full, names, cal } = useStore()
  const [allowed, setAllowed] = useState(false)
  useEffect(() => {
    if (assigner) return
    let live = true
    api.canMakeMeetings().then((ok) => { if (live) setAllowed(ok) }).catch(() => { /* stays hidden */ })
    return () => { live = false }
  }, [assigner, me.id])
  const maker = assigner || allowed
  const { rows, err, reload } = useMeetings()
  const [edit, setEdit] = useState<MeetingRow | 'new' | null>(null)
  const [past, setPast] = useState(false)
  const [delArm, setDelArm] = useState(0)
  const people = usePeople()
  const nameOf = (id: string) => people.find((p) => p.id === id)?.full_name || names.nameById[id] || 'the Founder'
  // Keeps "On now" and the time left right while the page stays open.
  const [, tick] = useState(0)
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 30e3); return () => clearInterval(t) }, [])
  const [sending, setSending] = useState(0)
  async function resend(m: MeetingRow) {
    setSending(m.id)
    await pushToCalendar(m.id, m.attendees.filter((x) => x !== me.id).length, cal.connected)
    setSending(0); reload()
  }
  if (err === 'setup') return <section className="panel"><h2>Meetings are not switched on yet</h2><p className="sub">Run <b>supabase/09_calendar.sql</b> in the Supabase SQL Editor.</p></section>
  if (edit) return <MeetingForm m={edit === 'new' ? undefined : edit} people={people} onDone={(ch) => { setEdit(null); if (ch) reload(); window.scrollTo(0, 0) }} />

  const nowIso = new Date(Date.now() - 60 * 60e3).toISOString()
  const list = (rows || []).filter((m) => (past ? m.ends_at < nowIso : m.ends_at >= nowIso))
  list.sort((a, b) => (past ? -1 : 1) * (Date.parse(a.starts_at) - Date.parse(b.starts_at)))

  async function del(m: MeetingRow) {
    if (delArm !== m.id) { setDelArm(m.id); setTimeout(() => setDelArm(0), 4000); return }
    try { await api.deleteMeeting(m.id); api.gcalSync('meeting', m.id).catch(() => {}); toast('Meeting cancelled. Invites withdrawn.'); reload() } catch { toast('Could not cancel it. Try again.') }
  }

  // Whole days from today, for the headings.
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const dayName = (d: Date) => {
    const n = Math.round((midnight(d) - midnight(new Date())) / 864e5)
    const full = d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
    return n === 0 ? ['Today', full] : n === 1 ? ['Tomorrow', full] : n === -1 ? ['Yesterday', full] : [d.toLocaleDateString('en-IN', { weekday: 'long' }), d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })]
  }
  const span = (min: number) => (min < 60 ? min + ' min' : Math.floor(min / 60) + ' hr' + (min % 60 ? ' ' + (min % 60) + ' min' : ''))
  const days: Array<[string, MeetingRow[]]> = []
  list.forEach((m) => { const k = new Date(m.starts_at).toDateString(); const last = days[days.length - 1]; if (last && last[0] === k) last[1].push(m); else days.push([k, [m]]) })

  const card = (m: MeetingRow) => {
    const s = new Date(m.starts_at), e = new Date(m.ends_at), now = Date.now()
    const mine = m.created_by === me.id || full
    const on = now >= s.getTime() && now <= e.getTime(), soon = !on && s.getTime() > now && s.getTime() - now <= 60 * 60e3
    const toGo = Math.max(1, Math.round(((on ? e : s).getTime() - now) / 60e3))
    const unsent = m.created_by === me.id && m.with_meet && !m.meet_link && !past
    const who = m.attendees.map((id) => (id === me.id ? 'You' : nameOf(id).split(' ')[0])).join(', ')
    return (
      <motion.article layout key={m.id} className={'mtg' + (on ? ' mtg-on' : '') + (past ? ' mtg-past' : '')} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 30 }}>
        <div className="mtg-time"><b>{fmtTime(parts(m.starts_at).time)}</b><span>to {fmtTime(parts(m.ends_at).time)}</span></div>
        <div className="mtg-main">
          <div className="mtg-top"><h3>{m.title}</h3>{on ? <span className="mtg-tag"><i />On now, {span(toGo)} left</span> : soon ? <span className="mtg-tag soon">Starts in {span(toGo)}</span> : null}</div>
          <div className="mtg-people">
            <span className="mtg-avs" aria-hidden="true">{m.attendees.slice(0, 5).map((id) => <span key={id} title={nameOf(id)}>{nameOf(id).charAt(0).toUpperCase()}</span>)}{m.attendees.length > 5 && <span className="more">+{m.attendees.length - 5}</span>}</span>
            <span className="mtg-names">{who}</span>
          </div>
          <p className="mtg-by">Organised by {m.created_by === me.id ? 'you' : nameOf(m.created_by || '')}{' · '}{span(Math.round((e.getTime() - s.getTime()) / 60e3))}{m.with_meet ? '' : ' · In person'}</p>
          {m.agenda && <p className="mtg-agenda">{m.agenda}</p>}
          {unsent && <p className="mtg-warn">Not in Google Calendar yet{cal.connected ? '.' : '. Connect your Google Calendar first (account menu).'}</p>}
        </div>
        <div className="mtg-acts">
          {m.meet_link && !past && <a className="mtg-btn go" href={m.meet_link} target="_blank" rel="noopener noreferrer">Join Google Meet</a>}
          {unsent && <button className="mtg-btn go" disabled={sending === m.id} onClick={() => resend(m)}>{sending === m.id ? 'Sending…' : 'Send to Google Calendar'}</button>}
          {mine && !past && <div className="mtg-more"><button className="mtg-btn" onClick={() => setEdit(m)}>Edit</button><button className="mtg-btn bad" onClick={() => del(m)}>{delArm === m.id ? 'Tap again to cancel' : 'Cancel'}</button></div>}
        </div>
        {on && <span className="mtg-bar" aria-hidden="true"><i style={{ width: Math.min(100, ((now - s.getTime()) / (e.getTime() - s.getTime())) * 100) + '%' }} /></span>}
      </motion.article>
    )
  }

  return (
    <div className="mtg-page">
      <div className="mtg-head">
        <div className="seg2 dark" role="group" aria-label="Show">
          {([false, true] as const).map((p) => <button key={String(p)} aria-pressed={past === p} onClick={() => setPast(p)}>{past === p && <motion.span layoutId="mt-tab" className="seg2-pill" />}<span>{p ? 'Past' : 'Upcoming'}</span></button>)}
        </div>
        {maker && <button className="btn" onClick={() => setEdit('new')}>+ New meeting</button>}
      </div>
      {!rows && !err ? <p className="mtg-empty">Loading…</p> : err ? <p className="mtg-empty">Could not load meetings. Check your connection.</p> : !list.length ? (
        <div className="mtg-empty"><b>{past ? 'No past meetings' : 'No meetings coming up'}</b>{!past && maker && <span>Tap + New meeting to schedule one.</span>}</div>
      ) : days.map(([k, l]) => { const [d, sub] = dayName(new Date(k)); return (
        <section key={k} className="mtg-day" aria-label={d}>
          <h2>{d}<span>{sub}</span></h2>
          <div className="mtg-list"><AnimatePresence initial={false}>{l.map(card)}</AnimatePresence></div>
        </section>
      ) })}
    </div>
  )
}
