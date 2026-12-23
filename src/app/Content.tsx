// Content (a tab of Tasks & Content): one folder per client, holding all of that client's work.
// It opens on the client cards; tap a client to see and add its tasks, ideas and copy.
// The Content & Social Media Coordinator (and full access) edit; others read.
import { useEffect, useState } from 'react'
import type { ContentEntry, Task } from '../types'
import { TaskTable } from './Tasks'
import { ClientInput, CPill, Opts, SavedFlash } from './bits'
import { inFolder, useClientFolders } from './items'
import { clientKey } from './clientData'
import { codeMonth, isAutoTitle, nextCode } from './contentCode'
import * as api from '../supa'
import { burstAt, cheer, COPY_DONE, CSTAT, fmtD, FORMATS, IDEA_DONE, iso, isDone, ISTAT, labelColor, labelInk, LABELS, labelText, PLAT, TEMPLATE, toast, words } from './lib'
import { ClientDrive, DriveAttachments } from './Drive'
import { NO_CLIENT } from './nav'
import { useClients, useStore } from './store'
import '../styles/clients.css'

/** One card for an entry (used in a client's folder and in search results). */
function EntryCard({ x, showClient }: { x: ContentEntry; showClient?: boolean }) {
  const { set, content } = useStore()
  const copy = x.kind === 'ideation' && x.status === IDEA_DONE ? content.find((y) => y.ideaId === x.id) : undefined
  const past = !!x.date && x.date < iso(0) && x.status !== IDEA_DONE && x.status !== COPY_DONE
  return (
    <button className={'card' + (x.label ? ' labelled' : '')} style={x.label ? { '--lbl': labelColor(x.label), '--lbli': labelInk(x.label) } as React.CSSProperties : undefined}
      onClick={() => { set({ editId: x.id, cDiv: x.kind, delArm: false }, true); window.scrollTo(0, 0) }}>
      {x.label && <span className="lbl-chip">{labelText(x.label)}</span>}
      <div className="top"><span className="sub"><b>{x.format}</b> · {x.platform}</span><CPill s={x.status} /></div>
      <h3>{x.title || 'Untitled entry'}</h3>
      <div className="sub">{showClient ? (x.client || 'No client') + ' · ' : ''}{x.author} · <span className={'num' + (past ? ' late' : '')}>{fmtD(x.date)}{past ? ' (date passed)' : ''}</span>
        {x.kind === 'ideation' && x.status === IDEA_DONE && <span className="tag st2" style={{ marginLeft: 6 }}>{copy ? 'Copywriting: ' + copy.status : 'Copywriting not opened'}</span>}
      </div>
      {x.body && <p>{x.body.replace(/\s+/g, ' ').slice(0, 120)}{x.body.length > 120 ? '…' : ''}</p>}
    </button>
  )
}

/** The Content page's first screen: one card per client. */
function ClientFolders() {
  const { ui, set, go, content, tasks, canEditC } = useStore()
  const folders = useClientFolders()
  const q = ui.cq.trim().toLowerCase()
  const noClient = content.filter((x) => !x.client.trim())
  const looseTasks = tasks.some((t) => !isDone(t) && !t.client.trim())
  const open = (name: string) => { set({ cClient: name, cView: 'content', cStatus: '', cFormat: '', cq: '' }, true); window.scrollTo(0, 0) }
  const hits = q ? content.filter((x) => (x.title + ' ' + x.body + ' ' + x.client).toLowerCase().includes(q)) : []

  const card = (name: string, label: string, list: ContentEntry[]) => {
    const ideas = list.filter((x) => x.kind === 'ideation')
    const copy = list.filter((x) => x.kind === 'copy')
    const ready = ideas.filter((x) => x.status === IDEA_DONE && !copy.some((y) => y.ideaId === x.id)).length
    const openTasks = tasks.filter((t) => !isDone(t) && inFolder(t, name))
    const late = openTasks.filter((t) => t.due < 0).length
    const next = list.map((x) => x.date).filter((d) => d && d >= iso(0)).sort()[0]
    return (
      <button key={name} className="card cl-card ct-folder" onClick={() => open(name)} aria-label={'Open ' + label}>
        <div className="top"><span className="cl-av" aria-hidden="true">{label.charAt(0).toUpperCase()}</span>{ready > 0 && <span className="tag st3">{ready} ready for copy</span>}</div>
        <h3>{label}</h3>
        <div className="sub">{next ? 'Next publish ' + fmtD(next) : list.length ? 'Nothing scheduled' : (canEditC ? 'No content yet. Tap to add the first idea.' : 'No content yet.')}</div>
        <div className="cl-counts">
          <span><b className="num">{openTasks.length}</b> open task{openTasks.length === 1 ? '' : 's'}{ui.viewer === 'Owner' ? '' : ' for you'}{late > 0 && <em className="late"> · {late} late</em>}</span>
          <span><b className="num">{ideas.length}</b> idea{ideas.length === 1 ? '' : 's'}</span>
          <span><b className="num">{copy.length}</b> cop{copy.length === 1 ? 'y' : 'ies'}</span>
        </div>
      </button>
    )
  }

  return (
    <>
      {ui.from && <div className="acts" style={{ marginBottom: 12 }}><button className="btn ghost" onClick={() => go(ui.from!, {}, false)}>← Back to overview</button></div>}
      <p className="flow">Pick a client to see all their work in one place: tasks, ideas and copy.</p>
      <div className="filters">
        <input id="cq" type="search" placeholder="Search all ideas and copy" value={ui.cq} aria-label="Search all ideas and copy" onChange={(e) => set({ cq: e.target.value })} />
      </div>
      {q ? (
        <div className="cards">
          {hits.length ? hits.map((x) => <EntryCard key={x.id} x={x} showClient />) : <p className="empty" style={{ color: 'var(--mute-inv)' }}>Nothing matches “{ui.cq}”.</p>}
        </div>
      ) : (
        <div className="cl-cards">
          {folders.map((n) => card(n, n, content.filter((x) => inFolder(x, n))))}
          {(noClient.length > 0 || looseTasks) && card(NO_CLIENT, 'No client', noClient)}
          {!folders.length && !noClient.length && !looseTasks && <p className="empty" style={{ color: 'var(--mute-inv)' }}>No clients yet. Clients added on the Clients page show up here.</p>}
        </div>
      )}
    </>
  )
}

/** A client's tasks, inside their folder: open ones first, finished ones on request. */
function FolderTasks({ list, client, label }: { list: Task[]; client: string; label: string }) {
  const { ui, set, newTask } = useStore()
  const [busy, setBusy] = useState(false)
  const [showDone, setShowDone] = useState(false)
  const q = ui.cq.trim().toLowerCase()
  const hit = list.filter((t) => !q || (t.title + t.service + t.owner + t.role + t.notes).toLowerCase().includes(q))
  const open = hit.filter((t) => !isDone(t)).sort((a, b) => a.due - b.due)
  const done = hit.filter(isDone).sort((a, b) => (b.done ?? 0) - (a.done ?? 0))
  async function add() {
    if (busy) return
    setBusy(true)
    try { await newTask(client) } catch { toast('Could not add the task. Check your connection and try again.') } finally { setBusy(false) }
  }
  return (
    <>
      <p className="flow">{ui.viewer === 'Owner' ? 'Open tasks' : 'Open tasks you are part of'} for {label}, most urgent first.</p>
      <div className="filters wk-filters">
        <button className="btn" onClick={add} disabled={busy}>+ New task</button>
        <input id="cq" type="search" placeholder="Search" value={ui.cq} aria-label={'Search tasks for ' + label} onChange={(e) => set({ cq: e.target.value })} />
        {done.length > 0 && <button className="btn ghost" aria-pressed={showDone} onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'} finished ({done.length})</button>}
      </div>
      <TaskTable inFolder list={showDone ? [...open, ...done] : open} empty={q ? 'No tasks match this search.' : (ui.viewer === 'Owner' ? 'No open tasks for ' : 'No open tasks for you on ') + label + '. Tap + New task to add one.'} />
    </>
  )
}

/** One client's folder: their tasks, ideation and copywriting. */
function ContentList() {
  const { ui, set, go, content, tasks, createC, canEditC, ownerName } = useStore()
  const [busy, setBusy] = useState(false)
  const folder = ui.cClient
  const label = folder === NO_CLIENT ? 'No client' : folder
  const isT = ui.cView === 'tasks'
  const isI = ui.cDiv === 'ideation'
  const myTasks = tasks.filter((t) => inFolder(t, folder))
  const on = !!(ui.cStatus || ui.cFormat || ui.cq)
  const mine = content.filter((x) => inFolder(x, folder))
  const ofKind = (k: string) => mine.filter((c) => c.kind === k)
  const q = ui.cq.toLowerCase()
  const [lab, setLab] = useState('')
  const list = ofKind(ui.cDiv).filter((x) =>
    (!ui.cFormat || x.format === ui.cFormat) && (!ui.cStatus || x.status === ui.cStatus) && (!lab || (lab === '-' ? !x.label : x.label === lab)) &&
    (!q || (x.title + x.body).toLowerCase().includes(q)),
  ).sort((a, b) => ((a.date || '9999') < (b.date || '9999') ? -1 : 1))

  async function add() {
    if (busy) return
    const c: Omit<ContentEntry, 'id'> = {
      kind: ui.cDiv, title: nextCode(content, folder === NO_CLIENT ? '' : folder, FORMATS[0]), client: folder === NO_CLIENT ? '' : folder, format: FORMATS[0], platform: 'Instagram',
      author: ui.viewer === 'Owner' ? ownerName : ui.viewer, date: '', status: isI ? ISTAT[0] : CSTAT[0],
      body: isI ? '' : TEMPLATE[FORMATS[0]], links: [], ideaId: null, label: '',
    }
    setBusy(true)
    try {
      const e = await createC(c)
      set({ editId: e.id, fresh: 'c' + e.id }, true)
      window.scrollTo(0, 0)
    } catch { toast('Could not add it. Check your connection and try again.') } finally { setBusy(false) }
  }

  return (
    <>
      <div className="acts" style={{ marginBottom: 12 }}>
        {ui.from
          ? <button className="btn ghost" onClick={() => go(ui.from!, {}, false)}>← Back to overview</button>
          : <button className="btn ghost" onClick={() => { set({ cClient: '', cView: 'content', cStatus: '', cFormat: '', cq: '' }, true); window.scrollTo(0, 0) }}>← All clients</button>}
        {on && <button className="btn ghost" onClick={() => set({ cStatus: '', cFormat: '', cq: '' })}>Clear filters</button>}
      </div>
      <div className="ct-head"><span className="cl-av" aria-hidden="true">{label.charAt(0).toUpperCase()}</span><h2>{label}</h2></div>
      <div className="seg wk-seg" role="group" aria-label="Work for this client">
        <button aria-pressed={isT} onClick={() => set({ cView: 'tasks', cStatus: '', cFormat: '' }, true)}>Tasks <b>{myTasks.filter((t) => !isDone(t)).length}</b></button>
        <span className="seg-div" aria-hidden="true" />
        <button aria-pressed={!isT && isI} onClick={() => set({ cView: 'content', cDiv: 'ideation', cStatus: '' }, true)}>1 · Ideation <b>{ofKind('ideation').length}</b></button>
        <span className="arrow" aria-hidden="true">→</span>
        <button aria-pressed={!isT && !isI} onClick={() => set({ cView: 'content', cDiv: 'copy', cStatus: '' }, true)}>2 · Copywriting <b>{ofKind('copy').length}</b></button>
      </div>
      {isT ? <FolderTasks list={myTasks} client={folder === NO_CLIENT ? '' : folder} label={label} /> : <>
      <p className="flow">{isI ? 'Collect and refine ideas for reels, carousels, statics and stories. Finalize an idea to send it to copywriting.' : 'Write the final copy for finalized ideas. Each format opens with its own template.'}</p>
      <div className="filters wk-filters">
        {canEditC && <button className="btn" onClick={add} disabled={busy}>+ New {isI ? 'idea' : 'copy'}</button>}
        <input id="cq" type="search" placeholder="Search" value={ui.cq} aria-label="Search content" onChange={(e) => set({ cq: e.target.value })} />
        <select aria-label="Format" value={ui.cFormat} onChange={(e) => set({ cFormat: e.target.value })}><Opts list={FORMATS} all="All formats" /></select>
        <select aria-label="Status" value={ui.cStatus} onChange={(e) => set({ cStatus: e.target.value })}><Opts list={isI ? ISTAT : CSTAT} all="Any status" /></select>
        <select aria-label="Label" value={lab} onChange={(e) => setLab(e.target.value)}>
          <option value="">Any label</option><option value="-">No label</option>
          {LABELS.map((l) => <option key={l.name} value={l.name}>{labelText(l.name)}</option>)}
        </select>
      </div>
      {mine.some((x) => x.label) && (
        <div className="lbl-legend">{LABELS.map((l) => (
          <button key={l.name} className={'lbl-key' + (lab === l.name ? ' on' : '')} style={{ '--lbl': l.color, '--lbli': labelInk(l.name) } as React.CSSProperties} onClick={() => setLab(lab === l.name ? '' : l.name)}>{labelText(l.name)}</button>
        ))}</div>
      )}
      <div id="cres"><div className="cards">
        {list.length ? list.map((x) => <EntryCard key={x.id} x={x} />)
          : <p className="empty" style={{ color: 'var(--mute-inv)' }}>{canEditC ? <>Nothing for {label} yet. Tap + New {isI ? 'idea' : 'copy'} to add one.</> : 'Nothing here yet. The Content & Social Media Coordinator adds ideas and copy here.'}</p>}
      </div></div>
      </>}
      {folder !== NO_CLIENT && <div className="ct-drive"><ClientDrive clientKey={clientKey(folder)} clientName={label} canEdit={canEditC} /></div>}
    </>
  )
}

function ContentEditor({ c }: { c: ContentEntry }) {
  const { ui, set, content, createC, patchC, removeC, canEditC, setCField, PEOPLE, me, ownerName, flushC, closeEditor, assignTask, assigner, names } = useStore()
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

  /** Make the copy entry for this idea and mark the idea as moved. author '' = nobody assigned yet. */
  async function makeCopy(author: string) {
    const draft: Omit<ContentEntry, 'id'> = {
      kind: 'copy', title: c.title, client: c.client, format: c.format, platform: c.platform, author, date: c.date,
      status: CSTAT[0], body: TEMPLATE[c.format] + (c.body ? '\n\n--- Finalized ideas ---\n' + c.body : ''), links: c.links.slice(), ideaId: c.id, label: '',
    }
    const cp = await createC(draft)
    patchC(c.id, { status: IDEA_DONE })
    return cp
  }

  /** Finalizing an idea moves it to copywriting straight away; then the editor asks who writes it. */
  async function finalize(el: HTMLElement) {
    if (copyOf) { setCField('status', IDEA_DONE); toast('Finalized. Its copywriting is already open.'); return }
    setCField('status', IDEA_DONE)
    // Copywriting opens straight away, with the person who ideated it until someone else is assigned below.
    try { await makeCopy(c.author) } catch { toast('Finalized, but copywriting could not be opened. Check your connection and try again.'); return }
    burstAt(el)
    window.scrollTo(0, 0)
    toast('Ideation finalized. Copywriting is open' + (c.author ? ' for ' + c.author : '') + (assigner ? '. You can assign someone else below.' : '.'))
  }

  /** Convert to copywriting: the idea is finalized and its copy opens, ready to write. */
  async function convert(btn: HTMLElement) {
    let cp: ContentEntry
    try { cp = await makeCopy(c.author) } catch { toast('Could not convert it. Check your connection and try again.'); return }
    set({ cDiv: 'copy', editId: cp.id }, true)
    window.scrollTo(0, 0)
    toast('Idea finalized. This is its copywriting' + (c.author ? ', with ' + c.author + ' as the writer.' : '.'))
    burstAt(btn)
  }

  async function toCopy(btn: HTMLElement) {
    if (copyOf) { set({ cDiv: 'copy', editId: copyOf.id }, true); return }
    if (!writer) { toast('Choose who will write the copy first.'); return }
    let cp: ContentEntry
    try { cp = await makeCopy(writer) } catch { toast('Could not move it. Check your connection and try again.'); return }
    // The writer gets a task too, so it shows up in their Tasks and on the calendar.
    const tasked = await giveTask(c, writer, cp.id)
    set({ cDiv: 'copy', editId: cp.id }, true)
    window.scrollTo(0, 0)
    toast(tasked ? 'Moved to copywriting and assigned to ' + writer + '.' : 'Moved to copywriting, but the task for ' + writer + ' could not be added. Add it in Tasks.')
    burstAt(btn)
  }

  /** "Write copy" task for the writer of an idea (idea = the ideation entry). */
  async function giveTask(idea: ContentEntry, person: string, copyId?: number) {
    try {
      await assignTask({
        title: 'Write copy: ' + (idea.title || 'Untitled idea'), client: idea.client, person, due: copyDue, contentId: copyId,
        notes: 'Idea moved to copywriting' + (idea.author ? ' (ideated by ' + idea.author + ')' : '') + '. Open Tasks & Content › Content › ' + (idea.client || 'No client') + ' › Copywriting to write it.' + (idea.date ? ' Publish date: ' + fmtD(idea.date) + '.' : ''),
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
    setCField('title', nextCode(content, client, format, c.id, codeMonth(c.title) || undefined))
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
      await flushC()
      toast(isI ? (isNew ? 'Idea added. Nice one!' : 'Idea saved.') : (isNew ? 'Copy added.' : 'Copy saved.'))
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

  return (
    <>
      <div className="acts" style={{ marginBottom: 10 }}>
        <button className="btn ghost" onClick={back}>← {ui.from === 'tasks' ? (ui.fClient && ui.fClient !== NO_CLIENT ? ui.fClient : 'Tasks') : ui.cClient ? (ui.cClient === NO_CLIENT ? 'No client' : ui.cClient) : 'All clients'}</button>
        <SavedFlash />
      </div>
      {!canEditC && <p className="ro-note">Only the Content & Social Media Coordinator and the content interns can edit content. You can read and copy it.</p>}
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
        <fieldset className="ed-fs" disabled={!canEditC}>
        <label>Title<input className="ttl" value={c.title} placeholder={isI ? 'e.g. Diwali sale: 5 reel concepts' : 'e.g. Trainer spotlight reel script'} onChange={(e) => setCField('title', e.target.value)} /></label>
        <div className="fields">
          <label>Client<ClientInput value={c.client} clients={useClients()} onChange={(v) => { setCField('client', v); recode(v, c.format) }} /></label>
          <label>Format{sel('format', FORMATS, setFormat)}</label>
          <label>Platform{sel('platform', PLAT, (v) => setCField('platform', v))}</label>
          <label>{isI ? 'Ideation by' : 'Copy by'}<select value={c.author} onChange={(e) => setCField('author', e.target.value)}>
            {!c.author && <option value="">Nobody yet</option>}
            {authors.map((x) => <option key={x}>{x}</option>)}</select></label>
          <label>{isI ? 'Target publish date' : 'Publish date'}<input type="date" value={c.date} onChange={(e) => setCField('date', e.target.value)} /></label>
          <label>Label
            <span className="lbl-pick">
              <i style={{ background: labelColor(c.label) || 'transparent' }} aria-hidden="true" />
              <select value={c.label} onChange={(e) => setCField('label', e.target.value)}>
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
        </div>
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
  const { content, ui } = useStore()
  const c = ui.editId !== null ? content.find((x) => x.id === ui.editId) : undefined
  return c ? <ContentEditor c={c} /> : ui.cClient ? <ContentList /> : <ClientFolders />
}
