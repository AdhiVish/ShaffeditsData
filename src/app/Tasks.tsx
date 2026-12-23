// Tasks: the task editor and comments (the boards are in Board.tsx), and the table used in Content's client folders.
import { AnimatePresence, motion, useIsPresent } from 'motion/react'
import { useRef, useState } from 'react'
import { FOUNDER, ROLES, tasksHaveLabel, tasksHaveStage, tasksHaveTime } from '../supa'
import type { Comment, Task } from '../types'
import { dur, fromTask, labelFor } from './items'
import Board from './Board'
import { AssignedText, ClientInput, DueText, Pill, SavedFlash } from './bits'
import { ago, burstAt, cheer, iso, isDone, labelColor, LABELS, labelText, pipeFor, SERV, stageOf, STAT, toast } from './lib'
import { DriveAttachments } from './Drive'
import { NO_CLIENT } from './nav'
import { useClients, useStore } from './store'
import { stopVoice, toggleVoice } from './voice'

const MIC = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>

function CommentCount({ t }: { t: Task }) {
  const n = t.comments.length
  if (!n) return null
  return <span className="cc" title={n + ' comment' + (n === 1 ? '' : 's')}><svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18v13H8l-5 4z" fill="currentColor" /></svg>{n}</span>
}

/** The task table. inFolder = shown inside a client folder: no client column, and closing a task returns there. */
export function TaskTable({ list, inFolder, empty }: { list: Task[]; inFolder?: boolean; empty?: string }) {
  const { tasks, canEditT, set, setStatus } = useStore()
  return (
    <div className={'tbl tbl-tasks' + (inFolder ? ' tbl-folder' : '')}><table>
      <thead><tr><th>Task</th><th>Client</th><th>Service</th><th>Assigned to</th><th>Due</th><th>Status</th></tr></thead>
      <tbody>
        <AnimatePresence initial={false}>
        {list.length ? list.map((t) => {
          const can = canEditT(t)
          // Rows glide to their new place when filters or statuses change the order.
          return (
            <motion.tr key={t.id} layout="position" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22, layout: { type: 'spring', stiffness: 500, damping: 42 } }}>
              <td><button className="lnk" onClick={() => { set({ taskEdit: t.id, delArm: false, ...(inFolder ? { tab: 'tasks' as const, taskSub: 'list' as const, from: 'content' as const } : {}) }, true); window.scrollTo(0, 0) }}>{t.title || 'Untitled task'}<span className="ed">{can ? 'Edit' : 'View'}</span><CommentCount t={t} /></button></td>
              <td>{t.client}</td>
              <td>{t.service}</td>
              <td><AssignedText t={t} /></td>
              <td className="num"><DueText t={t} /></td>
              <td>{can ? (
                <select className="st" value={t.status} aria-label={'Status of ' + t.title} onChange={(e) => {
                  const el = e.target
                  const was = t.status
                  setStatus(t.id, el.value)
                  toast(cheer(el.value, t.owner))
                  if (el.value === STAT[4] && was !== el.value) burstAt(el)
                }}>{STAT.map((x) => <option key={x}>{x}</option>)}</select>
              ) : <Pill s={t.status} />}</td>
            </motion.tr>
          )
        }) : <motion.tr key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}><td colSpan={6} className="empty">{empty ? empty : tasks.length ? 'No tasks match these filters.' : 'No tasks yet. Tap + New task to add one.'}</td></motion.tr>}
        </AnimatePresence>
      </tbody>
    </table></div>
  )
}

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
function LabelPick({ t, ed }: { t: Task; ed: boolean }) {
  const { setTField } = useStore()
  const [open, setOpen] = useState(false)
  const now = labelFor(t.label, isDone(t), t.status)
  function pick(name: string) {
    setOpen(false)
    if (name === now) return
    const done = name === 'Completed' || name === 'Deliverables'
    if (done && !isDone(t)) setTField('status', STAT[4])
    else if (name === 'Work in progress' && t.status !== STAT[1]) setTField('status', STAT[1])
    else if (!done && isDone(t) && name !== 'To be uploaded') setTField('status', STAT[0])
    else if (!name && t.status === STAT[1]) setTField('status', STAT[0]) // In progress always shows as Work in progress
    // The two labels that only repeat the status are not saved.
    setTField('label', name === 'Completed' || name === 'Work in progress' ? '' : name)
    if (done && !isDone(t)) toast(cheer(STAT[4], t.owner))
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

function TaskEditor({ t }: { t: Task }) {
  const { me, ui, set, assigner, canEditT, setTField, claimTask, removeTask, PEOPLE, flushT, closeEditor, cal, postComment, names } = useStore()
  const [finishing, setFinishing] = useState(false)
  const isNew = ui.fresh === 't' + t.id
  const clients = useClients()
  const [deleting, setDeleting] = useState(false)
  const ed = canEditT(t)
  const pick = ed && assigner
  // Assigners pick a role and/or a person; everyone else sees who it is with.
  const owners = assigner ? ['', ...Object.keys(PEOPLE).filter((n) => !t.role || PEOPLE[n] === t.role)] : [t.owner]
  if (t.owner && !owners.includes(t.owner)) owners.push(t.owner)
  const roles = t.role && !ROLES.includes(t.role) ? [...ROLES, t.role] : ROLES
  // People without assign rights may pick up a task for their role.
  const claim = ed && !assigner && !t.owner_id && !!t.role && t.role === me.role_title
  const canDelete = ed && (ui.viewer === 'Owner' || t.created_by === me.id)
  // The person doing the task says it is finished: it goes to In review for whoever assigned it.
  const doer = ed && !isNew && (t.owner_id === me.id || (!t.owner_id && !!t.role && t.role === me.role_title))
  const finishedAlready = t.status === STAT[2] || t.status === STAT[3] || isDone(t)
  const giver = t.created_by && t.created_by !== me.id ? (names.nameById[t.created_by] || '') : '' // '' when the name is not known here
  const [marking, setMarking] = useState(false)
  async function markFinished(el: HTMLElement) {
    setMarking(true)
    try {
      setTField('status', STAT[2])
      await new Promise((r) => setTimeout(r, 0)) // let the change land, then save it now
      await flushT()
      await postComment(t.id, '✅ Task finished. Ready for review.' + (giver ? ' @' + giver.split(' ')[0] : ''), null).catch(() => {})
      toast('Marked as finished. ' + (giver ? giver.split(' ')[0] + ' can review it now.' : 'It is in review now.'))
      burstAt(el)
    } finally { setMarking(false) }
  }
  const pipe = pipeFor(t.service)
  const field = (f: 'service' | 'status', list: string[]) => (
    <select value={t[f]} disabled={!ed} onChange={(e) => {
      const el = e.target
      setTField(f, el.value)
      if (f === 'status') {
        toast(cheer(el.value, t.owner))
        if (el.value === STAT[4]) burstAt(el)
      }
    }}>{(list.includes(t[f]) ? list : [t[f], ...list]).map((x) => <option key={x}>{x}</option>)}</select>
  )
  /** Confirm: save and go back. New tasks are assigned; edits are saved. */
  async function finish(el: HTMLElement) {
    if (!t.title.trim()) { toast('Give the task a name first.'); (document.querySelector('.editor .ttl') as HTMLInputElement | null)?.focus(); return }
    setFinishing(true)
    try {
      await flushT()
      if (isNew) {
        toast(t.owner ? 'Task assigned to ' + t.owner + '.' : t.role ? 'Task sent to every ' + t.role + '.' : 'Task added.')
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
    if (isNew && !t.title.trim()) { discard(); return }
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
        <button className="btn ghost" onClick={back}>{ui.from === 'content' ? '← ' + (ui.cClient === NO_CLIENT ? 'No client' : ui.cClient || 'Content') : ui.from ? '← Back' : '← ' + (ui.fClient && ui.fClient !== NO_CLIENT ? ui.fClient : 'Tasks')}</button>
        <SavedFlash />
      </div>
      <div className="editor">
        {!ed && <div className="ro">This task is with {t.owner || 'the ' + (t.role || 'team')}. You can view it; only they, whoever assigned it, the Founder or the Web Developer can edit it.</div>}
        {claim && (
          <div className="callout">
            <div><b>This task is for every {t.role}.</b><div className="sub">Pick it up so the team knows you are on it.</div></div>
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
        <label>Task<input className="ttl" value={t.title} placeholder="e.g. Instagram feed designs x12" disabled={!ed} onChange={(e) => setTField('title', e.target.value)} /></label>
        <div className="fields">
          <label>Client<ClientInput value={t.client} disabled={!ed} clients={clients} onChange={(v) => setTField('client', v)} /></label>
          <label>Service{field('service', SERV)}</label>
          <label>For role<select value={t.role} disabled={!pick} onChange={(e) => setTField('role', e.target.value)}>
            <option value="">No role</option>
            {roles.map((r) => <option key={r}>{r}</option>)}
          </select></label>
          <label>Assigned to<select value={t.owner} disabled={!pick} onChange={(e) => setTField('owner', e.target.value)}>
            {owners.map((x) => <option key={x} value={x}>{x || (t.role ? 'Anyone with this role' : 'Unassigned')}</option>)}
          </select></label>
          <label>Due date<input type="date" value={iso(t.due)} disabled={!ed} onChange={(e) => setTField('due', e.target.value)} /></label>
          {tasksHaveTime && <label>Time<input type="time" title="Optional. Leave empty for 10:00 am" value={t.time} disabled={!ed} onChange={(e) => setTField('time', e.target.value)} /></label>}
          {tasksHaveTime && <label>Reminder<select value={t.reminder} disabled={!ed} onChange={(e) => setTField('reminder', e.target.value)}>
            {REMINDERS.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
          </select></label>}
          {tasksHaveStage && pipe && <label>Stage<select value={stageOf(t)} disabled={!ed} onChange={(e) => {
            const el = e.target
            setTField('stage', el.value)
            toast(el.value + ' · ' + (pipe.stages.find(([x]) => x === el.value)?.[1] || ''))
            if (el.value === pipe.stages[pipe.stages.length - 1][0]) burstAt(el)
          }}>{pipe.stages.map(([x]) => <option key={x}>{x}</option>)}</select></label>}
          <label>Status{field('status', STAT)}</label>
        </div>
        {tasksHaveLabel && <LabelPick t={t} ed={ed} />}
        {tasksHaveTime && cal.ready && t.owner_id && (
          <p className={'cal-note' + (cal.ids.includes(t.owner_id) ? ' on' : '')}>
            {cal.ids.includes(t.owner_id)
              ? <>📅 Goes to {t.owner_id === me.id ? 'your' : t.owner + '’s'} Google Calendar on {new Date(iso(t.due) + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} at {fmtTime(t.time || '10:00')}{t.reminder ? ', reminder ' + REMINDERS.find(([m]) => m === t.reminder)?.[1].toLowerCase() : ''}.</>
              : <>{t.owner_id === me.id ? 'Connect your Google Calendar' : t.owner + ' has not connected Google Calendar yet'}, so this will not show in {t.owner_id === me.id ? 'your' : 'their'} calendar.</>}
          </p>
        )}
        <label>Notes or brief<textarea style={{ minHeight: 160 }} placeholder="Add the brief, links to review, or anything the team should know." disabled={!ed} value={t.notes} onChange={(e) => setTField('notes', e.target.value)} /></label>
        <DriveAttachments kind="task" id={t.id} client={t.client} canEdit={ed} />
        {ed && (
          <div className="confirm-bar">
            {isNew ? <button className="btn ghost" disabled={finishing} onClick={discard}>Cancel</button> : <span className="sub cb-hint">Changes save as you type.</span>}
            <button className="btn cb-go" disabled={finishing} onClick={(e) => finish(e.currentTarget)}>
              {isNew ? (assigner ? (t.owner ? 'Assign to ' + (ROLES.includes(t.owner) || t.owner === 'Founder' || t.owner === FOUNDER ? t.owner : t.owner.split(' ')[0]) : t.role ? 'Send to every ' + t.role : 'Add task') : 'Add task') : 'Save & close'}
            </button>
          </div>
        )}
        {!isNew && <TimeTracking t={t} />}
        <Comments t={t} />
        {canDelete && <div className="acts"><button className="btn ghost danger" disabled={deleting} onClick={del}>{ui.delArm ? 'Tap again to delete' : 'Delete task'}</button></div>}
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
  return show ? <TaskEditor t={show} /> : <Board />
}

export { ArmedButton }
