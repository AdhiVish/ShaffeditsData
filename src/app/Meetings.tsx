// Meetings: full access, the coordinator and anyone in meeting_makers set them up; they go to Google Calendar
// as invites (with a Google Meet link) for everyone attending.
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import * as api from '../supa'
import type { MeetingRow } from '../supa'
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

/** Send to Google Calendar and say what happened. */
async function pushToCalendar(id: number, attendees: number, organiserConnected: boolean, el?: HTMLElement) {
  if (!organiserConnected) { toast('Saved. Connect your Google Calendar (account menu) to send invites and get a Meet link.'); return }
  try {
    const r = await api.gcalSync('meeting', id)
    if (r.ok) { toast('Added to Google Calendar' + (attendees ? ' and invites sent to ' + attendees + (attendees === 1 ? ' person' : ' people') : '') + (r.meet ? '. Meet link ready.' : '.')); if (el) burstAt(el) }
    else toast('Saved, but Google Calendar said no: ' + (r.results?.[0]?.detail || r.results?.[0]?.reason || 'unknown') + '.')
  } catch (e) { toast('Saved, but could not reach Google Calendar: ' + (e as Error).message) }
}

function MeetingForm({ m, onDone }: { m?: MeetingRow; onDone: (changed: boolean) => void }) {
  const { me, names, cal } = useStore()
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
  const people = useMemo(() => Object.entries(names.idByName).map(([name, id]) => ({ name, id })).sort((a, b) => (a.id === me.id ? -1 : b.id === me.id ? 1 : a.name.localeCompare(b.name))), [names, me.id])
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
              <span className="act-av">{p.name.charAt(0).toUpperCase()}</span>{p.id === me.id ? 'You (organiser)' : p.name}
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
  const nameOf = (id: string) => names.nameById[id] || 'the Founder'
  const [sending, setSending] = useState(0)
  async function resend(m: MeetingRow) {
    setSending(m.id)
    await pushToCalendar(m.id, m.attendees.filter((x) => x !== me.id).length, cal.connected)
    setSending(0); reload()
  }
  if (err === 'setup') return <section className="panel"><h2>Meetings are not switched on yet</h2><p className="sub">Run <b>supabase/09_calendar.sql</b> in the Supabase SQL Editor.</p></section>
  if (edit) return <MeetingForm m={edit === 'new' ? undefined : edit} onDone={(ch) => { setEdit(null); if (ch) reload(); window.scrollTo(0, 0) }} />

  const nowIso = new Date(Date.now() - 60 * 60e3).toISOString()
  const list = (rows || []).filter((m) => (past ? m.ends_at < nowIso : m.ends_at >= nowIso))
  if (past) list.reverse()

  async function del(m: MeetingRow) {
    if (delArm !== m.id) { setDelArm(m.id); setTimeout(() => setDelArm(0), 4000); return }
    try { await api.deleteMeeting(m.id); api.gcalSync('meeting', m.id).catch(() => {}); toast('Meeting cancelled. Invites withdrawn.'); reload() } catch { toast('Could not cancel it. Try again.') }
  }

  return (
    <>
      <div className="filters">
        {maker && <button className="btn" onClick={() => setEdit('new')}>+ New meeting</button>}
        <div className="seg2 dark" role="group" aria-label="Show">
          {([false, true] as const).map((p) => <button key={String(p)} aria-pressed={past === p} onClick={() => setPast(p)}>{past === p && <motion.span layoutId="mt-tab" className="seg2-pill" />}<span>{p ? 'Past' : 'Upcoming'}</span></button>)}
        </div>
      </div>
      {!rows && !err ? <p className="empty" style={{ color: 'var(--mute-inv)' }}>Loading…</p> : err ? <p className="empty" style={{ color: 'var(--mute-inv)' }}>Could not load meetings. Check your connection.</p> : !list.length ? (
        <p className="empty" style={{ color: 'var(--mute-inv)' }}>{past ? 'No past meetings.' : maker ? 'No meetings coming up. Tap + New meeting to schedule one.' : 'No meetings coming up.'}</p>
      ) : (
        <div className="meet-list">
          <AnimatePresence initial={false}>
            {list.map((m) => {
              const s = new Date(m.starts_at), e = new Date(m.ends_at)
              const mine = m.created_by === me.id || full
              const today = s.toDateString() === new Date().toDateString()
              const live = Date.now() >= s.getTime() - 5 * 60e3 && Date.now() <= e.getTime()
              return (
                <motion.article layout key={m.id} className={'meet' + (live ? ' live' : '')} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 30 }}>
                  <div className="meet-date"><b>{s.getDate()}</b><span>{s.toLocaleDateString('en-IN', { month: 'short' })}</span><em>{today ? 'Today' : s.toLocaleDateString('en-IN', { weekday: 'short' })}</em></div>
                  <div className="meet-body">
                    <div className="meet-top"><h3>{m.title}</h3>{live && <span className="lv-chip approved">On now</span>}</div>
                    <div className="sub">{fmtTime(parts(m.starts_at).time)} – {fmtTime(parts(m.ends_at).time)} · organised by {m.created_by === me.id ? 'you' : nameOf(m.created_by || '')}</div>
                    {m.created_by === me.id && m.with_meet && !m.meet_link && <div className="cal-note">Not in Google Calendar yet{cal.connected ? '.' : ': connect your Google Calendar first (account menu).'}</div>}
                    <div className="meet-people">{m.attendees.map((id) => <span key={id} className="mp" title={nameOf(id)}>{nameOf(id).charAt(0).toUpperCase()}</span>)}<span className="sub">{m.attendees.map((id) => (id === me.id ? 'You' : nameOf(id).split(' ')[0])).join(', ')}</span></div>
                    {m.agenda && <p className="lv-reason">{m.agenda}</p>}
                    <div className="meet-acts">
                      {m.meet_link && <a className="btn meet-join" href={m.meet_link} target="_blank" rel="noopener noreferrer">Join Google Meet</a>}
                      {m.created_by === me.id && m.with_meet && !m.meet_link && <button className="btn" disabled={sending === m.id} onClick={() => resend(m)}>{sending === m.id ? 'Sending…' : 'Send to Google Calendar'}</button>}
                      {mine && <button className="btn ghost" onClick={() => setEdit(m)}>Edit</button>}
                      {mine && <button className="btn ghost danger" onClick={() => del(m)}>{delArm === m.id ? 'Tap again to cancel it' : 'Cancel meeting'}</button>}
                    </div>
                  </div>
                </motion.article>
              )
            })}
          </AnimatePresence>
        </div>
      )}
    </>
  )
}
