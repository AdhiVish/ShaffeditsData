// Fixed lists, date maths and small effects used across the tracker.
import type { ContentEntry, Task } from '../types'

export const STAT = ['To do', 'In progress', 'In review', 'Approved', 'Shared with client']
/** Services new tasks can use (SERV_NEW once 25_workflow.sql has run; see supa.tasksHaveStage). */
export let SERV = ['Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO']
export const useNewServices = () => { SERV = SERV_NEW }
/** How often the work is delivered to the client. */
export const CAD = ['Daily', 'Weekly', 'Monthly']
// Content has two divisions. Ideation: Brainstorm -> Under review -> Revisions -> Finalized (done).
// Finalizing an idea opens its copy (linked by ideaId). Copywriting: To write -> ... -> Sent to client (done).
export const ISTAT = ['Brainstorm', 'Under review', 'Revisions', 'Finalized']
export const CSTAT = ['To write', 'Writing', 'In review', 'Approved', 'Sent to client']
export const IDEA_DONE = 'Finalized'
export const COPY_DONE = 'Sent to client'

/** Older statuses mapped onto the lists above (the database keeps whatever it has until edited). */
export function normStatus(kind: 'ideation' | 'copy', s: string): string {
  if (kind === 'copy') {
    if (!s || s === 'Open') return 'To write'
    if (s === 'In progress') return 'Writing'
    if (s === 'Completed') return 'Sent to client'
    return s
  }
  if (!s) return 'Brainstorm'
  if (s === 'Moved to copywriting') return 'Finalized'
  return s
}
/** "Write copy: ..." tasks are made for a copy; Team load counts the copy instead, so nothing is counted twice. */
export const isCopyTask = (t: Task) => t.service === 'Content' && t.title.startsWith('Write copy: ')

/** A copy's stage and its "Write copy" task's status always match, one to one. */
export const COPY_TO_TASK: Record<string, string> = { 'To write': 'To do', Writing: 'In progress', 'In review': 'In review', Approved: 'Approved', 'Sent to client': 'Shared with client' }
export const TASK_TO_COPY: Record<string, string> = Object.fromEntries(Object.entries(COPY_TO_TASK).map(([c, t]) => [t, c]))

const squash = (x: string) => x.replace(/[^a-z0-9]/gi, '').toLowerCase()
/** The copy a "Write copy" task is for: by its link (25_workflow.sql), else by the idea's title and client. */
export function copyFor(t: Task, content: ContentEntry[]): ContentEntry | null {
  if (t.contentId) return content.find((c) => c.id === t.contentId && c.kind === 'copy') || null
  if (!isCopyTask(t)) return null
  const name = t.title.slice('Write copy: '.length)
  const idea = content.find((c) => c.kind === 'ideation' && (c.title || 'Untitled idea') === name && squash(c.client) === squash(t.client))
  return idea ? content.find((c) => c.kind === 'copy' && c.ideaId === idea.id) || null : null
}
/** A copy that shares its content code with another task (e.g. the edit of that reel): shown as a warning, never changed. */
export function codeCopy(t: Task, content: ContentEntry[]): ContentEntry | null {
  if (isCopyTask(t) || t.contentId) return null
  const tt = squash(t.title)
  if (tt.length < 8) return null
  return content.find((c) => c.kind === 'copy' && squash(c.title).length >= 8 && tt.includes(squash(c.title))) || null
}

// Services. The database (02_tasks.sql) allows the first list; 25_workflow.sql adds the rest and a stage per task.
export const SERV_OLD = ['Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO']
export const SERV_NEW = ['Content', 'Design', 'Video', 'Website', 'SEO', 'Meta Ads', 'Google Ads', 'Animation', 'Technical graphics']

/** One service's stages, each tied to one overall status, so a task's stage and status never disagree. */
export interface Pipe { key: string; name: string; service: string; stages: Array<[string, string]> }
const T = 'To do', P = 'In progress', R = 'In review', A = 'Approved', S = 'Shared with client'
export const PIPES: Pipe[] = [
  { key: 'web', name: 'Website design and development', service: 'Website', stages: [['Brief', T], ['Sitemap and content', P], ['Design', P], ['Development', P], ['Testing', R], ['Client review', A], ['Live', S]] },
  { key: 'gfx', name: 'Graphic design', service: 'Design', stages: [['Brief', T], ['Concept', P], ['Designing', P], ['In review', R], ['Revisions', P], ['Delivered', S]] },
  { key: 'vid', name: 'Video editing', service: 'Video', stages: [['To edit', T], ['Editing', P], ['In review', R], ['Revisions', P], ['Approved', A], ['Delivered', S]] },
  { key: 'seo', name: 'SEO', service: 'SEO', stages: [['Audit', T], ['Keywords', P], ['On-page', P], ['Off-page', P], ['Reporting', S]] },
  { key: 'meta', name: 'Meta Ads', service: 'Meta Ads', stages: [['Planning', T], ['Creatives', P], ['Setup', P], ['Live', A], ['Optimising', A], ['Reporting', S]] },
  { key: 'gads', name: 'Google Ads', service: 'Google Ads', stages: [['Keywords', T], ['Ad copy', P], ['Setup', P], ['Live', A], ['Optimising', A], ['Reporting', S]] },
  { key: 'anim', name: 'Animation', service: 'Animation', stages: [['Script', T], ['Storyboard', P], ['Animating', P], ['Sound', P], ['In review', R], ['Delivered', S]] },
  { key: 'tech', name: 'Technical graphics', service: 'Technical graphics', stages: [['Requirements', T], ['Drafting', P], ['Detailing', P], ['Accuracy check', R], ['In review', R], ['Delivered', S]] },
]
export const pipeFor = (service: string) => PIPES.find((p) => p.service === service) || null
/** Overall status for a stage. */
export const statusOfStage = (service: string, stage: string) => pipeFor(service)?.stages.find(([x]) => x === stage)?.[1] || null
/** The task's stage: the saved one if it still fits its status, else the first stage with that status. */
export function stageOf(t: { service: string; status: string; stage?: string }): string {
  const p = pipeFor(t.service)
  if (!p) return ''
  if (t.stage && statusOfStage(t.service, t.stage) === t.status) return t.stage
  const hit = p.stages.find(([, st]) => st === t.status)
  if (hit) return hit[0]
  // No stage has this status (e.g. Approved for SEO): the last stage before delivery.
  return t.status === S ? p.stages[p.stages.length - 1][0] : p.stages[Math.max(0, p.stages.length - 2)][0]
}
export const FORMATS = ['Reel', 'Carousel', 'Static', 'Story']
/** Colour labels for tasks, ideas and copy (separate from Status). */
export const LABELS: Array<{ name: string; color: string }> = [
  { name: "Let's drop this", color: '#b4bccb' },
  { name: 'Completed', color: '#adfe04' },
  { name: 'Work in progress', color: '#2641ff' },
  { name: 'Needs attention', color: '#ffe000' },
  { name: 'Carried forward', color: '#ff7ad9' },
  { name: 'Next in line', color: '#b58cff' },
  { name: 'To be uploaded', color: '#3ff0c0' },
  { name: 'Deliverables', color: '#00dcf5' }, // shown as "Delivered" (labelText); saved entries keep this name
]
export const labelText = (name: string) => (name === 'Deliverables' ? 'Delivered' : name)
/** Text colour that reads on a label's colour. */
export const labelInk = (name: string) => (name === 'Work in progress' ? '#fff' : '#0a0a0a')
export const labelColor = (name: string) => LABELS.find((l) => l.name === name)?.color || ''
export const PLAT = ['Instagram', 'YouTube', 'Facebook', 'LinkedIn', 'Website', 'Meta Ads', 'Google Ads', 'SEO']
export const TEMPLATE: Record<string, string> = {
  Reel: 'HOOK (0-3s):\n\nSCENES:\n\nVOICEOVER / ON-SCREEN TEXT:\n\nCAPTION:\n\nHASHTAGS:\n\nCTA:',
  Carousel: 'SLIDE 1 (cover):\n\nSLIDE 2:\n\nSLIDE 3:\n\nSLIDE 4:\n\nLAST SLIDE (CTA):\n\nCAPTION:\n\nHASHTAGS:',
  Static: 'ON-IMAGE TEXT:\n\nCAPTION:\n\nHASHTAGS:\n\nCTA:',
  Story: 'FRAME 1:\n\nFRAME 2:\n\nFRAME 3:\n\nSTICKER / POLL / LINK:\n\nCTA:',
}
/** Reminders look this many days ahead. */
export const SOON_DAYS = 3

// "Today" is fixed when the page opens; past midnight the page reloads.
export const now = new Date()
export const RM = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/** Short date for a day offset: fmt(-2) -> "6 Dec". */
export function fmt(o: number): string {
  return new Date(now.getTime() + o * 864e5).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

/** yyyy-mm-dd for a day offset. */
export function iso(o: number): string {
  const d = new Date(now.getTime() + o * 864e5)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

/** Day offset from today for yyyy-mm-dd. */
export function isoToOff(x: string): number {
  const q = x.split('-')
  const d = new Date(+q[0], +q[1] - 1, +q[2])
  const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((d.getTime() - t0.getTime()) / 864e5)
}

/** Day offset from today for a timestamp (local day), 0 if missing. */
export function tsToOff(ts: string | null | undefined): number {
  if (!ts) return 0
  const d = new Date(ts)
  if (isNaN(d.getTime())) return 0
  return isoToOff(d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate())
}

/** Long date for yyyy-mm-dd, or "No date set". */
export function fmtD(x: string): string {
  if (!x) return 'No date set'
  const p = x.split('-')
  return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export const isDone = (t: Task) => t.status === STAT[4]
/** Completed work leaves the lists. "To be uploaded" still needs doing, so it stays. */
export const isCleared = (t: Pick<Task, 'status' | 'label'>) => t.status === STAT[4] && t.label !== 'To be uploaded'
/** Completed tasks are deleted one month after they were completed (43_clear_completed.sql); 31 January ends on the last day of February. */
export function clearsAt(completedAt: string): Date {
  const d = new Date(completedAt), day = d.getDate()
  d.setMonth(d.getMonth() + 1)
  if (d.getDate() !== day) d.setDate(0)
  return d
}
/** Finished but not yet shared with the client. Anyone on the task can mark it so; only the owner shares it. */
export const COMPLETED = 'Completed'
/** The status a task shows: Completed when it is finished but not shared yet, and once sharing it has put it on the client's calendar. */
export const shownStatus = (t: Task) => (isDone(t) && (t.delivered === false || t.shared) ? COMPLETED : t.status)
/** Past due and still wanted (a task labelled Let's drop this is never overdue). */
export const isLate = (t: Task) => t.label !== "Let's drop this" && !isDone(t) && t.due < 0

export function stats(list: Task[]) {
  const done = list.filter(isDone)
  const on = done.filter((t) => (t.done ?? 0) <= t.due).length
  return {
    total: list.length,
    done: done.length,
    open: list.length - done.length,
    late: list.filter(isLate).length,
    ready: list.filter((t) => t.status === 'Approved').length,
    ontime: done.length ? Math.round(on / done.length * 100) : null,
    inprog: list.filter((t) => t.status === 'In progress').length,
  }
}

export function statusMatch(t: Task, st: string): boolean {
  if (!st) return true
  if (st === 'Overdue') return isLate(t)
  if (st === 'Open') return !isDone(t)
  if (st === 'Due today') return !isDone(t) && t.due === 0
  if (st === 'Shared this week') return isDone(t) && (t.done ?? -99) >= -6
  return t.status === st
}

export function words(t: string): number {
  const m = String(t || '').trim().match(/\S+/g)
  return m ? m.length : 0
}

export function ago(ts: number): string {
  const m = Math.round((Date.now() - ts) / 60000)
  if (m < 1) return 'just now'
  if (m < 60) return m + 'm ago'
  const h = Math.round(m / 60)
  if (h < 24) return h + 'h ago'
  const d = Math.round(h / 24)
  return d < 7 ? d + 'd ago' : new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

/** "Adhi", "Adhi and Shoaib", "Adhi, Shoaib and Rifa". */
export const joinNames = (l: string[]) => (l.length < 2 ? l[0] || '' : l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1])
/** Who a task is with: its people, or its roles when nobody is picked. */
export const whoText = (t: Task) => joinNames(t.owners.length ? t.owners : t.roles)

export function cheer(st: string, who: string): string {
  if (st === 'Shared with client' || st === 'Sent to client') return 'Shared with the client. Great work' + (who ? ', ' + who : '') + '!'
  if (st === 'Finalized') return 'Idea finalized. Copywriting is open now!'
  if (st === 'Completed') return 'Copy completed. Great work' + (who ? ', ' + who : '') + '!'
  if (st === 'Under review') return 'Sent for review. Nice one.'
  if (st === 'Revisions') return 'Back for revisions. Almost there.'
  if (st === 'To write') return 'Added to the writing queue.'
  if (st === 'Approved') return 'Approved. Ready to go to the client.'
  if (st === 'In progress' || st === 'Writing') return "Started. Let's go!"
  if (st === 'In review') return 'Sent for review. Nice one.'
  return 'Status updated.'
}

/** Short message at the bottom of the screen. */
export function toast(msg: string) {
  const t = document.createElement('div')
  t.className = 'toast'
  t.setAttribute('role', 'status')
  t.textContent = msg
  document.body.appendChild(t)
  requestAnimationFrame(() => t.classList.add('on'))
  setTimeout(() => {
    t.classList.remove('on')
    setTimeout(() => t.remove(), 300)
  }, 2400)
}

/** Confetti from the centre of an element. */
export function burstAt(el: Element) {
  const r = el.getBoundingClientRect()
  burst(r.left + r.width / 2, r.top + r.height / 2)
}

export function burst(cx: number, cy: number) {
  if (RM) return
  const cv = document.createElement('canvas')
  cv.width = innerWidth
  cv.height = innerHeight
  cv.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:60'
  document.body.appendChild(cv)
  const ctx = cv.getContext('2d')!
  const cols = ['#aeff00', '#2641ff', '#ffffff', '#aeff00']
  const ps = Array.from({ length: 70 }, (_, i) => {
    const an = Math.random() * Math.PI * 2
    const v = 3 + Math.random() * 7
    return { x: cx, y: cy, vx: Math.cos(an) * v, vy: Math.sin(an) * v - 4, s: 5 + Math.random() * 5, c: cols[i % 4], r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4 }
  })
  const t0 = performance.now()
  const f = (t: number) => {
    const k = (t - t0) / 1300
    ctx.clearRect(0, 0, cv.width, cv.height)
    if (k >= 1) { cv.remove(); return }
    for (const p of ps) {
      p.vy += 0.25; p.x += p.vx; p.y += p.vy; p.vx *= 0.99; p.r += p.vr
      ctx.save()
      ctx.globalAlpha = 1 - k
      ctx.translate(p.x, p.y)
      ctx.rotate(p.r)
      ctx.fillStyle = p.c
      ctx.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6)
      ctx.restore()
    }
    requestAnimationFrame(f)
  }
  requestAnimationFrame(f)
}
