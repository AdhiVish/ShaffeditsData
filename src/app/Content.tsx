// The editor for one idea or copy. They are listed with the tasks on each client's board (Board.tsx).
// The Content & Social Media Coordinator (and full access) edit; others read.
import { useIsPresent } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { listCalendars, monthFor, monthName, weekOf } from '../calendar'
import type { ContentEntry } from '../types'
import { ClientInput, SavedFlash } from './bits'
import { clientKey } from './clientData'
import { codeMonth, isAutoTitle } from './contentCode'
import * as api from '../supa'
import { burstAt, cheer, COPY_DONE, CSTAT, fmtD, FORMATS, IDEA_DONE, iso, ISTAT, labelColor, LABELS, labelText, PLAT, TEMPLATE, toast, words } from './lib'
import { DriveAttachments } from './Drive'
import { labelFor, stdOf } from './items'
import { NO_CLIENT } from './nav'
import { useClients, useStore } from './store'
import '../styles/clients.css'

function ContentEditor({ c }: { c: ContentEntry }) {
  const { ui, set, content, createC, patchC, removeC, canEditC, setCField, PEOPLE, me, ownerName, flushC, closeEditor, assignTask, assigner, names, codeNow, placeC, seesCal } = useStore()
  const [hist, setHist] = useState<api.HistoryRow[]>([])
  useEffect(() => { api.statusHistory('content', c.id).then(setHist).catch(() => {}) }, [c.id, c.status])
  const isNew = ui.fresh === 'c' + c.id
  const [finishing, setFinishing] = useState(false)
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState('')
  const [writer, setWriter] = useState('')
  const [copyDue, setCopyDue] = useState(iso(3))
  const isI = c.kind === 'ideation'
  const byId = (id: number | null) => content.find((x) => x.id === id)
  const copyOf = content.find((x) => x.ideaId === c.id)
  const src = !isI && c.ideaId ? byId(c.ideaId) : undefined
  // People who can be credited: the team, the owner, and whoever is set now.
  const authors = Object.keys(PEOPLE)
  if (me.is_owner && !authors.includes(ownerName)) authors.unshift(ownerName)
  if (c.author && !authors.includes(c.author)) authors.unshift(c.author)

  const open = (id: number) => { set({ editId: id, delArm: false }, true); window.scrollTo(0, 0) }

  // The client's calendar. A copy has a post there; an idea keeps the chosen week until it moves to copywriting.
  const post = isI ? copyOf : c // the copy whose post is on the calendar
  const [placing, setPlacing] = useState(false)
  const placeRef = useRef<number | undefined>(undefined)
  useEffect(() => () => clearTimeout(placeRef.current), [])
  /** The week it goes to when nobody chose one: the publish date's, or this week. */
  const autoWeek = c.week || weekOf(c.date || iso(0))
  /** Put a copy on the calendar; says where it went, or why it could not. */
  async function place(id: number, week: number | null, date: string, month = ''): Promise<string> {
    setPlacing(true)
    try { return await placeC(id, week, date, month) } catch (e) { return 'Not on the calendar: ' + (e as Error).message } finally { setPlacing(false) }
  }
  async function pickWeek(w: number | null) {
    if (!post) { setCField('week', w); return }
    toast(await place(post.id, w, post.date, post.calMonth)) // without a date it stays in its month
  }
  /** Another publish date moves the post to that date's week, once the date is typed. */
  function setDate(v: string) {
    setCField('date', v)
    clearTimeout(placeRef.current)
    if (isI || !c.calMonth || v < '2020') return
    placeRef.current = window.setTimeout(async () => toast(await place(c.id, weekOf(v), v)), 900)
  }
  async function openCalendar() {
    if (!post?.calMonth) return
    const [y, m] = post.calMonth.split('-').map(Number)
    try {
      for (const k of await listCalendars()) {
        const [sy, sm] = k.start_month.split('-').map(Number), no = (y - sy) * 12 + m - sm + 1
        if (clientKey(k.client_name) !== clientKey(post.client) || no < 1 || no > (k.months || 3)) continue
        set({ tab: 'clients', editId: null, from: null, calFocus: { id: k.id, client: post.client, month: no, week: post.week || 1 } }, true)
        window.scrollTo(0, 0)
        return
      }
      toast('That calendar is no longer here.')
    } catch { toast('Could not open the calendar. Check your connection and try again.') }
  }

  /** Make the copy entry for this idea and mark the idea as moved. author '' = nobody assigned yet. */
  async function makeCopy(author: string) {
    const draft: Omit<ContentEntry, 'id'> = {
      kind: 'copy', title: c.title, client: c.client, format: c.format, platform: c.platform, author, date: c.date,
      status: CSTAT[0], body: TEMPLATE[c.format] + (c.body ? '\n\n--- Finalized ideas ---\n' + c.body : ''), links: c.links.slice(), ideaId: c.id, label: '',
    }
    const cp = await createC(draft)
    patchC(c.id, { status: IDEA_DONE })
    return { cp, where: api.contentHasWeek ? ' ' + (await place(cp.id, autoWeek, c.date)) : '' }
  }

  /** Finalizing an idea moves it to copywriting straight away; then the editor asks who writes it. */
  async function finalize(el: HTMLElement) {
    if (copyOf) { setCField('status', IDEA_DONE); toast('Finalized. Its copywriting is already open.'); return }
    setCField('status', IDEA_DONE)
    if (!canEditC) { burstAt(el); toast('Ideation finalized. The content team can open its copywriting now.'); return }
    // Copywriting opens straight away, with the person who ideated it until someone else is assigned below.
    let where = ''
    try { ({ where } = await makeCopy(c.author)) } catch { toast('Finalized, but copywriting could not be opened. Check your connection and try again.'); return }
    burstAt(el)
    window.scrollTo(0, 0)
    toast('Ideation finalized. Copywriting is open' + (c.author ? ' for ' + c.author : '') + (assigner ? '. You can assign someone else below.' : '.') + where)
  }

  // Label shown: Completed and Work in progress follow the status, as on the board.
  const done = c.status === (isI ? IDEA_DONE : COPY_DONE)
  const label = labelFor(c.label, done, stdOf(c), isI)
  /** Completed, Delivered and Work in progress also move the status, so label and status never disagree (as on tasks). */
  function pickLabel(name: string, el: HTMLElement) {
    const list = isI ? ISTAT : CSTAT
    const ends = name === 'Completed' || name === 'Deliverables'
    if (ends && !done) {
      if (isI) finalize(el)
      else { setCField('status', COPY_DONE); toast(cheer(COPY_DONE, c.author)); burstAt(el) }
    } else if (!isI && name === 'Work in progress' && c.status !== CSTAT[1]) setCField('status', CSTAT[1])
    else if (!ends && done && name !== 'To be uploaded') setCField('status', list[0])
    else if (!isI && !name && stdOf(c) === 'In progress') setCField('status', list[0]) // Writing always shows as Work in progress
    // An idea has no "in progress" status, so there the label itself is saved.
    setCField('label', name === 'Completed' || (!isI && name === 'Work in progress') ? '' : name)
  }

  /** Convert to copywriting: the idea is finalized and its copy opens, ready to write. */
  async function convert(btn: HTMLElement) {
    let cp: ContentEntry, where: string
    try { ({ cp, where } = await makeCopy(c.author)) } catch { toast('Could not convert it. Check your connection and try again.'); return }
    set({ cDiv: 'copy', editId: cp.id }, true)
    window.scrollTo(0, 0)
    toast('Idea finalized. This is its copywriting' + (c.author ? ', with ' + c.author + ' as the writer.' : '.') + where)
    burstAt(btn)
  }

  async function toCopy(btn: HTMLElement) {
    if (copyOf) { set({ cDiv: 'copy', editId: copyOf.id }, true); return }
    if (!writer) { toast('Choose who will write the copy first.'); return }
    let cp: ContentEntry, where: string
    try { ({ cp, where } = await makeCopy(writer)) } catch { toast('Could not move it. Check your connection and try again.'); return }
    // The writer gets a task too, so it shows up in their Tasks and on the calendar.
    const tasked = await giveTask(c, writer, cp.id)
    set({ cDiv: 'copy', editId: cp.id }, true)
    window.scrollTo(0, 0)
    toast((tasked ? 'Moved to copywriting and assigned to ' + writer + '.' : 'Moved to copywriting, but the task for ' + writer + ' could not be added. Add it in Tasks.') + where)
    burstAt(btn)
  }

  /** "Write copy" task for the writer of an idea (idea = the ideation entry). */
  async function giveTask(idea: ContentEntry, person: string, copyId?: number) {
    try {
      await assignTask({
        title: 'Write copy: ' + (idea.title || 'Untitled idea'), client: idea.client, person, due: copyDue, contentId: copyId,
        notes: 'Idea moved to copywriting' + (idea.author ? ' (ideated by ' + idea.author + ')' : '') + '. Open Tasks › ' + (idea.client || 'No client') + ' and tap the Copywriting note to write it.' + (idea.date ? ' Publish date: ' + fmtD(idea.date) + '.' : ''),
      })
      return true
    } catch { return false }
  }

  /** Assign (or reassign) the copy of an idea that is already in copywriting. */
  async function reassign(copy: ContentEntry, idea: ContentEntry, btn: HTMLElement) {
    if (!writer) { toast('Choose who will write the copy first.'); return }
    patchC(copy.id, { author: writer })
    const ok = await giveTask(idea, writer, copy.id)
    toast(ok ? 'Assigned to ' + writer + '. They have a task for it now.' : 'Copy assigned to ' + writer + ', but the task could not be added. Add it in Tasks.')
    if (ok) burstAt(btn)
    setWriter('')
  }

  const picker = (label: string, act: (btn: HTMLElement) => void) => (
    <div className="assign-copy">
      <label>Assign copywriting to
        <select value={writer} onChange={(e) => setWriter(e.target.value)}>
          <option value="">Choose a team member…</option>
          {authors.map((n) => <option key={n} value={n}>{n}{PEOPLE[n] && PEOPLE[n] !== n ? ' · ' + PEOPLE[n] : ''}</option>)}
        </select></label>
      <label>Copy due<input type="date" value={copyDue} min={iso(0)} onChange={(e) => setCopyDue(e.target.value)} /></label>
      <button className="btn" disabled={!writer} onClick={(e) => act(e.currentTarget)}>{label}</button>
    </div>
  )

  /** Keep an app-made code in step with the client and format (never a title someone typed). */
  function recode(client: string, format: string) {
    if (!isAutoTitle(c.title)) return
    setCField('title', codeNow(client, format, 'c' + c.id, codeMonth(c.title) || undefined))
  }

  function setFormat(v: string) {
    setCField('format', v)
    recode(c.client, v)
    // A copy still on its template switches to the new format's template.
    if (c.kind === 'copy' && (!c.body.trim() || Object.values(TEMPLATE).includes(c.body))) setCField('body', TEMPLATE[v])
  }

  function addLink() {
    let v = link.trim()
    if (!v) return
    if (!/^https?:\/\//i.test(v)) v = 'https://' + v
    setCField('links', [...c.links, v])
    setLink('')
  }

  function copyText() {
    const t = (c.title ? c.title + '\n\n' : '') + c.body
    try {
      navigator.clipboard.writeText(t).then(() => { setCopied('Copied'); toast('Copied to clipboard') }, () => setCopied('Copy not allowed here'))
    } catch { setCopied('Copy not allowed here') }
  }

  /** Confirm: save and go back to the list. */
  async function finish(el: HTMLElement) {
    if (!c.title.trim()) { toast('Give it a title first.'); (document.querySelector('.editor .ttl') as HTMLInputElement | null)?.focus(); return }
    setFinishing(true)
    try {
      const ok = await flushC()
      // A new copy goes on the calendar too, even if nobody picked a week.
      const where = ok && isNew && !isI && !c.calMonth && c.client.trim() && api.contentHasWeek ? ' ' + (await place(c.id, autoWeek, c.date)) : ''
      if (ok) toast((isI ? (isNew ? 'Idea added. Nice one!' : 'Idea saved.') : (isNew ? 'Copy added.' : 'Copy saved.')) + where)
      if (isNew) burstAt(el)
      closeEditor()
    } finally { setFinishing(false) }
  }
  async function discard() {
    try { if (copyOf) await removeC(copyOf.id); await removeC(c.id); toast('Draft discarded.') } catch { toast('Could not discard it. Try again.') }
    closeEditor()
  }
  function back() {
    if (isNew && !copyOf && isAutoTitle(c.title) && !c.body.trim().replace(TEMPLATE[c.format] || '', '').trim()) { discard(); return }
    closeEditor()
  }

  function del() {
    if (!ui.delArm) { set({ delArm: true }); return }
    removeC(c.id).then(closeEditor, () => toast('Could not delete it. Check your connection and try again.'))
  }

  const sel = (f: 'format' | 'platform' | 'author' | 'status', list: string[], onChange: (v: string, el: HTMLSelectElement) => void) => (
    <select value={c[f]} onChange={(e) => onChange(e.target.value, e.target)}>{list.map((x) => <option key={x}>{x}</option>)}</select>
  )

  // Anyone on the team can change these two; the rest is for the content team.
  const marks = (
    <>
          <label>Label
            <span className="lbl-pick">
              <i style={{ background: labelColor(label) || 'transparent' }} aria-hidden="true" />
              <select value={label} onChange={(e) => pickLabel(e.target.value, e.target)}>
                <option value="">No label</option>
                {LABELS.map((l) => <option key={l.name} value={l.name}>{labelText(l.name)}</option>)}
              </select>
            </span></label>
          <label>Status<select value={c.status} onChange={(e) => {
            const v = e.target.value, el = e.target
            if (isI && v === IDEA_DONE) { finalize(el); return }
            setCField('status', v)
            toast(cheer(v, c.author))
            // Its "Write copy" task follows this stage (store.tsx keeps the two in step).
            if (v === COPY_DONE) burstAt(el)
          }}>{(ISTAT.concat(CSTAT).includes(c.status) ? [] : [c.status]).concat(isI ? ISTAT : CSTAT).map((x) => <option key={x}>{x}</option>)}</select></label>
    </>
  )

  return (
    <>
      <div className="acts" style={{ marginBottom: 10 }}>
        <button className="btn ghost" onClick={back}>← {ui.from === 'tasks' ? (ui.fClient && ui.fClient !== NO_CLIENT ? ui.fClient : 'Tasks') : ui.cClient ? (ui.cClient === NO_CLIENT ? 'No client' : ui.cClient) : (c.client.trim() || 'No client')}</button>
        <SavedFlash />
      </div>
      {!canEditC && <p className="ro-note">Only the Content & Social Media Coordinator and the content interns can edit the text. You can read and copy it, and change its label and status.</p>}
      <div className="editor">
        {isI && c.status === IDEA_DONE && !copyOf && (
          <div className="callout"><div><b>Ideation finalized. Copywriting is not open yet.</b><div className="sub">{canEditC && assigner ? 'Choose who writes the copy to open it.' : 'The Content & Social Media Coordinator will open copywriting.'}</div></div>
            {canEditC && assigner && picker('Open copywriting →', toCopy)}</div>
        )}
        {isI && c.status === IDEA_DONE && copyOf && (
          <div className="callout"><div><b>Ideation finalized · copywriting open.</b><div className="sub">{copyOf.author ? 'Assigned to ' + copyOf.author : assigner ? 'Choose who writes the copy below.' : 'Nobody assigned yet.'} · {copyOf.status}</div></div>
            <button className="btn" onClick={() => open(copyOf.id)}>Open copy →</button>
            {canEditC && assigner && picker(copyOf.author ? 'Reassign' : 'Assign', (b) => reassign(copyOf, c, b))}</div>
        )}
        {src && (
          <div className="callout"><div><b>Written from an ideation entry.</b><div className="sub">{src.title || 'Untitled entry'} · assigned to {c.author || 'nobody yet'}</div></div>
            <button className="btn ghost" onClick={() => open(src.id)}>View ideation</button>
            {canEditC && assigner && picker(c.author ? 'Reassign' : 'Assign', (b) => reassign(c, src, b))}</div>
        )}
        {!canEditC && <div className="fields">{marks}</div>}
        <fieldset className="ed-fs" disabled={!canEditC}>
        <label>Title<input className="ttl" value={c.title} placeholder={isI ? 'e.g. Diwali sale: 5 reel concepts' : 'e.g. Trainer spotlight reel script'} onChange={(e) => setCField('title', e.target.value)} /></label>
        <div className="fields">
          <label>Client<ClientInput value={c.client} clients={useClients()} onChange={(v) => { setCField('client', v); if (!isI && c.calMonth && clientKey(v) !== clientKey(c.client)) { patchC(c.id, { week: null, calMonth: '' }, true); toast('Another client: it came off the calendar. Pick a week to add it to the new client.') } recode(v, c.format) }} /></label>
          <label>Format{sel('format', FORMATS, setFormat)}</label>
          <label>Platform{sel('platform', PLAT, (v) => setCField('platform', v))}</label>
          <label>{isI ? 'Ideation by' : 'Copy by'}<select value={c.author} onChange={(e) => setCField('author', e.target.value)}>
            {!c.author && <option value="">Nobody yet</option>}
            {authors.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>{isI ? 'Target publish date' : 'Publish date'}<input type="date" value={c.date} onChange={(e) => setDate(e.target.value)} /></label>
          {canEditC && marks}
        </div>
        {api.contentHasWeek && (
          <div className="ct-week">
            <b id="ct-week">Week on the client calendar</b>
            <div className="ct-week-b" role="group" aria-labelledby="ct-week">
              {[1, 2, 3, 4].map((w) => <button key={w} type="button" disabled={placing} aria-pressed={(post ? !!post.calMonth && post.week : c.week) === w} onClick={() => pickWeek(w)}>Week {w}</button>)}
              {post?.calMonth && <button type="button" className="off" disabled={placing} onClick={() => pickWeek(null)}>Take off</button>}
              {post?.calMonth && seesCal && <button type="button" className="off" onClick={openCalendar}>Open calendar →</button>}
            </div>
            <span className="sub">{placing ? 'Saving…'
              : post ? (post.calMonth ? `On the calendar: ${monthName(post.calMonth, 1)}, Week ${post.week}.` : 'Not on the calendar. Pick a week to add it.')
                : `Goes to ${monthName(monthFor(c.date, autoWeek), 1)}, Week ${autoWeek} when it moves to copywriting.${c.date ? '' : ' Set a publish date for another month.'}`}</span>
          </div>
        )}
        <label>{isI ? 'Ideas, hooks and angles' : 'Final copy'}
          <textarea value={c.body} placeholder={isI ? 'Write ideas, hooks, angles and notes here.' : 'Write the final copy here.'} onChange={(e) => setCField('body', e.target.value)} />
          <span className="sub num" id="wc">{words(c.body)} words</span>
        </label>
        <div className="links"><b style={{ fontSize: 13 }}>Reference links</b>
          {c.links.length ? c.links.map((u, i) => (
            <div className="lk" key={i}><a href={u} target="_blank" rel="noopener noreferrer">{u}</a>
              <button aria-label="Remove link" onClick={() => setCField('links', c.links.filter((_, j) => j !== i))}>Remove</button></div>
          )) : <p className="empty">No links added.</p>}
          <div className="addl">
            <input id="newlink" placeholder="Paste a reference link" aria-label="Reference link" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink() } }} />
            <button className="btn ghost" onClick={addLink}>Add</button>
          </div>
        </div>
        </fieldset>
        <DriveAttachments kind="content" id={c.id} client={c.client} canEdit={canEditC} />
        {hist.length > 0 && (
          <details className="wf-hist"><summary>Stage history ({hist.length})</summary>
            <ol>{hist.map((h, i) => <li key={i}><b>{h.from_status ? h.from_status + ' → ' : ''}{h.to_status}</b> <span className="sub">{(h.changed_by && names.nameById[h.changed_by]) || 'Someone'} · {new Date(h.changed_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span></li>)}</ol>
          </details>
        )}
      </div>
      {canEditC && (
        <div className="confirm-bar on-dark">
          {isNew ? <button className="btn ghost" disabled={finishing} onClick={discard}>Cancel</button> : <span className="sub cb-hint">Changes save as you type.</span>}
          {isI && c.status !== IDEA_DONE && !copyOf && c.title.trim() && <button className="btn blue" disabled={finishing} onClick={(e) => { const b = e.currentTarget; setFinishing(true); convert(b).finally(() => setFinishing(false)) }}>✓ Convert to copywriting</button>}
          <button className="btn cb-go" disabled={finishing} onClick={(e) => finish(e.currentTarget)}>{isNew ? (isI ? 'Add idea' : 'Add copy') : 'Save & close'}</button>
        </div>
      )}
      <div className="acts" style={{ marginTop: 12 }}>
        <button className="btn ghost" onClick={copyText}>{copied || 'Copy text'}</button>
        {canEditC && <button className="btn ghost danger" onClick={del}>{ui.delArm ? 'Tap again to delete' : 'Delete entry'}</button>}
      </div>
    </>
  )
}

export default function Content() {
  const { content, ui, cMode, closeEditor } = useStore()
  const present = useIsPresent()
  const shown = useRef<ContentEntry | undefined>(undefined)
  const c = ui.editId !== null ? content.find((x) => x.id === ui.editId) : undefined
  // While this page slides away, keep showing what was open.
  if (present) shown.current = c
  if (shown.current) return <ContentEditor c={shown.current} />
  if (!present || cMode === 'loading') return null
  return <div className="acts"><button className="btn ghost" onClick={closeEditor}>← Tasks</button><span className="note">This idea or copy is no longer here. It may have been deleted.</span></div>
}
