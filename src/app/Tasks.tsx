// Tasks: the task editor and comments (the boards are in Board.tsx).
import { useIsPresent } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { FOUNDER, ROLES, tasksHaveLabel, tasksHaveStage, tasksHaveTeam, tasksHaveTime } from '../supa'
import type { Comment, ContentKind, Task } from '../types'
import { CODED, codeFormat, codeMonth, formatOf, isAutoTitle } from './contentCode'
import { dur, fromTask, labelFor } from './items'
import Board from './Board'
import { ClientInput, SavedFlash } from './bits'
import MultiPick from './MultiPick'
import { clearsAt, isCleared, ago, burstAt, cheer, COMPLETED, CSTAT, FORMATS, isCopyTask, iso, isDone, ISTAT, joinNames, labelColor, LABELS, labelText, pipeFor, SERV, shownStatus, stageOf, STAT, statusOfStage, TEMPLATE, toast } from './lib'
import { clientKey } from './clientData'
import { tasksHaveClear, tasksHaveDelivery, tasksHaveShare } from '../supa'
import { DriveAttachments } from './Drive'
import TaskRefs from './TaskRefs'
import { NO_CLIENT } from './nav'
import { useClients, useStore } from './store'
import { stopVoice, toggleVoice } from './voice'

const MIC = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>

/** Comment box with voice typing. Uncontrolled, so dictation can write into it. */
function Composer({ id, ph, onPost }: { id: string; ph: string; onPost: (text: string) => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const ta = useRef<HTMLTextAreaElement>(null)
  async function post() {
    const txt = ta.current?.value.trim() || ''
    if (!txt || busy) return
    stopVoice()
    setBusy(true)
    try { await onPost(txt); if (ta.current) ta.current.value = '' } catch { toast('Could not post the comment. Check your connection and try again.') } finally { setBusy(false) }
  }
  return (
    <div className="cbox">
      <textarea id={id} ref={ta} rows={2} placeholder={ph} aria-label={ph} />
      <div className="live" id={'lv' + id} aria-live="polite" />
      <div className="cact">
        <button type="button" className="mic" aria-label="Dictate with your voice" title="Dictate with your voice" onClick={(e) => toggleVoice(e.currentTarget, id)}>{MIC}</button>
        <button type="button" className="btn" disabled={busy} onClick={post}>{id === 'cmmain' ? 'Comment' : 'Reply'}</button>
      </div>
    </div>
  )
}

/** Delete button that asks for a second tap. */
function ArmedButton({ label, armedLabel, onConfirm, className = 'go' }: { label: string; armedLabel: string; onConfirm: () => Promise<void>; className?: string }) {
  const [armed, setArmed] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <button type="button" className={className} disabled={busy} onClick={async () => {
      if (!armed) { setArmed(true); return }
      setBusy(true)
      try { await onConfirm() } catch { setBusy(false) }
    }}>{armed ? armedLabel : label}</button>
  )
}

function Comments({ t }: { t: Task }) {
  const { me, ui, ownerName, PEOPLE, postComment, removeComment } = useStore()
  const [replying, setReplying] = useState<Record<number, boolean>>({})
  const tops = t.comments.filter((c) => !c.parent).sort((a, b) => a.ts - b.ts)
  const one = (c: Comment, isReply: boolean) => {
    const can = c.author_id === me.id || ui.viewer === 'Owner'
    const own = c.author === ownerName
    return (
      <div className="cmt" key={c.id}>
        <div className={'av' + (own ? ' own' : '')} aria-hidden="true">{c.author.charAt(0)}</div>
        <div className="cb">
          <div className="ch"><b>{c.author}</b><span className="sub">{PEOPLE[c.author] || (own ? 'Owner' : '')} · {ago(c.ts)}</span></div>
          <div className="ct">{c.text}</div>
          <div className="ca">
            {!isReply && <button type="button" className="go" onClick={() => {
              setReplying((r) => ({ ...r, [c.id]: !r[c.id] }))
              setTimeout(() => document.getElementById('rt' + c.id)?.focus(), 0)
            }}>Reply</button>}
            {can && <ArmedButton label="Delete" armedLabel="Tap again to delete" onConfirm={() => removeComment(t.id, c.id).catch((e) => { toast('Could not delete the comment. Try again.'); throw e })} />}
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="cms">
      <h3>Comments <span className="sub">{t.comments.length}</span></h3>
      {tops.length ? tops.map((c) => (
        <div className="thread" key={c.id}>
          {one(c, false)}
          <div className="replies">
            {t.comments.filter((r) => r.parent === c.id).sort((a, b) => a.ts - b.ts).map((r) => one(r, true))}
            <div className="rb" hidden={!replying[c.id]}><Composer id={'rt' + c.id} ph="Write a reply" onPost={(txt) => postComment(t.id, txt, c.id)} /></div>
          </div>
        </div>
      )) : <p className="empty">No comments yet. Start the conversation.</p>}
      <Composer id="cmmain" ph="Add a comment for the team" onPost={(txt) => postComment(t.id, txt, null)} />
      <p className="vhint sub">Tip: to speak instead of typing, click in the box and press {/Mac|iPhone|iPad/.test(navigator.userAgent) ? 'the microphone key (or Fn twice)' : /Android/.test(navigator.userAgent) ? 'the microphone on your keyboard' : <b>Windows key + H</b>}.</p>
    </div>
  )
}

/** Reminder choices (minutes before) for tasks and meetings. */
export const REMINDERS: Array<[number, string]> = [[0, 'No reminder'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before']]
export const fmtTime = (hm: string) => { const [h, m] = hm.split(':').map(Number); return (h % 12 || 12) + ':' + String(m).padStart(2, '0') + (h < 12 ? ' am' : ' pm') }

/** Label picker. Completed, Delivered and Work in progress also move the status, so the two never disagree. */
function LabelPick({ t, ed, onShare }: { t: Task; ed: boolean; onShare: (() => void) | null }) {
  const { setTField, ui } = useStore()
  const [open, setOpen] = useState(false)
  const now = labelFor(t.label, isDone(t), t.status)
  function pick(name: string) {
    setOpen(false)
    if (name === now) return
    const done = name === 'Completed' || name === 'Deliverables'
    // Delivered means shared with the client: only the owner says so.
    if (name === 'Deliverables' && tasksHaveDelivery && ui.viewer !== 'Owner') { toast('Only the owner can mark it shared with the client. Pick Completed instead.'); return }
    if (name === 'Deliverables' && onShare && !t.shared) { onShare(); return }
    if (name === 'Deliverables' && isDone(t) && t.delivered === false) setTField('status', STAT[4])
    else if (done && !isDone(t)) setTField('status', name === 'Completed' ? COMPLETED : STAT[4])
    else if (name === 'Work in progress' && t.status !== STAT[1]) setTField('status', STAT[1])
    else if (!done && isDone(t) && name !== 'To be uploaded') setTField('status', STAT[0])
    else if (!name && t.status === STAT[1]) setTField('status', STAT[0]) // In progress always shows as Work in progress
    // The two labels that only repeat the status are not saved.
    setTField('label', name === 'Completed' || name === 'Work in progress' ? '' : name)
    if (done && !isDone(t)) toast(name === 'Completed' && tasksHaveDelivery ? 'Marked completed. Great work' + (t.owners.length ? ', ' + joinNames(t.owners.map((n) => n.split(' ')[0])) : '') + '!' : cheer(STAT[4], joinNames(t.owners)))
  }
  const dot = (n: string) => <i style={{ background: labelColor(n) || '#fff' }} aria-hidden="true" />
  return (
    <div className="tb-label">
      <span className="tb-label-k" id="lblk">Label</span>
      <button type="button" className="tb-opt" disabled={!ed} aria-expanded={open} aria-labelledby="lblk lblv" onClick={() => setOpen(!open)}>{dot(now)}<span id="lblv">{labelText(now) || 'No label'}</span><span aria-hidden="true">▾</span></button>
      {open && <div className="tb-opts">{['', ...LABELS.map((l) => l.name)].map((n) => <button key={n} type="button" className="tb-opt" aria-pressed={n === now} onClick={(e) => { if ((n === 'Completed' || n === 'Deliverables') && !isDone(t)) burstAt(e.currentTarget); pick(n) }}>{dot(n)}{labelText(n) || 'No label'}{n === now ? ' ✓' : ''}</button>)}</div>}
    </div>
  )
}

/** How long the task has been open, when it was assigned and when it was finished. */
function TimeTracking({ t }: { t: Task }) {
  const { statusLog } = useStore()
  const x = fromTask(t, () => '', statusLog)
  const at = (ms: number) => new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  return (
    <div className="tb-track"><h3>Time tracking</h3>
      <div className="tb-stats"><span><b>{dur(x.total)}</b>{x.done ? 'Total time' : 'Time so far'}</span><span><b>{at(x.from)}</b>Added</span><span><b>{x.end ? at(x.end) : 'Still open'}</b>Completed</span></div>
    </div>
  )
}

/** Whose Google Calendar the task goes to, and who still has to connect theirs. */
function CalNote({ t }: { t: Task }) {
  const { me, cal } = useStore()
  if (!cal.ready) return null
  const has = (id: string) => cal.ids.includes(id)
  const others = (yes: boolean) => t.owners.filter((_, i) => has(t.owner_ids[i]) === yes && t.owner_ids[i] !== me.id)
  const mine = t.owner_ids.includes(me.id)
  const on = [...(mine && has(me.id) ? ['your'] : []), ...others(true).map((n) => n + '’s')], off = others(false)
  return (
    <p className={'cal-note' + (on.length ? ' on' : '')}>
      {on.length > 0 && <>📅 Goes to {joinNames(on)} Google Calendar on {new Date(iso(t.due) + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} at {fmtTime(t.time || '10:00')}{t.reminder ? ', reminder ' + REMINDERS.find(([m]) => m === t.reminder)?.[1].toLowerCase() : ''}. </>}
      {mine && !has(me.id) && <>Connect your Google Calendar to see this in your calendar. </>}
      {off.length > 0 && <>{joinNames(off)} {off.length > 1 ? 'have' : 'has'} not connected Google Calendar yet, so this will not show in their calendar.</>}
    </p>
  )
}

/** On a Content task: write its idea or its copy, with the task's client, name and format filled in. */
function IdeateOrWrite({ t }: { t: Task }) {
  const { content, createC, set, flushT, canEditC, ownerName, ui } = useStore()
  const [busy, setBusy] = useState(false)
  if (!canEditC || t.service !== 'Content' || t.contentId || isCopyTask(t) || !t.title.trim()) return null
  const same = (kind: ContentKind) => content.find((c) => c.kind === kind && c.title.trim().toLowerCase() === t.title.trim().toLowerCase() && clientKey(c.client) === clientKey(t.client))
  const idea = same('ideation'), copy = same('copy')
  const show = (id: number, kind: ContentKind) => { set({ tab: 'content', editId: id, cDiv: kind, cClient: t.client.trim() || NO_CLIENT, taskEdit: null, delArm: false, from: 'tasks' }, true); window.scrollTo(0, 0) }
  async function start(kind: ContentKind) {
    setBusy(true)
    try {
      if (!(await flushT())) return
      const format = formatOf(t) || FORMATS[0]
      const e = await createC({
        kind, title: t.title.trim(), client: t.client, format, platform: 'Instagram', author: ui.viewer === 'Owner' ? ownerName : ui.viewer, date: iso(t.due),
        status: kind === 'copy' ? CSTAT[0] : ISTAT[0], body: kind === 'copy' ? TEMPLATE[format] : '', links: [], ideaId: null, label: '',
      })
      show(e.id, kind)
    } catch { toast('Could not start it. Check your connection and try again.') } finally { setBusy(false) }
  }
  return (
    <div className="callout">
      <div><b>{copy ? 'This has its copywriting.' : idea ? 'This has its ideation.' : 'Ideate or write the copy?'}</b><div className="sub">{copy || idea ? 'Open it to carry on.' : 'Copywriting goes on the client calendar, in the week you choose.'}</div></div>
      {idea && <button className={'btn' + (copy ? ' ghost' : '')} onClick={() => show(idea.id, 'ideation')}>Open ideation →</button>}
      {copy && <button className="btn" onClick={() => show(copy.id, 'copy')}>Open copywriting →</button>}
      {!idea && !copy && <><button className="btn" disabled={busy} onClick={() => start('ideation')}>Ideate</button><button className="btn ghost" disabled={busy} onClick={() => start('copy')}>Copywrite</button></>}
    </div>
  )
}

function TaskEditor({ t }: { t: Task }) {
  const { me, ui, set, assigner, canEditT, setTField, pickWho, waitsForMe, claimTask, removeTask, PEOPLE, flushT, closeEditor, postComment, names, codeNow, codeFor, isBlankDraft, sharesToCalendar, shareTask } = useStore()
  const [sharing, setSharing] = useState(false)
  const [finishing, setFinishing] = useState(false)
  const settleRefs = useRef<(() => Promise<boolean>) | null>(null)
  const isNew = ui.fresh === 't' + t.id
  const clients = useClients()
  const [deleting, setDeleting] = useState(false)
  const ed = canEditT(t)
  const pick = ed && assigner
  // Assigners pick a role and/or a person; everyone else sees who it is with.
  const inRole = (n: string) => t.roles.includes(PEOPLE[n])
  const everyone = Object.entries(names.idByName).filter(([n]) => n in PEOPLE).map(([n, id]) => ({ id, name: n, sub: PEOPLE[n] === n ? '' : PEOPLE[n] || '' }))
    .sort((a, b) => Number(inRole(b.name)) - Number(inRole(a.name)) || a.name.localeCompare(b.name))
  t.owner_ids.forEach((id, i) => { if (!everyone.some((x) => x.id === id)) everyone.push({ id, name: t.owners[i], sub: '' }) })
  const roles = [...ROLES, ...t.roles.filter((r) => !ROLES.includes(r))].map((r) => ({ id: r, name: r, sub: '' }))
  // Ticked roles nobody has been picked from: everyone in them gets the task.
  const openRoles = t.roles.filter((r) => !t.owner_ids.some((id) => names.roleById[id] === r))
  const first = (n: string) => (ROLES.includes(n) || n === 'Founder' || n === FOUNDER ? n : n.split(' ')[0])
  const assignTo = joinNames(t.owners.map(first))
  // People without assign rights may pick up a task for their role.
  const claim = ed && !assigner && waitsForMe(t)
  const canDelete = ed && (ui.viewer === 'Owner' || t.created_by === me.id)
  // The person doing the task says it is finished: it goes to In review for whoever assigned it.
  const doer = ed && !isNew && (t.owner_ids.includes(me.id) || waitsForMe(t))
  const finishedAlready = t.status === STAT[2] || t.status === STAT[3] || isDone(t)
  const giver = t.created_by && t.created_by !== me.id ? (names.nameById[t.created_by] || '') : '' // '' when the name is not known here
  const [marking, setMarking] = useState(false)
  async function markFinished(el: HTMLElement) {
    setMarking(true)
    try {
      setTField('status', STAT[2])
      await new Promise((r) => setTimeout(r, 0)) // let the change land, then save it now
      if (!(await flushT())) return // the reason is already on screen
      await postComment(t.id, '✅ Task finished. Ready for review.' + (giver ? ' @' + giver.split(' ')[0] : ''), null).catch(() => {})
      toast('Marked as finished. ' + (giver ? giver.split(' ')[0] + ' can review it now.' : 'It is in review now.'))
      burstAt(el)
    } finally { setMarking(false) }
  }
  // Content, Video and Design tasks are named with a code (Found47_Reel05_122026) until someone types their own name.
  const auto = isAutoTitle(t.title)
  const [wanted, setWanted] = useState(CODED[t.service] || '')
  const format = codeFormat(t.title) || (t.client.trim() ? '' : wanted)
  const recoded = useRef(false)
  /** Typed by hand here, even if it still looks like a code: never replaced, until the box is emptied or a format is picked. */
  const [typed, setTyped] = useState(false)
  const now = useRef(t)
  now.current = t
  function recode(client: string, service: string, f: string) {
    setWanted(f)
    if (!auto) return
    setTyped(false)
    recoded.current = true
    setTField('title', CODED[service] && f ? codeNow(client, f, 't' + t.id, codeMonth(t.title) || undefined) : '')
  }
  // The number is checked against everyone's work once the client and format stop changing.
  useEffect(() => {
    if (!recoded.current || !codeFormat(t.title)) return
    const tm = window.setTimeout(async () => {
      const code = await codeFor(t.client, format, 't' + t.id, codeMonth(t.title) || undefined)
      const n = now.current
      if (recoded.current && n.id === t.id && n.client === t.client && codeFormat(n.title) === format && code && code !== n.title) setTField('title', code)
    }, 400)
    return () => clearTimeout(tm)
  }, [t.client, format]) // eslint-disable-line react-hooks/exhaustive-deps
  /** Shared with client: goes on that client's calendar, which opens; the task is completed only if that worked. */
  async function share() {
    setSharing(true)
    try {
      if (settleRefs.current && !(await settleRefs.current())) return // a link or image still needs attention
      await shareTask(t.id)
    } finally { setSharing(false) }
  }
  // With their own name, tasks keep a format too: it is the content type on the client's calendar.
  const ownFormat = tasksHaveShare && !auto
  function rename(v: string) {
    const was = auto ? format : formatOf(t) // a new name does not change what it is
    if (tasksHaveShare && was && !isAutoTitle(v) && t.format !== was) setTField('format', was)
    recoded.current = false
    setTyped(!!v.trim())
    setTField('title', v)
  }
  const pipe = pipeFor(t.service)
  const field = (f: 'service' | 'status', list: string[]) => {
    const cur = f === 'status' ? shownStatus(t) : t[f]
    return (
    <select value={cur} disabled={!ed || (f === 'status' && sharing)} onChange={(e) => {
      const el = e.target
      if (f === 'status' && el.value === STAT[4] && sharesToCalendar) { share(); return }
      setTField(f, el.value)
      if (f === 'service' && !typed) recode(t.client, el.value, CODED[el.value] || '')
      if (f === 'status') {
        toast(el.value === COMPLETED ? 'Marked completed. Great work' + (t.owners.length ? ', ' + joinNames(t.owners.map((n) => n.split(' ')[0])) : '') + '!' : cheer(el.value, joinNames(t.owners)))
        if (el.value === STAT[4] || el.value === COMPLETED) burstAt(el)
      }
    }}>{(list.includes(cur) ? list : [cur, ...list]).map((x) => <option key={x}>{x}</option>)}</select>
    )
  }
  // Anyone on the task can mark it Completed; only the owner marks it Shared with client.
  const statuses = !tasksHaveDelivery ? STAT : ui.viewer === 'Owner' ? [...STAT.slice(0, 4), COMPLETED, STAT[4]] : [...STAT.slice(0, 4), COMPLETED]
  /** Confirm: save and go back. New tasks are assigned; edits are saved. */
  async function finish(el: HTMLElement) {
    if (!t.title.trim()) { toast(format && !t.client.trim() ? 'Choose the client to get a code, or type a name.' : 'Give the task a name first.'); (document.querySelector('.editor .ttl') as HTMLInputElement | null)?.focus(); return }
    setFinishing(true)
    try {
      if (settleRefs.current && !(await settleRefs.current())) return // a link or image still needs attention
      if (isNew && !typed && codeFormat(t.title)) { // last check that nobody took this number meanwhile
        const code = await codeFor(t.client, format, 't' + t.id, codeMonth(t.title) || undefined)
        if (code && code !== t.title) { setTField('title', code); await new Promise((r) => setTimeout(r, 0)) }
      }
      const ok = await flushT()
      if (!ok) { /* the reason is already on screen */ }
      else if (isNew) {
        toast(t.owners.length ? 'Task assigned to ' + joinNames(t.owners) + '.' : t.roles.length ? 'Task sent to every ' + joinNames(t.roles) + '.' : 'Task added.')
        burstAt(el)
      } else toast('Saved.')
      closeEditor()
    } finally { setFinishing(false) }
  }
  /** Leave a new task without assigning it: throw the draft away. */
  async function discard() {
    try { await removeTask(t.id, 'Draft discarded.') } catch { toast('Could not discard it. Try again.') }
    closeEditor()
  }
  function back() {
    if (isNew && isBlankDraft(t)) { discard(); return }
    settleRefs.current?.() // keep a link that was typed but not added yet
    if (isNew) set({ fresh: null })
    closeEditor()
  }

  async function del() {
    if (!ui.delArm) { set({ delArm: true }); return }
    setDeleting(true)
    try { await removeTask(t.id) } catch { setDeleting(false); toast('Could not delete the task. Try again.') }
  }
  return (
    <>
      <div className="acts" style={{ marginBottom: 10 }}>
        <button className="btn ghost" onClick={back}>{ui.from ? '← Back' : '← ' + (ui.fClient && ui.fClient !== NO_CLIENT ? ui.fClient : 'Tasks')}</button>
        <SavedFlash />
      </div>
      <div className="editor">
        {!ed && <div className="ro">This task is with {joinNames(t.owners) || 'the ' + (joinNames(t.roles) || 'team')}. You can view it; only they, whoever assigned it, the Founder or the Web Developer can edit it.</div>}
        {claim && (
          <div className="callout">
            <div><b>This task is for every {me.role_title}.</b><div className="sub">Pick it up so the team knows you are on it.</div></div>
            <button className="btn" onClick={() => claimTask(t.id)}>I'll take it</button>
          </div>
        )}
        {doer && !finishedAlready && (
          <div className="callout finish-callout">
            <div><b>Done with this task?</b><div className="sub">Add your finished files below (from Drive or your computer), then tap Task finished. It goes to In review{giver ? ' for ' + giver.split(' ')[0] : ''}.</div></div>
            <button className="btn" disabled={marking} onClick={(e) => markFinished(e.currentTarget)}>{marking ? 'Saving…' : '✓ Task finished'}</button>
          </div>
        )}
        {doer && finishedAlready && !isDone(t) && (
          <div className="callout"><div><b>You marked this finished.</b><div className="sub">It is {t.status.toLowerCase()}{giver ? ' with ' + giver.split(' ')[0] : ''}. You can still add files below.</div></div></div>
        )}
        {tasksHaveClear && isCleared(t) && (
          <div className="callout"><div><b>Completed. This task will be deleted{t.completedAt ? ' on ' + clearsAt(t.completedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : ' one month after it was completed'}.</b>
            <div className="sub">Its notes, comments, reference images and file links go with it, and cannot be brought back. It still counts in the team's progress. To keep the task, change its status. Files in Google Drive are not deleted.</div></div></div>
        )}
        {!isNew && <IdeateOrWrite t={t} />}
        <label>Task<input className="ttl" value={t.title} placeholder="e.g. Instagram feed designs x12" disabled={!ed} onChange={(e) => rename(e.target.value)} />
          {ed && !!codeFormat(t.title) && <span className="sub">{typed ? 'Your own code. It will not be changed.' : 'Made by the app. Type here to change the name or number.'}</span>}</label>
        <div className="fields">
          <label>Client<ClientInput value={t.client} disabled={!ed} clients={clients} onChange={(v) => { setTField('client', v); if (format && !typed) recode(v, t.service, format) }} /></label>
          <label>Service{field('service', SERV)}</label>
          {CODED[t.service] && <label>Format<select value={auto ? format : ownFormat ? formatOf(t) ?? '?' : ''} disabled={!ed || !(auto || ownFormat)} title={auto ? 'Names the task with a code' : ownFormat ? 'The content type on the client calendar' : 'This task has its own name. Clear the name to use a code.'} onChange={(e) => (auto ? recode(t.client, t.service, e.target.value) : setTField('format', e.target.value))}>
            {ownFormat && formatOf(t) === null && <option value="?" disabled>Choose…</option>}
            <option value="">{auto ? 'No code' : ownFormat ? 'Not a post' : 'Own name'}</option>{FORMATS.map((x) => <option key={x}>{x}</option>)}</select></label>}
          <MultiPick label="For role" empty="No role" options={roles} on={t.roles} disabled={!pick} many={tasksHaveTeam} onToggle={(r) => pickWho('role', r)} />
          <MultiPick label="Assigned to" end empty={t.roles.length ? 'Anyone with ' + (t.roles.length > 1 ? 'these roles' : 'this role') : 'Unassigned'} options={everyone} on={t.owner_ids} disabled={!pick} many={tasksHaveTeam} onToggle={(id) => pickWho('person', id)} />
          <label>Due date<input type="date" value={iso(t.due)} disabled={!ed} onChange={(e) => setTField('due', e.target.value)} /></label>
          {tasksHaveTime && <label>Time<input type="time" title="Optional. Leave empty for 10:00 am" value={t.time} disabled={!ed} onChange={(e) => setTField('time', e.target.value)} /></label>}
          {tasksHaveTime && <label>Reminder<select value={t.reminder} disabled={!ed} onChange={(e) => setTField('reminder', e.target.value)}>
            {REMINDERS.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
          </select></label>}
          {tasksHaveStage && pipe && <label>Stage<select value={stageOf(t)} disabled={!ed} onChange={(e) => {
            const el = e.target
            // The last stage of a reel or design is delivery: the same as Shared with client.
            if (sharesToCalendar && formatOf(t) && statusOfStage(t.service, el.value) === STAT[4]) { share(); return }
            setTField('stage', el.value)
            toast(el.value + ' · ' + (pipe.stages.find(([x]) => x === el.value)?.[1] || ''))
            if (el.value === pipe.stages[pipe.stages.length - 1][0]) burstAt(el)
          }}>{pipe.stages.map(([x]) => <option key={x}>{x}</option>)}</select></label>}
          <label>Status{field('status', statuses)}</label>
        </div>
        {t.owners.length > 0 && openRoles.length > 0 && <p className="cal-note">Nobody is picked for {joinNames(openRoles)}, so everyone with {openRoles.length > 1 ? 'those roles' : 'that role'} gets this task too.</p>}
        {tasksHaveLabel && <LabelPick t={t} ed={ed && !sharing} onShare={sharesToCalendar ? share : null} />}
        {tasksHaveTime && t.owner_ids.length > 0 && <CalNote t={t} />}
        <label>Notes or brief<textarea style={{ minHeight: 160 }} placeholder="Add the brief, or anything the team should know." disabled={!ed} value={t.notes} onChange={(e) => setTField('notes', e.target.value)} /></label>
        <TaskRefs key={t.id} id={t.id} canEdit={ed} settle={settleRefs} />
        <DriveAttachments kind="task" id={t.id} client={t.client} canEdit={ed} />
        {!isNew && <TimeTracking t={t} />}
        <Comments t={t} />
        {ed && (
          <div className="confirm-bar in-flow">
            {canDelete && !isNew && <button className="btn ghost danger" disabled={deleting} onClick={del}>{ui.delArm ? 'Tap again to delete' : 'Delete task'}</button>}
            {isNew ? <button className="btn ghost" disabled={finishing} onClick={discard}>Cancel</button> : <span className="sub cb-hint">Changes save as you type.</span>}
            <button className="btn cb-go" disabled={finishing} onClick={(e) => finish(e.currentTarget)}>
              {isNew ? (assigner ? (t.owners.length ? 'Assign to ' + (t.owners.length > 1 && assignTo.length > 34 ? t.owners.length + ' people' : assignTo) : t.roles.length ? (t.roles.length > 1 ? 'Send to everyone in ' + t.roles.length + ' roles' : 'Send to every ' + t.roles[0]) : 'Add task') : 'Add task') : 'Save & close'}
            </button>
          </div>
        )}
      </div>
    </>
  )
}

export default function Tasks() {
  const { tasks, ui } = useStore()
  const t = ui.taskEdit !== null ? tasks.find((x) => x.id === ui.taskEdit) : undefined
  // While this page slides away, keep showing the task that was open (not a flash of the full list).
  const here = useIsPresent()
  const last = useRef(t)
  if (here) last.current = t
  const show = here ? t : last.current
  return show ? <TaskEditor key={show.id} t={show} /> : <Board />
}

export { ArmedButton }
