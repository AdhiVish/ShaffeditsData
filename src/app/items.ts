// One list for the Tasks page: tasks, ideas and copy as the same kind of "work item",
// used by the client boards (Board.tsx), Team load and Performance (Performance.tsx).
import { useEffect, useMemo, useState } from 'react'
import * as api from '../supa'
import type { ContentEntry, Task } from '../types'
import { clientKey, listClientNames } from './clientData'
import { COPY_DONE, COPY_TO_TASK, copyFor, IDEA_DONE, iso, isDone, isoToOff } from './lib'
import { NO_CLIENT } from './nav'
import { useClients, useStore } from './store'

export interface Item {
  /** 't12' for a task, 'c34' for an idea or copy. */
  key: string
  kind: 'task' | 'ideation' | 'copy'
  id: number
  title: string
  client: string
  service: string
  /** What the note says it is: the service, or Ideation / Copywriting. */
  type: string
  /** Everyone it is with (empty = nobody yet), and the roles it is filed under ('' = no role). */
  people: string[]
  roles: string[]
  status: string
  /** The matching task status (ideas and copy have their own names), so one status filter fits all. */
  std: string
  /** Label shown (a finished item is Completed, one in progress is Work in progress, unless set by hand). */
  label: string
  /** Days from today, or null when there is no date. */
  due: number | null
  done: boolean
  dropped: boolean
  open: boolean
  late: boolean
  /** Times in ms: added, finished (null = still open), last change, and how long it has been / was open. */
  from: number
  end: number | null
  last: number
  total: number
  comment: string
}

const DROP = "Let's drop this"
export const DELIVERED = 'Deliverables'
const IDEA_STD: Record<string, string> = { Brainstorm: 'To do', 'Under review': 'In review', Revisions: 'In progress', Finalized: 'Shared with client' }

/** The label an item shows. Completed and Work in progress come from the status, so they are always right. */
export function labelFor(stored: string, done: boolean, std: string): string {
  if (stored === DROP) return DROP
  if (done) return stored === 'To be uploaded' || stored === DELIVERED ? stored : 'Completed'
  // Still open: a saved label that says otherwise (e.g. Completed picked on a copy still being written) is ignored.
  if (stored === 'Completed' || stored === DELIVERED || stored === 'Work in progress') stored = ''
  return stored || (std === 'In progress' ? 'Work in progress' : '')
}

const ORDER = ['Needs attention', 'To be uploaded', 'Work in progress', 'Carried forward', 'Next in line', '', DELIVERED, 'Completed', DROP]
const rank = (x: Item) => (x.late ? -1 : ORDER.indexOf(x.label))
/** Overdue first, then by label, then by due date. */
export const byPriority = (a: Item, b: Item) => rank(a) - rank(b) || (a.due ?? 9999) - (b.due ?? 9999) || b.from - a.from

/** 2d 4h, 3h 20m, 12m. */
export function dur(ms: number): string {
  const m = Math.max(0, Math.floor(ms / 6e4)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60)
  return d ? d + 'd ' + h + 'h' : h ? h + 'h ' + (m % 60) + 'm' : m + 'm'
}

/** Time open: from when it was added, leaving out any time it sat finished before being reopened. */
function times(created: string | undefined, doneNow: boolean, doneOff: number | null, hist: api.HistoryRow[], isEnd: (s: string) => boolean) {
  const h = hist.map((r) => ({ s: r.to_status, at: Date.parse(r.changed_at) }))
  const born = created ? Date.parse(created) : h[0]?.at ?? Date.now()
  // History starts when 25_workflow.sql was run: before that, count from the day the item was added.
  if (!h.length || h[0].at - born > 6e4) h.unshift({ s: hist[0]?.from_status || '', at: born })
  const lastDone = isEnd(h[h.length - 1].s)
  // Finished before history was kept, with no finish date saved: the time is not known.
  if (doneNow && !lastDone && doneOff === null) return { from: born, end: null, last: h[h.length - 1].at, total: 0 }
  if (doneNow && !lastDone) h.push({ s: '*done', at: Math.max(born, Math.min(Date.now(), new Date(iso(doneOff!) + 'T18:00').getTime())) })
  if (!doneNow && lastDone) h.push({ s: '', at: Date.now() }) // just reopened: the history is a moment behind
  const ended = (s: string) => s === '*done' || isEnd(s)
  let total = 0
  h.forEach((v, i) => { if (!ended(v.s)) total += Math.max(0, (h[i + 1]?.at ?? Date.now()) - v.at) })
  // The end is when it last became finished (moving between finished states does not restart it).
  let end: number | null = null
  if (doneNow) { let i = h.length - 1; while (i > 0 && ended(h[i - 1].s)) i--; end = h[i].at }
  return { from: born, end, last: h[h.length - 1].at, total }
}

type Hist = Map<string, api.HistoryRow[]>

/** Every task, idea and copy the person can see. A copy and its "Write copy" task are one item (the copy);
 *  tasksOnly = just the tasks, for lists opened from an Overview number. */
export function useItems(tasksOnly = false): Item[] {
  const { tasks, content, canEditC, PEOPLE, members, statusLog } = useStore()
  return useMemo(() => {
    const roleOf = (n: string) => PEOPLE[n] || members.find((m) => m.full_name === n)?.role_title || ''
    const hist: Hist = statusLog
    const paired = new Map<number, Task>()
    const out: Item[] = []
    for (const t of tasks) {
      // People who cannot edit content keep their task (it has the files, comments and Task finished button).
      const cp = tasksOnly || !canEditC ? null : copyFor(t, content)
      if (cp) { paired.set(cp.id, t); continue }
      out.push(fromTask(t, roleOf, hist))
    }
    if (!tasksOnly) {
      const hidden = canEditC ? new Set<number>() : new Set(tasks.map((t) => copyFor(t, content)?.id).filter((x) => x !== undefined))
      for (const c of content) if (!hidden.has(c.id)) out.push(fromEntry(c, paired.get(c.id), roleOf, hist))
    }
    return out.sort(byPriority)
  }, [tasks, content, canEditC, PEOPLE, members, statusLog, tasksOnly])
}

function finishItem(x: Omit<Item, 'open' | 'late' | 'dropped'>): Item {
  const dropped = x.label === DROP
  const open = !x.done && !dropped
  return { ...x, dropped, open, late: open && x.due !== null && x.due < 0 }
}

const lastComment = (t: Task) => t.comments.reduce<Task['comments'][number] | null>((a, c) => (!a || c.ts > a.ts ? c : a), null)?.text || ''

/** The roles of these people, or `none` when no role is known. */
const rolesOf = (people: string[], roleOf: (n: string) => string, none: string) => { const l = [...new Set(people.map(roleOf).filter(Boolean))]; return l.length ? l : [none] }

export function fromTask(t: Task, roleOf: (n: string) => string, hist: Hist): Item {
  const done = isDone(t)
  return finishItem({
    key: 't' + t.id, kind: 'task', id: t.id, title: t.title || 'Untitled task', client: t.client, service: t.service, type: t.service,
    people: t.owners, roles: t.roles.length ? t.roles : rolesOf(t.owners, roleOf, ''), status: t.status, std: t.status, label: labelFor(t.label, done, t.status),
    due: t.due, done, ...times(t.createdAt, done, t.done, hist.get('t' + t.id) || [], (s) => s === 'Shared with client'), comment: lastComment(t),
  })
}

function fromEntry(c: ContentEntry, task: Task | undefined, roleOf: (n: string) => string, hist: Hist): Item {
  const idea = c.kind === 'ideation'
  const end = idea ? IDEA_DONE : COPY_DONE
  const done = c.status === end
  const std = (idea ? IDEA_STD[c.status] : COPY_TO_TASK[c.status]) || 'To do'
  // The author, plus anyone else sharing its writing task.
  const people = [...new Set([c.author || task?.owners[0] || '', ...(task?.owners.slice(1) || [])].filter(Boolean))]
  return finishItem({
    key: 'c' + c.id, kind: c.kind, id: c.id, title: c.title || 'Untitled entry', client: c.client, service: 'Content', type: idea ? 'Ideation' : 'Copywriting',
    people, roles: rolesOf(people, roleOf, task?.roles[0] || 'Content'), // teammates cannot see other people's roles
    status: c.status, std, label: labelFor(c.label, done, std),
    // A copy is due when its writing task is due; otherwise the publish date counts.
    due: task ? task.due : c.date ? isoToOff(c.date) : null, done,
    ...times(c.createdAt, done, null, hist.get('c' + c.id) || [], (s) => s === end || (idea && s === 'Moved to copywriting')), comment: task ? lastComment(task) : '',
  })
}

/** Saved clients (Clients page) plus any client named in tasks or content, one per name. */
export function useClientFolders(): string[] {
  const named = useClients()
  const [saved, setSaved] = useState<string[]>([])
  useEffect(() => { let on = true; listClientNames().then((n) => { if (on) setSaved(n) }); return () => { on = false } }, [])
  return useMemo(() => {
    const byKey = new Map<string, string>()
    for (const n of [...saved, ...named]) { const k = clientKey(n); if (k && !byKey.has(k)) byKey.set(k, n.trim()) }
    return [...byKey.values()].sort((a, b) => a.localeCompare(b))
  }, [saved, named])
}

export const inFolder = (x: { client: string }, folder: string) => (folder === NO_CLIENT ? !x.client.trim() : clientKey(x.client) === clientKey(folder))

// ---- client logos (26_task_board.sql): shared with the team; the first letter shows until one is added ----
let logoCache: Record<string, string> = {}
/** Logos that come with the app (public/brand/clients), by name without spaces; one uploaded by the team wins. */
const BUILT_IN: Record<string, string> = { found47: 'found47', lspace: 'lspace', lspaceinteriors: 'lspace', shaffedits: 'shaffedits', nre: 'nre', newroyalenterprises: 'nre' }
const builtIn = (client: string) => { const f = BUILT_IN[client.toLowerCase().replace(/[^a-z0-9]/g, '')]; return f ? import.meta.env.BASE_URL + 'brand/clients/' + f + '.png' : '' }
/** True when what is drawn is mostly light, so it needs a black circle behind it. */
function isLight(ctx: CanvasRenderingContext2D, size: number) {
  const d = ctx.getImageData(0, 0, size, size).data
  let sum = 0, n = 0
  for (let i = 0; i < d.length; i += 4) { sum += (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) * d[i + 3]; n += d[i + 3] }
  return n > 0 && sum / n > 150
}
export function useLogos() {
  const [logos, setLogos] = useState(logoCache)
  useEffect(() => { let on = true; api.listLogos().then((l) => { logoCache = l; if (on) setLogos(l) }).catch(() => {}); return () => { on = false } }, [])
  /** Shrinks the picture to 160 px and saves it for everyone. */
  async function setLogo(client: string, file: File) {
    const url = URL.createObjectURL(file)
    try {
      const im = new Image()
      await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = url })
      const k = document.createElement('canvas'); k.width = k.height = 160
      const ctx = k.getContext('2d')!
      const fit = (q: number) => { const w = im.width * q, h = im.height * q; ctx.drawImage(im, (160 - w) / 2, (160 - h) / 2, w, h) }
      fit(Math.min(160 / im.width, 160 / im.height))
      const px = ctx.getImageData(0, 0, 160, 160).data, cx = Math.round(im.width * Math.min(160 / im.width, 160 / im.height) / 2) - 2, cy = Math.round(im.height * Math.min(160 / im.width, 160 / im.height) / 2) - 2
      const solid = [[-cx, -cy], [cx, -cy], [-cx, cy], [cx, cy]].every(([x, y]) => px[((80 + y) * 160 + 80 + x) * 4 + 3] > 200)
      if (!solid) { // a see-through logo: whole inside the circle, on whichever of black or white shows it
        const light = isLight(ctx, 160)
        ctx.fillStyle = light ? '#000' : '#fff'; ctx.fillRect(0, 0, 160, 160)
        fit(140 / Math.hypot(im.width, im.height))
      }
      const data = k.toDataURL('image/png')
      await api.saveLogo(clientKey(client), data)
      logoCache = { ...logoCache, [clientKey(client)]: data }
      setLogos(logoCache)
    } finally { URL.revokeObjectURL(url) }
  }
  return { logoOf: (client: string) => logos[clientKey(client)] || builtIn(client), setLogo }
}
