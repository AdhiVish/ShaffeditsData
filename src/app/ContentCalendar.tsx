// Client calendar, in the side rail (owner only: hi@shaffedits.com). Edit each client's 1 to 12-month calendar by
// month, week or day, preview it and share it. Edits stay a draft until "Save changes"; adding or
// deleting a post saves at once. The database refuses every other account (11_client_calendar.sql).
import { useCallback, useEffect, useRef, useState } from 'react'
import * as cal from '../calendar'
import type { CalItem, ClientCalendar } from '../calendar'
import { drawCalendarPages, pagesToPdf, savePdf } from '../calendarPdf'
import { absUrl } from '../routes'
import { CalendarHeading, ClientView, MonthGrid, PostCard } from './CalendarGrid'
import { ClientInput } from './bits'
import ClientLogo from './ClientLogo'
import { SaveToDrive } from './Drive'
import { clientKey } from './clientData'
import { formatOf } from './contentCode'
import { iso, isDone, toast } from './lib'
import { useClients, useStore } from './store'

type View = 'month' | 'week' | 'day'
const VIEWS: Array<[View, string]> = [['month', 'Month'], ['week', 'Week'], ['day', 'Day']]

// Unsaved edits survive moving around the tracker (calendar id -> post key -> post).
const drafts = new Map<number, Map<string, CalItem>>()
let lastPicked: number | null = null
let lastView: View = 'month'
window.addEventListener('beforeunload', (e) => { if ([...drafts.values()].some((d) => d.size)) e.preventDefault() })

const SETUP = 'Client calendars are not set up yet. Run supabase/11_client_calendar.sql in the Supabase SQL Editor, then reload.'
const failed = (e: unknown) => /client_calendar|calendar_items|schema cache|does not exist|reel_date|caption/i.test(String((e as Error)?.message))
/** The database still only takes 3, 6, 9 or 12 months. */
const LENGTH_STEP = 'This length needs the database step 37_calendar_lengths.sql first.'
const oldLengths = (e: unknown) => /Length must be 3/.test(String((e as Error)?.message))
const linkFor = (c: ClientCalendar) => absUrl('share') + '#' + c.share_token

function PostEditor({ item, onDone, onClose, onDelete }: { item: CalItem; onDone: (i: CalItem) => void; onClose: () => void; onDelete: (i: CalItem) => Promise<void> }) {
  const [it, setIt] = useState<CalItem>({ reel_date: null, caption: '', ...item })
  const linked = !!(it.task_id || it.content_id)
  const [arm, setArm] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const put = (p: Partial<CalItem>) => setIt((x) => ({ ...x, ...p }))
  async function del() {
    if (!arm) { setArm(true); return }
    setBusy(true)
    try { await onDelete(item) } finally { setBusy(false) }
  }
  return (
    <dialog ref={ref} className="clc-dialog" onClose={onClose}>
      <form className="editor" onSubmit={(e) => { e.preventDefault(); onDone(it) }}>
        <h2>Month {it.month_no} · Week {it.week_no}</h2>
        <div className="fields">
          <label>Content type<select disabled={linked} value={it.content_type} onChange={(e) => put({ content_type: e.target.value })}>{cal.TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label>Status<select value={it.status} onChange={(e) => put({ status: e.target.value })}>{cal.POST_STATUS.map((t) => <option key={t}>{t}</option>)}</select></label>
        </div>
        <label>Reel name / title{it.task_id ? ' (from the task: rename the task to change it)' : linked ? ' (from the copywriting: rename it there)' : ''}<input disabled={linked} value={it.title} maxLength={200} placeholder="e.g. Introduction video" onChange={(e) => put({ title: e.target.value })} /></label>
        <div className="fields">
          <label>Reel date (shoot / edit)<input type="date" value={it.reel_date || ''} onChange={(e) => put({ reel_date: e.target.value || null })} /></label>
          <label>Posting date<input type="date" value={it.post_date || ''} onChange={(e) => put({ post_date: e.target.value || null })} /></label>
        </div>
        <label>Caption (the client sees this)<textarea value={it.caption || ''} maxLength={2200} placeholder="The caption that goes out with the post" onChange={(e) => put({ caption: e.target.value })} /></label>
        <label>Description or notes (the client sees this)<textarea value={it.notes} maxLength={2000} onChange={(e) => put({ notes: e.target.value })} /></label>
        <div className="acts">
          <button className="btn" type="submit" disabled={busy}>Done</button>
          <button className="btn ghost" type="button" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn ghost clc-del" type="button" onClick={del} disabled={busy}>{arm ? 'Tap again to delete this post' : 'Delete post'}</button>
        </div>
      </form>
    </dialog>
  )
}

function PdfPreview({ pages, client, onClose }: { pages: string[]; client: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="clc-preview" onClose={onClose}>
      <div className="clc-bar">
        <button className="btn" onClick={() => savePdf(pagesToPdf(pages), client)}>Download PDF</button>
        <button className="btn ghost" onClick={onClose}>Close</button>
      </div>
      <div className="clc-sheets">{pages.map((src, i) => <img key={i} src={src} alt={`Page ${i + 1} of ${pages.length}`} />)}</div>
    </dialog>
  )
}

function Preview({ c, items, onClose }: { c: ClientCalendar; items: CalItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="clc-preview" onClose={onClose}>
      <div className="clc-bar"><span>Client page preview</span><button className="btn" onClick={onClose}>Close preview</button></div>
      <ClientView client={c.client_name} start={c.start_month} items={items} months={c.months} />
    </dialog>
  )
}

/** Someone who may look at everything but change nothing: the client's page of each calendar. */
function LookOnly() {
  const { ui, set } = useStore()
  const [focus] = useState(ui.calFocus)
  useEffect(() => { if (focus) set({ calFocus: null }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const [list, setList] = useState<ClientCalendar[] | null>(null)
  const [id, setId] = useState<number | null>(focus?.id ?? null)
  const [items, setItems] = useState<CalItem[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { cal.listCalendars().then((l) => { setList(l); setId((x) => (l.some((c) => c.id === x) ? x : l[0]?.id ?? null)) }, () => setErr('Could not load calendars. Check your connection and refresh.')) }, [])
  useEffect(() => {
    if (id === null) return
    let live = true
    setItems(null)
    cal.listItems(id).then((r) => { if (live) setItems(r) }, () => { if (live) setErr('Could not load this calendar. Refresh to try again.') })
    return () => { live = false }
  }, [id])
  const c = list?.find((x) => x.id === id)
  if (err) return <p className="note" role="alert">{err}</p>
  if (!list) return <p className="note">Loading calendars…</p>
  return (
    <>
      <p className="note clc-private">You can look at the client calendars. Only hi@shaffedits.com can change them.</p>
      {!c ? <p className="empty" style={{ color: 'var(--mute-inv)' }}>No client calendars yet.</p> : <>
        <div className="filters"><ClientLogo name={c.client_name} size={40} /><select aria-label="Client calendar" value={c.id} onChange={(e) => setId(+e.target.value)}>
          {list.map((x) => <option key={x.id} value={x.id}>{x.client_name} · {cal.monthsText(x.months || 3)} from {cal.monthName(x.start_month, 1)}</option>)}
        </select></div>
        {items ? <ClientView client={c.client_name} start={c.start_month} items={items} months={c.months} /> : <p className="note">Loading…</p>}
      </>}
    </>
  )
}

/** Only hi@shaffedits.com can edit here. (The database refuses everyone else in any case.) */
export default function ContentCalendar() {
  const { calOwner, look } = useStore()
  if (!calOwner && look) return <LookOnly />
  if (!calOwner) return <p className="note" role="alert">This page is not available for your account.</p>
  return <Calendars />
}

function Calendars() {
  const clients = useClients()
  const { ui, set, tasks, sharesToCalendar, shareOne } = useStore()
  // Just shared a task: open on its client, month and week. Used once.
  const [focus] = useState(ui.calFocus)
  useEffect(() => { if (focus) set({ calFocus: null }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const noCal = useRef(!!focus && focus.id === null)
  const [list, setList] = useState<ClientCalendar[] | null>(null)
  const [id, setId] = useState<number | null>(focus ? focus.id : lastPicked)
  const [saved, setSaved] = useState<CalItem[]>([])
  const [loadedFor, setLoadedFor] = useState<number | null>(null)
  const [, setTick] = useState(0)
  const [view, setViewState] = useState<View>(focus ? 'month' : lastView)
  const [month, setMonth] = useState(focus?.month || 1)
  const [week, setWeek] = useState(focus?.week || 1)
  const [day, setDay] = useState(iso(0))
  const [edit, setEdit] = useState<CalItem | null>(null)
  const [preview, setPreview] = useState(false)
  const [pdf, setPdf] = useState<{ pages: string[]; client: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [adding, setAdding] = useState(noCal.current)
  const [name, setName] = useState(noCal.current ? focus!.client : '')
  const [start, setStart] = useState(iso(0).slice(0, 7))
  const [length, setLength] = useState(3)
  // Shortening deletes posts, so it waits for a second tap.
  const [shorten, setShorten] = useState<number | null>(null)
  const [delArm, setDelArm] = useState(false)

  const c = list?.find((x) => x.id === id) || null
  const draft = (id !== null && drafts.get(id)) || new Map<string, CalItem>()
  const items = saved.map((i) => draft.get(cal.itemKey(i)) || i)
  const setView = (v: View) => { lastView = v; setViewState(v) }

  // The calendar's months, for the day view's date limits and the month buttons.
  const months = c?.months || 3
  const monthList = cal.monthNos(months)
  const label = (m: number) => (months > 3 ? cal.monthShort(c!.start_month, m) : cal.monthName(c!.start_month, m))
  const first = c ? cal.monthStart(c.start_month, 1) : ''
  const last = c ? cal.addDays(cal.monthStart(c.start_month, months + 1), -1) : ''

  const loadList = useCallback(async () => {
    try {
      const l = await cal.listCalendars()
      setList(l)
      setId((cur) => (l.some((x) => x.id === cur) ? cur : noCal.current ? null : l[0]?.id ?? null))
      setErr('')
    } catch (e) { setList([]); setErr(failed(e) ? SETUP : 'Could not load calendars. Check your connection and refresh.') }
  }, [])
  useEffect(() => { loadList() }, [loadList])

  useEffect(() => {
    lastPicked = id
    setDelArm(false)
    setShorten(null)
    if (id === null) return
    let live = true
    setLoadedFor(null)
    cal.listItems(id).then((r) => { if (live) { setSaved(r); setLoadedFor(id) } }, (e) => { if (live) setErr(failed(e) ? SETUP : 'Could not load this calendar. Refresh to try again.') })
    return () => { live = false }
  }, [id])

  // Tasks were reloaded or shared: their names and places may have changed on the calendar too.
  useEffect(() => {
    if (id === null || loadedFor !== id) return
    let live = true
    cal.listItems(id).then((r) => {
      if (!live) return
      setSaved(r)
      // A shared task took a place that had unsaved edits: those edits were for another post.
      const d = drafts.get(id)
      const gone = r.filter((i) => d?.has(cal.itemKey(i)) && (d.get(cal.itemKey(i))!.task_id ?? null) !== (i.task_id ?? null) || (d?.get(cal.itemKey(i))?.content_id ?? null) !== (i.content_id ?? null) && !!d?.has(cal.itemKey(i)))
      if (gone.length) { gone.forEach((i) => d!.delete(cal.itemKey(i))); toast('A shared task took a place you were editing, so that unsaved edit was dropped.') }
    }, () => {})
    return () => { live = false }
  }, [tasks, loadedFor]) // eslint-disable-line react-hooks/exhaustive-deps

  // Day view starts on today when it falls inside this calendar, otherwise on its first day.
  useEffect(() => {
    if (!c) return
    setDay((d) => (d >= first && d <= last ? d : iso(0) >= first && iso(0) <= last ? iso(0) : first))
  }, [c?.id, first, last]) // eslint-disable-line react-hooks/exhaustive-deps

  function change(it: CalItem) {
    if (id === null) return
    const d = new Map(draft)
    const old = saved.find((x) => cal.itemKey(x) === cal.itemKey(it))
    const same = old && (Object.keys(it) as Array<keyof CalItem>).every((k) => (old[k] ?? null) === (it[k] ?? null) || (!old[k] && !it[k]))
    if (same) d.delete(cal.itemKey(it))
    else d.set(cal.itemKey(it), it)
    drafts.set(id, d)
    setTick((n) => n + 1)
    setEdit(null)
  }

  async function save(): Promise<boolean> {
    if (id === null || !draft.size) return true
    setBusy(true)
    try {
      await cal.saveItems(id, [...draft.values()])
      setSaved(items)
      drafts.delete(id)
      toast('Saved. The client page now shows these changes.')
      return true
    } catch { toast('Could not save. Your changes are still here; try again.'); return false } finally { setBusy(false) }
  }

  async function addPost(m: number, w: number) {
    if (id === null || busy) return
    setBusy(true)
    try {
      const it = await cal.addItem(id, saved, m, w)
      setSaved((s) => [...s, it])
      setEdit(it)
    } catch (e) { toast(/already has/.test(String((e as Error)?.message)) ? (e as Error).message : 'Could not add a post. Try again.') } finally { setBusy(false) }
  }

  async function removePost(it: CalItem) {
    if (id === null) return
    try {
      await cal.deleteItem(id, it)
      const key = cal.itemKey(it)
      setSaved((s) => s.filter((x) => cal.itemKey(x) !== key))
      const d = new Map(draft)
      d.delete(key)
      drafts.set(id, d)
      setEdit(null)
      toast('Post deleted.')
    } catch { toast('Could not delete the post. Try again.') }
  }

  /** Change the calendar's length. Unsaved edits are saved first so nothing is lost by mistake. */
  async function resize(n: number) {
    if (!c || id === null || n === months) { setShorten(null); return }
    if (n < months && shorten !== n) { setShorten(n); return }
    if (!(await save())) return
    setBusy(true)
    try {
      await cal.setMonths(c.id, n)
      const [rows] = await Promise.all([cal.listItems(c.id), loadList()])
      setSaved(rows)
      setMonth((m) => Math.min(m, n))
      setShorten(null)
      toast(`Calendar is now ${cal.monthsText(n)}.`)
    } catch (e) { toast(oldLengths(e) ? LENGTH_STEP : failed(e) || /set_calendar_months|schema cache/i.test(String((e as Error)?.message)) ? SETUP : 'Could not change the length. Try again.') } finally { setBusy(false) }
  }

  async function copy(link: string) {
    try { await navigator.clipboard.writeText(link); toast('Client link copied') } catch { toast('Copy the link from the box below.') }
  }

  async function share() {
    if (!c || !(await save())) return
    try {
      await cal.setSharing(c.id, true)
      await loadList()
      await copy(linkFor(c))
    } catch { toast('Could not turn sharing on. Try again.') }
  }

  /** The PDF is built from what is saved in the database right now, not from the open draft. */
  async function makePdf() {
    if (!c) return
    setBusy(true)
    try {
      const [all, rows] = await Promise.all([cal.listCalendars(), cal.listItems(c.id)])
      const now = all.find((x) => x.id === c.id)
      if (!now) throw new Error('gone')
      setPdf({ pages: await drawCalendarPages({ client_name: now.client_name, start_month: now.start_month, months: now.months, items: rows }), client: now.client_name })
      if (draft.size) toast('Unsaved changes are not in this PDF. Save them first to include them.')
    } catch { toast('Could not make the PDF. Check your connection and try again.') } finally { setBusy(false) }
  }

  // Reels, statics, carousels and stories already shared with this client but not on the calendar (e.g. shared before it was connected).
  const missing = sharesToCalendar && c
    ? tasks.filter((t) => isDone(t) && t.delivered !== false && !t.shared && clientKey(t.client) === clientKey(c.client_name) && formatOf(t) && iso(t.due) >= first && iso(t.due) <= last)
    : []
  async function addMissing() {
    setBusy(true)
    let added = 0, why = ''
    for (const t of missing) { try { await shareOne(t.id); added++ } catch (e) { why = (e as Error).message } }
    setBusy(false)
    toast(why ? `${added} of ${missing.length} added. ${why}` : `${added} added to the calendar.`)
  }

  async function run(job: () => Promise<unknown>, done: string) {
    try { await job(); await loadList(); toast(done) } catch { toast('That did not work. Check your connection and try again.') }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || !start) return
    setBusy(true)
    try {
      const nid = await cal.createCalendar(name, start, length)
      await loadList()
      setId(nid); setMonth(1); setWeek(1); setAdding(false); setName('')
    } catch (x) { toast(oldLengths(x) ? LENGTH_STEP : failed(x) ? SETUP : 'Could not create the calendar. Try again.') } finally { setBusy(false) }
  }

  if (!list) return <p className="note">Loading calendars…</p>

  const changed = new Set(draft.keys())
  const weekItems = items.filter((i) => i.month_no === month && i.week_no === week).sort((a, b) => a.slot - b.slot)
  const dayItems = items
    .filter((i) => i.post_date === day || i.reel_date === day)
    .sort((a, b) => a.month_no - b.month_no || a.week_no - b.week_no || a.slot - b.slot)
  const when = (it: CalItem) => it.post_date === day && it.reel_date === day ? 'Reel date + posting' : it.post_date === day ? 'Posting' : 'Reel date'

  return (
    <>
      {err && <p className="note" role="alert" style={{ color: 'var(--bad)', marginBottom: 12 }}>{err}</p>}
      <p className="note clc-private">Private: only hi@shaffedits.com can edit client calendars. The content team can add posts from copywriting.</p>
      <div className="filters">
        {list.length > 0 && (
          <>{c && <ClientLogo name={c.client_name} size={40} />}<select aria-label="Client calendar" value={id ?? ''} onChange={(e) => { noCal.current = false; setId(+e.target.value); setMonth(1); setWeek(1); setAdding(false) }}>
            {id === null && <option value="" disabled>Choose a calendar</option>}
            {list.map((x) => <option key={x.id} value={x.id}>{x.client_name} · {cal.monthsText(x.months || 3)} from {cal.monthName(x.start_month, 1)}</option>)}
          </select></>
        )}
        {!err && <button className="btn ghost" onClick={() => setAdding(!adding)}>+ New calendar</button>}
      </div>
      {adding && noCal.current && id === null && <p className="note" style={{ marginBottom: 12 }}>{focus!.client ? focus!.client + ' has no calendar yet. You can create one here.' : 'That task has no client, so there is no calendar to open.'}</p>}
      {adding && (
        <form className="editor clc-new" onSubmit={create}>
          <div className="fields">
            <label>Client<ClientInput value={name} clients={clients} onChange={setName} /></label>
            <label>First month<input type="month" required value={start} onChange={(e) => setStart(e.target.value)} /></label>
            <label>Length<select value={length} onChange={(e) => setLength(+e.target.value)}>{cal.LENGTHS.map((n) => <option key={n} value={n}>{cal.monthsText(n)}</option>)}</select></label>
          </div>
          <div className="acts"><button className="btn" disabled={busy || !name.trim()}>Create {length}-month calendar</button></div>
        </form>
      )}
      {!c && !adding && !err && <p className="empty" style={{ color: 'var(--mute-inv)' }}>No client calendars yet.</p>}
      {c && loadedFor === c.id && (
        <>
          <div className="clc-actions">
            <button className="btn" onClick={save} disabled={busy || !draft.size}>{draft.size ? `Save changes (${draft.size})` : 'All changes saved'}</button>
            <button className="btn ghost" onClick={() => setPreview(true)}>Preview client page</button>
            <button className="btn ghost" onClick={makePdf} disabled={busy}>Download Client Calendar PDF</button>
            <SaveToDrive client={c.client_name} name={c.client_name + ' Content Calendar'} label="Save PDF to Drive" make={async () => {
              const [all, rows] = await Promise.all([cal.listCalendars(), cal.listItems(c.id)])
              const now = all.find((x) => x.id === c.id)
              if (!now) throw new Error('This calendar is gone.')
              if (draft.size) toast('Unsaved changes are not in this PDF. Save them first to include them.')
              return pagesToPdf(await drawCalendarPages({ client_name: now.client_name, start_month: now.start_month, months: now.months, items: rows }))
            }} />
            <button className="btn ghost" onClick={share} disabled={busy}>Share with client</button>
            {missing.length > 0 && <button className="btn ghost" onClick={addMissing} disabled={busy}>Add {missing.length} already shared {missing.length === 1 ? 'post' : 'posts'}</button>}
            <label className="clc-length">Length<select value={shorten ?? months} disabled={busy} onChange={(e) => resize(+e.target.value)}>{cal.LENGTHS.map((n) => <option key={n} value={n}>{cal.monthsText(n)}</option>)}</select></label>
          </div>
          {shorten !== null && (
            <div className="clc-warn" role="alert">
              <span>Shorten to {cal.monthsText(shorten)}? Everything planned in {label(shorten + 1)}{shorten + 1 < months ? ' to ' + label(months) : ''} will be deleted.</span>
              <button className="btn" disabled={busy} onClick={() => resize(shorten)}>Shorten and delete</button>
              <button className="btn ghost" disabled={busy} onClick={() => setShorten(null)}>Keep {cal.monthsText(months)}</button>
            </div>
          )}
          {c.share_enabled && (
            <div className="clc-share">
              <label>Client link<input readOnly value={linkFor(c)} onFocus={(e) => e.target.select()} /></label>
              <button className="btn ghost" onClick={() => copy(linkFor(c))}>Copy</button>
              <a className="btn ghost" href={linkFor(c)} target="_blank" rel="noopener noreferrer">Open</a>
              <button className="btn ghost" onClick={() => run(() => cal.newLink(c.id), 'New link made. The old one no longer works.')}>New link</button>
              <button className="btn ghost" onClick={() => run(() => cal.setSharing(c.id, false), 'Sharing is off.')}>Stop sharing</button>
            </div>
          )}

          <div className="clc-views">
            <div className="seg" role="group" aria-label="View">
              {VIEWS.map(([v, label]) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{label}</button>)}
            </div>
            {view !== 'day' && (
              <div className="seg clc-tabs" role="group" aria-label="Month">
                {monthList.map((m) => <button key={m} aria-pressed={month === m} onClick={() => setMonth(m)}>{label(m)}</button>)}
              </div>
            )}
            {view === 'week' && (
              <div className="seg" role="group" aria-label="Week">
                {[1, 2, 3, 4].map((w) => <button key={w} aria-pressed={week === w} onClick={() => setWeek(w)}>W{w}</button>)}
              </div>
            )}
            {view === 'day' && (
              <div className="clc-daynav">
                <button className="btn ghost" aria-label="Previous day" disabled={day <= first} onClick={() => setDay(cal.addDays(day, -1))}>‹</button>
                <input type="date" aria-label="Day" value={day} min={first} max={last} onChange={(e) => e.target.value && setDay(e.target.value)} />
                <button className="btn ghost" aria-label="Next day" disabled={day >= last} onClick={() => setDay(cal.addDays(day, 1))}>›</button>
                {iso(0) >= first && iso(0) <= last && iso(0) !== day && <button className="btn ghost" onClick={() => setDay(iso(0))}>Today</button>}
              </div>
            )}
          </div>

          {view === 'month' && (
            <div className="clc clc-admin">
              <CalendarHeading client={c.client_name} months={months} />
              <MonthGrid items={items} month={month} start={c.start_month} onPick={setEdit} onAdd={(w) => addPost(month, w)} changed={changed} />
            </div>
          )}

          {view === 'week' && (
            <section className="clc-list" aria-label={`${cal.monthName(c.start_month, month)}, week ${week}`}>
              <h2>{cal.monthName(c.start_month, month)} · Week {week} <span>{weekItems.length} {weekItems.length === 1 ? 'post' : 'posts'}</span></h2>
              <div className="clc-cards">
                {weekItems.map((it) => <PostCard key={it.slot} it={it} onPick={setEdit} changed={changed.has(cal.itemKey(it))} />)}
              </div>
              {weekItems.length < cal.MAX_SLOTS && <button className="btn ghost clc-addbtn" disabled={busy} onClick={() => addPost(month, week)}>+ Add post to week {week}</button>}
            </section>
          )}

          {view === 'day' && (
            <section className="clc-list" aria-label={cal.longDay(day)}>
              <h2>{cal.longDay(day)} <span>{dayItems.length} {dayItems.length === 1 ? 'post' : 'posts'}</span></h2>
              {dayItems.length
                ? <div className="clc-cards">{dayItems.map((it) => <PostCard key={cal.itemKey(it)} it={it} onPick={setEdit} changed={changed.has(cal.itemKey(it))} label={`${when(it)} · Month ${it.month_no}, W${it.week_no}`} />)}</div>
                : <p className="empty" style={{ color: 'var(--mute-inv)' }}>Nothing is posting or being shot on this day. Set a posting date or reel date on a post (Week or Month view) to see it here.</p>}
            </section>
          )}

          <div className="acts" style={{ marginTop: 12 }}>
            <button className="btn ghost" onClick={() => {
              if (!delArm) { setDelArm(true); return }
              run(async () => { await cal.deleteCalendar(c.id); drafts.delete(c.id) }, 'Calendar deleted.')
            }}>{delArm ? 'Tap again to delete this calendar' : 'Delete calendar'}</button>
          </div>
        </>
      )}
      {edit && <PostEditor item={edit} onDone={change} onClose={() => setEdit(null)} onDelete={removePost} />}
      {pdf && <PdfPreview pages={pdf.pages} client={pdf.client} onClose={() => setPdf(null)} />}
      {preview && c && <Preview c={c} items={items} onClose={() => setPreview(false)} />}
    </>
  )
}
