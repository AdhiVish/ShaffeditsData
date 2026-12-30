// The tracker's data and actions: who is signed in, tasks, content, members, and screen state.
import { codedList, CODED, formatOf, isAutoTitle, nextCode, withNumber } from './contentCode'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import * as api from '../supa'
import { monthFor, monthName, placeContent, shareTask as shareToCalendar } from '../calendar'
import { clientKey } from './clientData'
import type { AttendanceRow, StatusRow, WorkStatus } from '../supa'
import type { Comment, CommentRow, ContentEntry, ContentKind, DirectoryEntry, Invite, Profile, Task, TaskRow } from '../types'
import { isCleared, COMPLETED, copyFor, COPY_TO_TASK, CSTAT, iso, isDone, isoToOff, normStatus, SERV, STAT, stageOf, statusOfStage, TASK_TO_COPY, toast, tsToOff, useNewServices } from './lib'
import { canSeeProposals } from './proposalData'
import { Outbox } from './outbox'
import { NO_CLIENT, parsePath, pathFor, type AttSub, type DocSub, type OvTab, type Tab, type TaskSub, type TeamSub } from './nav'

export type { AttSub, Tab, TaskSub, TeamSub }

export interface UI {
  tab: Tab
  /** 'Owner' for full access (Founder, Developer), else the person's name. */
  viewer: string
  fService: string; fPerson: string; fStatus: string; fClient: string; fRole: string; fLabel: string; q: string
  /** Tasks: the role group that is open on a client board. */
  grp: string
  cClient: string
  /** Tasks board: an exact idea or copy status (from an Overview or Team number). */
  cStatus: string
  editId: number | null
  taskEdit: number | null
  delArm: boolean
  cDiv: ContentKind
  teamSub: TeamSub
  attSub: AttSub
  taskSub: TaskSub
  propId: number | null
  cliId: number | null
  leadId: number | null
  docId: number | null
  docSub: DocSub
  ovTab: OvTab
  from: Tab | null
  /** Client calendar: where to open after a task was shared (id null = that client has no calendar yet). */
  calFocus: { id: number | null; client: string; month: number | null; week: number | null } | null
  /** 't12' or 'c34' while a just-created task/entry is still a draft (shows Cancel + Assign/Save). */
  fresh: string | null
  /** Bumped to replay the entrance animation. */
  anim: number
}

export const FILTERS_OFF = { fLabel: '', fService: '', fPerson: '', fStatus: '', fClient: '', fRole: '', q: '', cClient: '', cStatus: '' }
export type Filters = typeof FILTERS_OFF
export type GoParams = Partial<Filters> & { open?: number; edit?: number; cDiv?: ContentKind; teamSub?: TeamSub; attSub?: AttSub; taskSub?: TaskSub }

const CKEY = 'shaff-content-v4'
function loadC(): ContentEntry[] {
  try {
    const a = JSON.parse(localStorage.getItem(CKEY) || '[]')
    if (Array.isArray(a)) return a.map((c: ContentEntry) => ({ ...c, status: normStatus(c.kind, c.status) }))
  } catch { /* nothing saved */ }
  return []
}

/** Teammates have My attendance + Leave; owner accounts have Today, Calendars and Leave requests. */
function fixAtt(a: AttSub, owner: boolean, look: boolean): AttSub {
  if (look && !owner) return a // their own pages, and everyone's to look at
  if (owner) return a === 'calendars' || a === 'requests' ? a : 'today'
  return a === 'leave' ? 'leave' : 'me'
}

function fromComment(c: CommentRow): Comment {
  return { id: c.id, author: c.author_name || 'Someone', author_id: c.author_id, text: c.body, ts: Date.parse(c.created_at), parent: c.parent_id }
}

function useStoreValue(me: Profile) {
  const full = api.isFull(me)
  const assigner = api.canAssign(me)
  // Client calendar: hi@shaffedits.com only. Anyone else opening /client-calendar lands on Overview.
  const calOwner = api.isCalendarOwner(me)
  // May look at (not change) what is otherwise the Founder's: the database decides (40_look_everywhere.sql). Remembered so a reload stays on the page.
  const LOOK = 'shaff-look-' + me.id
  const [look, setLook] = useState(() => !me.is_owner && localStorage.getItem(LOOK) === '1')
  useEffect(() => {
    if (me.is_owner || !full) return
    api.canLookEverywhere().then((y) => {
      setLook(y)
      try { if (y) localStorage.setItem(LOOK, '1'); else localStorage.removeItem(LOOK) } catch { /* storage blocked */ }
    }).catch(() => {})
  }, [me.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const seesCal = calOwner || look
  // Where you are comes from the address bar (/tasks/12, /team/activity, ...).
  const start = parsePath()
  if (start.tab === 'team' && !full) start.tab = 'overview'
  if ((start.tab === 'proposals' || start.tab === 'clientList' || start.tab === 'leads' || start.tab === 'documents') && !canSeeProposals(me)) start.tab = 'overview'
  start.attSub = fixAtt(start.attSub, me.is_owner, look)
  if (start.ovTab === 'team' && !full) start.ovTab = 'today'
  if ((start.taskSub === 'load' || start.taskSub === 'perf') && !full) start.taskSub = 'list'
  if (start.tab === 'clients' && !seesCal) start.tab = 'overview'
  if (start.tab === 'salary' && !api.canSeeSalary(me)) start.tab = 'overview'
  const [ui, setUI] = useState<UI>({
    viewer: full ? 'Owner' : me.full_name, ...FILTERS_OFF, ...start, grp: '', delArm: false, from: null, calFocus: null, fresh: null, anim: 1,
  })

  // Keep the address bar in step with the screen, and follow Back/Forward.
  useEffect(() => {
    const path = pathFor(ui)
    if (path !== window.location.pathname) history.pushState(null, '', path + window.location.search)
  }, [ui.tab, ui.taskEdit, ui.editId, ui.cDiv, ui.teamSub, ui.attSub, ui.taskSub, ui.propId, ui.cliId, ui.leadId, ui.docId, ui.docSub, ui.cClient, ui.fClient, ui.ovTab]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const pop = () => setUI((s) => {
      const p = parsePath()
      if (p.tab === 'team' && !full) p.tab = 'overview'
      if ((p.tab === 'proposals' || p.tab === 'clientList' || p.tab === 'leads' || p.tab === 'documents') && !canSeeProposals(me)) p.tab = 'overview'
      p.attSub = fixAtt(p.attSub, me.is_owner, look)
      if (p.ovTab === 'team' && !full) p.ovTab = 'today'
      if ((p.taskSub === 'load' || p.taskSub === 'perf') && !full) p.taskSub = 'list'
      if (p.tab === 'clients' && !seesCal) p.tab = 'overview'
      if (p.tab === 'salary' && !api.canSeeSalary(me)) p.tab = 'overview'
      const moved = p.tab !== 'tasks' || p.fClient !== s.fClient || p.taskSub !== s.taskSub
      return { ...s, ...(moved && p.taskEdit === null ? FILTERS_OFF : {}), ...p, from: s.from === 'tasks' ? null : s.from, delArm: false, anim: s.anim + 1 }
    })
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [full, me.is_owner, seesCal, look])
  // Tasks as loaded; `owners` (the people's names) is filled in from owner_ids when read.
  const [rawTasks, setTasks] = useState<Task[]>([])
  /** Deleted a month after completion: only for counting, never to open or change. */
  const [rawPast, setPast] = useState<Task[]>([])
  const [tasksErr, setTasksErr] = useState('')
  const [content, setContent] = useState<ContentEntry[]>([])
  // Status changes of every task and entry (time tracking, Performance); loaded with the tasks.
  const [statusLog, setStatusLog] = useState<Map<string, api.HistoryRow[]>>(new Map())
  // 'db' once content_entries exists (07_content.sql); 'local' keeps the old in-browser storage until then.
  const [cMode, setCMode] = useState<'loading' | 'db' | 'local'>('loading')
  const cModeRef = useRef(cMode)
  cModeRef.current = cMode
  const [members, setMembers] = useState<Profile[]>([])
  const [membersErr, setMembersErr] = useState('')
  const [invites, setInvites] = useState<Invite[]>([])
  const [directory, setDirectory] = useState<DirectoryEntry[]>([])
  const [saved, setSaved] = useState(0)
  const uiRef = useRef(ui)
  uiRef.current = ui

  // Team members (name -> role). Full access: approved accounts. Others: the team directory
  // (assigners) or just themselves.
  const PEOPLE = useMemo(() => {
    const p: Record<string, string> = {}
    if (full) members.forEach((m) => { if (m.status === 'approved' && !m.is_owner) p[m.full_name] = m.role_title })
    else {
      if (assigner) directory.forEach((d) => { p[d.full_name] = d.role_title })
      p[me.full_name] = p[me.full_name] || me.role_title
    }
    return p
  }, [full, assigner, members, directory, me])

  // Names <-> ids for assigning tasks.
  const names = useMemo(() => {
    const nameById: Record<string, string> = {}
    const idByName: Record<string, string> = {}
    const roleById: Record<string, string> = {}
    const list: Array<Pick<Profile, 'id' | 'full_name' | 'role_title' | 'status' | 'is_owner'>> = full
      ? members
      : directory.map((d) => ({ ...d, status: 'approved' as const, is_owner: false }))
    if (!full && !list.some((m) => m.id === me.id)) list.push(me)
    list.forEach((m) => {
      roleById[m.id] = m.role_title
      if (m.is_owner) { nameById[m.id] = m.full_name; return } // shown by name, never assignable
      nameById[m.id] = m.full_name
      if (m.status === 'approved') idByName[m.full_name] = m.id
    })
    return { nameById, idByName, roleById }
  }, [full, members, directory, me])
  const namesRef = useRef(names)
  namesRef.current = names
  const named = useCallback((t: Task) => {
    const owners = t.owner_ids.map((id) => names.nameById[id] || 'Former member')
    return owners.join('|') === t.owners.join('|') ? t : { ...t, owners }
  }, [names])
  const tasks = useMemo(() => rawTasks.map(named), [rawTasks, named])
  /** Tasks plus what is kept of deleted ones: for reports and totals. */
  const allTasks = useMemo(() => {
    const here = new Set(tasks.map((t) => t.id))
    return [...tasks, ...rawPast.filter((t) => !here.has(t.id)).map(named)]
  }, [tasks, rawPast, named])

  const fromRow = useCallback((r: TaskRow): Task => ({
    id: r.id, title: r.title || '', client: r.client || '', service: r.service,
    owner_ids: [r.owner_id, ...(r.co_owner_ids || [])].filter((x): x is string => !!x), owners: [],
    roles: [r.assignee_role, ...(r.co_roles || [])].filter((x): x is string => !!x), created_by: r.created_by, status: r.status, delivered: r.status === STAT[4] && r.delivery !== 'Not delivered', notes: r.notes || '', comments: [],
    due: isoToOff(r.due), done: r.done_on ? isoToOff(r.done_on) : null, created: tsToOff(r.created_at), cadence: r.cadence,
    time: (r.due_time || '').slice(0, 5), reminder: r.reminder_minutes ?? 30,
    stage: r.stage || '', contentId: r.content_id ?? null, label: r.label || '', createdAt: r.created_at,
    format: r.format ?? null, shared: !!r.shared_at, completedAt: r.completed_at || '',
  }), [])

  const boxOn = useRef<{ task: (id: number) => void; content: () => void; reloadTasks: () => void; reloadContent: () => void } | null>(null)
  const tBox = useRef<Outbox<TaskRow> | null>(null)
  const cBox = useRef<Outbox<api.ContentRow> | null>(null)
  if (!tBox.current) {
    const offline = () => toast('Not saved yet: the connection dropped. It will keep trying, so leave this open.')
    const no = (why: string) => toast('This change was not saved: ' + (why === 'Not allowed' ? 'you do not have permission to change it.' : why))
    tBox.current = new Outbox<TaskRow>('shaff-unsent-tasks-' + me.id, api.updateTask, { saved: (id) => boxOn.current?.task(id), offline, refused: (w) => { no(w); setTimeout(() => boxOn.current?.reloadTasks(), 0) } })
    cBox.current = new Outbox<api.ContentRow>('shaff-unsent-content-' + me.id, api.canEditContent(me) ? api.updateContent : api.setContentStatus, { saved: () => boxOn.current?.content(), offline, refused: (w) => { no(w); setTimeout(() => boxOn.current?.reloadContent(), 0) } })
  }

  const loadTasks = useCallback(async () => {
    const box = tBox.current!
    try {
      if (box.busy()) await box.flush() // e.g. a change made just before a refresh
      let rows: TaskRow[], cms: CommentRow[], seq: number, tries = 0
      // Something was edited or saved while the list was on its way: read it again.
      do { seq = box.seq; [rows, cms] = await Promise.all([api.listTasks(), api.listComments()]) } while (seq !== box.seq && ++tries < 3)
      const unsent = box.unsent()
      const list = rows.map((x) => fromRow(unsent[x.id] ? { ...x, ...unsent[x.id] } : x))
      if (api.tasksHaveStage) useNewServices()
      const byId = new Map(list.map((t) => [t.id, t]))
      cms.forEach((c) => byId.get(c.task_id)?.comments.push(fromComment(c)))
      setTasks(list)
      setTasksErr('')
      api.allHistory().then(setStatusLog).catch(() => {})
      if (api.tasksHaveClear) api.listPastTasks().then((l) => { if (l) setPast(l.map((r) => ({ ...fromRow(r), delivered: true }))) }).catch(() => {})
    } catch {
      setTasksErr('Could not load tasks. Check your connection and refresh the page.')
    }
  }, [fromRow])

  const refreshMembers = useCallback(async () => {
    try {
      const [m, inv] = await Promise.all([api.listMembers(), api.listInvites()])
      setMembers(m)
      setInvites(inv)
      setMembersErr('')
      return m
    } catch {
      setMembersErr('Could not load members. Check your connection and try again.')
      return null
    }
  }, [])

  // Google Calendar: after a save, update the calendar a few seconds later (once per burst of edits).
  const [cal, setCal] = useState<{ ready: boolean; connected: boolean; email: string; ids: string[] }>({ ready: false, connected: false, email: '', ids: [] })
  const calRef = useRef(cal)
  calRef.current = cal
  const loadCal = useCallback(async () => {
    const [m, ids] = await Promise.all([api.myCalendar(), api.calendarConnectedIds()])
    setCal({ ready: !!m, connected: !!m?.connected, email: m?.google_email || '', ids })
  }, [])
  const syncTimers = useRef<Record<string, number>>({})
  const syncSoon = useCallback((source: 'task' | 'meeting' | 'leave', id: number, wait = 3000) => {
    if (!calRef.current.ready || !calRef.current.ids.length) return
    const k = source + id
    clearTimeout(syncTimers.current[k])
    syncTimers.current[k] = window.setTimeout(() => {
      api.gcalSync(source, id).then((r) => {
        const bad = r.results?.find((x) => !x.ok && x.reason !== 'not_connected')
        if (bad) toast('Saved, but Google Calendar refused it: ' + (bad.detail || bad.reason) + '.')
      }).catch((e) => toast('Saved, but could not reach Google Calendar: ' + (e as Error).message))
    }, wait)
  }, [])

  // Tasks deleted a month after completion: take their events out of Google Calendar too (once per visit).
  const swept = useRef(false)
  useEffect(() => {
    if (swept.current || !cal.ready || !assigner) return
    swept.current = true
    api.leftoverTaskEvents().then(async (ids) => { for (const id of ids) await api.gcalSync('task', id) }).catch(() => {})
  }, [cal.ready, assigner])

  // Edits are batched per item and sent shortly after you stop typing (outbox.ts).
  boxOn.current = {
    task: (id) => { setSaved((n) => n + 1); syncSoon('task', id) },
    content: () => setSaved((n) => n + 1),
    // Show what is really saved again.
    reloadTasks: () => { loadTasks() },
    reloadContent: () => { loadContent() },
  }
  const tasksRef = useRef<Task[]>([])
  const linkRef = useRef<{ fromTask: (t: Task, status: string) => void; fromCopy: (copyId: number, status: string) => void }>({ fromTask: () => {}, fromCopy: () => {} })
  const flushT = useCallback(() => tBox.current!.flush(), [])
  /** Typing waits half a second; a new status or label is sent straight away. */
  const queueT = useCallback((id: number, patch: Partial<TaskRow>) => {
    tBox.current!.queue(id, patch, 'status' in patch || 'label' in patch ? 50 : 500)
  }, [])
  const hasPending = useCallback(() => tBox.current!.busy() || cBox.current!.busy(), [])

  // Content: in the database (07_content.sql), or in this browser until that is set up.
  const contentRef = useRef(content)
  contentRef.current = content
  const canEditC = api.canEditContent(me)
  const cTimer = useRef<number | undefined>(undefined)
  const flushC = useCallback(async () => (cModeRef.current === 'db' ? cBox.current!.flush() : true), [])
  const saveCNow = useCallback(() => {
    if (cModeRef.current === 'local') { try { localStorage.setItem(CKEY, JSON.stringify(contentRef.current)) } catch { /* storage full or blocked */ } }
    else if (cBox.current!.busy()) flushC()
  }, [flushC])
  useEffect(() => {
    if (cMode !== 'local') return
    clearTimeout(cTimer.current)
    cTimer.current = window.setTimeout(saveCNow, 300)
  }, [content, saveCNow, cMode])

  const fromCRow = (r: api.ContentRow): ContentEntry => ({
    id: r.id, kind: r.kind, title: r.title, client: r.client, format: r.format, platform: r.platform, author: r.author,
    date: r.publish_date || '', status: normStatus(r.kind, r.status), body: r.body, links: r.links || [], ideaId: r.idea_id, label: r.label || '', week: r.calendar_week ?? null, calMonth: r.calendar_month || '', createdAt: r.created_at,
    created: r.created_at ? iso(isoToOff(new Date(r.created_at).toLocaleDateString('en-CA'))) : '',
  })
  const toCRow = (c: Partial<ContentEntry>): Partial<api.ContentRow> => {
    const r: Partial<api.ContentRow> = {}
    for (const [k, v] of Object.entries(c)) {
      if (k === 'id' || k === 'created' || k === 'createdAt' || k === 'calMonth') continue
      if (k === 'week') { if (api.contentHasWeek && v) r.calendar_week = v as number; continue }
      if (k === 'date') r.publish_date = (v as string) || null
      else if (k === 'ideaId') r.idea_id = v as number | null
      else (r as Record<string, unknown>)[k] = v
    }
    return r
  }

  const loadContent = useCallback(async () => {
    let rows: api.ContentRow[] = []
    const box = cBox.current!
    try {
      if (box.busy()) await box.flush()
      let seq: number, tries = 0
      do { seq = box.seq; rows = await api.listContent() } while (seq !== box.seq && ++tries < 3)
      const unsent = box.unsent()
      rows = rows.map((x) => (unsent[x.id] ? { ...x, ...unsent[x.id] } : x))
    } catch (e) {
      if (/content_entries|schema cache|does not exist/i.test(String((e as Error)?.message))) { setCMode('local'); setContent(loadC()) }
      return
    }
    // First time on the database: move anything saved in this browser into it.
    const local = loadC()
    if (local.length && canEditC) {
      const idMap = new Map<number, number>()
      const ordered = [...local.filter((c) => c.kind === 'ideation'), ...local.filter((c) => c.kind !== 'ideation')]
      let moved = 0
      for (const c of ordered) {
        try {
          const r = await api.createContent({ ...(toCRow({ ...c, ideaId: c.ideaId ? idMap.get(c.ideaId) ?? null : null }) as Omit<api.ContentRow, 'id'>) })
          idMap.set(c.id, r.id); rows.unshift(r); moved++
        } catch { /* keep going */ }
      }
      if (moved === local.length) localStorage.removeItem(CKEY)
      if (moved) toast('Moved ' + moved + ' content entr' + (moved === 1 ? 'y' : 'ies') + ' from this browser into the shared database.')
    }
    setCMode('db')
    setContent(rows.map(fromCRow))
  }, [canEditC]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Add a content entry; returns it with its id. */
  const createC = useCallback(async (c: Omit<ContentEntry, 'id'>): Promise<ContentEntry> => {
    if (cModeRef.current !== 'db') { const e = { ...c, id: Date.now() }; setContent((l) => [e, ...l]); return e }
    const e = fromCRow(await api.createContent(toCRow(c) as Omit<api.ContentRow, 'id'>))
    setContent((l) => [e, ...l])
    return e
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const patchC = useCallback((id: number, patch: Partial<ContentEntry>, quiet = false) => {
    const was = contentRef.current.find((c) => c.id === id)
    if (!quiet && patch.status && was?.kind === 'copy' && was.status !== patch.status) linkRef.current.fromCopy(id, patch.status)
    setContent((l) => l.map((c) => (c.id === id ? { ...c, ...patch } : c)))
    setSaved((n) => n + 1)
    if (cModeRef.current !== 'db') return
    cBox.current!.queue(id, toCRow(patch), 'status' in patch || 'label' in patch ? 50 : 500)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  /** Put a copy on its client's calendar (week 1-4), or take it off (null). Gives back what to tell the person; throws the reason when it did not work. */
  const placeC = useCallback(async (id: number, week: number | null, date: string, month = ''): Promise<string> => {
    if (cModeRef.current !== 'db' || !api.contentHasWeek) return ''
    if (!(await flushC())) throw new Error('the last change could not be saved.') // the calendar takes the name, client and format from the database
    try {
      const to = await placeContent(id, week, week ? (!date && month) || monthFor(date, week) : null)
      setContent((l) => l.map((c) => (c.id === id ? { ...c, week, calMonth: to.month || '' } : c)))
      return week ? `On the calendar: ${monthName(to.month!, 1)}, Week ${week}.` : 'Taken off the calendar.'
    } catch (e) {
      const { code, message } = e as { code?: string; message?: string }
      throw new Error(code === 'P0001' && message ? message.replace(/\.?$/, '.') : 'check your connection and try again.')
    }
  }, [flushC])
  const removeC = useCallback(async (id: number) => {
    if (cModeRef.current === 'db') { cBox.current!.drop(id); await api.deleteContent(id) }
    setContent((l) => l.filter((c) => c.id !== id))
  }, [])

  const canEditT = useCallback((t: Task) =>
    ui.viewer === 'Owner' || t.owner_ids.includes(me.id) || t.created_by === me.id || t.roles.includes(me.role_title), [ui.viewer, me])

  const set = useCallback((p: Partial<UI>, animate = false) => {
    setUI((s) => ({ ...s, ...p, ...(p.tab === 'clients' && !seesCal ? { tab: s.tab } : {}), anim: animate ? s.anim + 1 : s.anim }))
  }, [seesCal])

  /** Drill down from a number or label to the matching list (or open one task/entry). */
  const go = useCallback((tab: Tab, p: GoParams = {}, keepFrom = true) => {
    const { open, edit, ...rest } = p
    // Ideas and copy are listed on the Tasks board.
    if (tab === 'content' && edit === undefined) {
      tab = 'tasks'
      if (rest.cDiv) rest.fService = rest.cDiv === 'copy' ? 'Copywriting' : 'Ideation'
    }
    setUI((s) => ({
      ...s, ...FILTERS_OFF, ...rest, tab: tab === 'clients' && !seesCal ? 'overview' : tab,
      taskSub: rest.taskSub ?? (tab === 'tasks' ? 'list' : s.taskSub),
      taskEdit: open ?? null, editId: edit ?? null, delArm: false,
      from: keepFrom && (s.tab === 'overview' || s.tab === 'team') ? s.tab : null,
      anim: s.anim + 1,
    }))
    window.scrollTo(0, 0)
  }, [seesCal])

  const resetFilters = useCallback(() => setUI((s) => ({ ...s, ...FILTERS_OFF })), [])

  /** Completed and Shared with client are both finished; only Shared with client is delivered. Sets n.delivered and returns what to save. */
  const delivery = (t: Task, n: Task, onlyCompleted: boolean): Partial<TaskRow> => {
    if (!isDone(n) || onlyCompleted) n.shared = false
    if (!isDone(n)) { n.delivered = false; return api.tasksHaveDelivery && isDone(t) ? { delivery: null } : {} }
    n.delivered = !onlyCompleted
    if (!api.tasksHaveDelivery || (isDone(t) && t.delivered === n.delivered)) return {}
    return { delivery: n.delivered ? 'Delivered to client' : 'Not delivered' }
  }

  /** The countdown starts when a task becomes completed and stops when it is opened again (as in the database). */
  const stamp = (t: Task, n: Task) => { n.completedAt = !isCleared(n) ? '' : isCleared(t) ? t.completedAt : new Date().toISOString(); return n }

  /** Change one field of the open task (and save it). */
  const setTField = useCallback((f: string, v: string) => {
    setTasks((list) => list.map((t) => {
      if (t.id !== ui.taskEdit || !canEditT(t)) return t
      const n = { ...t }
      let patch: Partial<TaskRow>
      if (f === 'due') {
        if (!v) return t
        n.due = isoToOff(v)
        patch = { due: iso(n.due) }
      } else if (f === 'status' || f === 'stage') {
        // Stage and status move together: a stage sets its status, a status picks a matching stage.
        if (f === 'stage') { n.stage = v; n.status = statusOfStage(n.service, v) || n.status } else { n.status = v === COMPLETED ? STAT[4] : v; n.stage = stageOf(n) }
        n.done = isDone(n) ? 0 : null
        patch = { status: n.status, done_on: n.done == null ? null : iso(n.done), ...(api.tasksHaveStage ? { stage: n.stage || null } : {}), ...delivery(t, n, f === 'stage' ? !assigner : v === COMPLETED) }
        // A new status replaces the old label (Needs attention, Next in line, ...).
        if (api.tasksHaveLabel && n.label) { n.label = ''; patch.label = '' }
        linkRef.current.fromTask(n, n.status)
      } else if (f === 'service') {
        n.service = v
        n.stage = stageOf({ service: v, status: n.status })
        patch = { service: v, ...(api.tasksHaveStage ? { stage: n.stage || null } : {}) }
      } else if (f === 'time') {
        n.time = v
        patch = { due_time: v || null }
      } else if (f === 'reminder') {
        n.reminder = +v
        patch = { reminder_minutes: +v }
      } else {
        (n as unknown as Record<string, string>)[f] = v
        if (f === 'client' && clientKey(v) !== clientKey(t.client)) n.shared = false // as in the database
        patch = { [f]: v } as Partial<TaskRow>
      }
      queueT(n.id, patch)
      return stamp(t, n)
    }))
  }, [ui.taskEdit, canEditT, queueT, assigner])

  /** Tick or untick a person (by id) or a role on the open task. Until 28a has been run, a tick replaces the last one. */
  const pickWho = useCallback((kind: 'person' | 'role', v: string) => {
    const many = api.tasksHaveTeam
    const roleOf = (id: string) => { const r = namesRef.current.roleById[id] || ''; return api.ROLES.includes(r) ? r : '' }
    setTasks((list) => list.map((t) => {
      if (t.id !== ui.taskEdit || !canEditT(t)) return t
      let ids = t.owner_ids, roles = t.roles
      if (kind === 'person') {
        const r = roleOf(v)
        if (ids.includes(v)) {
          // Their role goes with them, unless someone else on the task has it.
          ids = ids.filter((x) => x !== v)
          if (!ids.some((x) => roleOf(x) === r)) roles = roles.filter((x) => x !== r)
        } else {
          ids = many ? [...ids, v] : [v]
          if (r) roles = many ? [...new Set([...roles, r])] : [r]
        }
      } else if (roles.includes(v)) {
        roles = roles.filter((x) => x !== v)
        ids = ids.filter((x) => roleOf(x) !== v)
      } else {
        roles = many ? [...roles, v] : [v]
        if (!many) ids = ids.filter((x) => roleOf(x) === v)
      }
      queueT(t.id, { owner_id: ids[0] || null, assignee_role: roles[0] || null, ...(many ? { co_owner_ids: ids.slice(1), co_roles: roles.slice(1) } : {}) })
      return { ...t, owner_ids: ids, roles }
    }))
  }, [ui.taskEdit, canEditT, queueT])
  /** My role is on the task and nobody with that role has been picked yet. */
  const waitsForMe = useCallback((t: Task) => t.roles.includes(me.role_title) && !t.owner_ids.includes(me.id)
    && (api.tasksHaveTeam ? !t.owner_ids.some((id) => names.roleById[id] === me.role_title) : !t.owner_ids.length), [me, names])

  /** Change a task's status from the list. */
  const setStatus = useCallback((id: number, status: string, quiet = false) => {
    setTasks((list) => list.map((t) => {
      if (t.id !== id || !canEditT(t)) return t
      const n = { ...t, status: status === COMPLETED ? STAT[4] : status }
      // A new status replaces the old label, as in setTField.
      const clear = api.tasksHaveLabel && !!t.label && t.status !== status
      if (clear) n.label = ''
      n.stage = stageOf(n)
      n.done = isDone(n) ? 0 : null
      queueT(id, { status: n.status, done_on: n.done == null ? null : iso(n.done), ...(api.tasksHaveStage ? { stage: n.stage || null } : {}), ...(clear ? { label: '' } : {}), ...delivery(t, n, status === COMPLETED) })
      if (!quiet) linkRef.current.fromTask(n, n.status)
      return stamp(t, n)
    }))
  }, [canEditT, queueT])

  /** Only the calendar owner's "Shared with client" goes through the client calendar; before 36_share_to_calendar.sql nobody's does. */
  const sharesToCalendar = calOwner && api.tasksHaveShare
  /** Put one task on its client's calendar and complete it. Throws a message to show; then nothing was changed. */
  const shareOne = useCallback(async (id: number) => {
    const t = tasksRef.current.find((x) => x.id === id)
    if (!t) throw new Error('This task no longer exists.')
    const format = formatOf(t)
    if (format === null) throw new Error('Choose the Format first (Reel, Carousel, Static or Story, or Not a post).')
    try {
      const to = await shareToCalendar(id, format)
      const n: Task = { ...t, status: STAT[4], delivered: true, shared: true, done: isDone(t) && t.done !== null ? t.done : 0, label: '', format }
      setTasks((l) => l.map((x) => (x.id === id ? stamp(x, { ...x, status: n.status, delivered: true, shared: true, done: n.done, label: '', format }) : x)))
      linkRef.current.fromTask(n, n.status)
      syncSoon('task', id)
      return { ...to, task: n }
    } catch (e) {
      const { code, message } = e as { code?: string; message?: string }
      throw new Error(code === 'P0001' && message ? message.replace(/\.?$/, '.') : 'Could not share it, so it is not completed. Check your connection and try again.')
    }
  }, [syncSoon])
  const sharing = useRef(false)
  /** "Shared with client": share the task, then open that client's calendar on its week. False (with the reason on screen) when it did not work. */
  const shareTask = useCallback(async (id: number): Promise<boolean> => {
    if (sharing.current) return false
    sharing.current = true
    try {
      await new Promise((r) => setTimeout(r, 0)) // let the last edit land, then save it: the calendar takes the name from the database
      if (!(await flushT())) return false // the reason is already on screen
      const { task: t, calendar_id, month_no, week_no } = await shareOne(id)
      setUI((s) => ({
        ...s, ...FILTERS_OFF, tab: 'clients', taskEdit: null, editId: null, delArm: false, fresh: null, from: null, anim: s.anim + 1,
        calFocus: { id: calendar_id, client: t.client.trim(), month: month_no, week: week_no },
      }))
      window.scrollTo(0, 0)
      toast(week_no ? `“${t.title.trim()}” is on the calendar: ${monthName(iso(t.due), 1)}, W${week_no}. Task completed.` : 'Task completed. It is not a post, so nothing was added to the calendar.')
      return true
    } catch (e) { toast((e as Error).message); return false } finally { sharing.current = false }
  }, [flushT, shareOne])

  // A "Write copy" task and its copy always show the same stage (lib.COPY_TO_TASK): changing one changes the other.
  tasksRef.current = rawTasks
  linkRef.current = {
    fromTask: (t, status) => {
      const cp = copyFor(t, contentRef.current)
      const want = TASK_TO_COPY[status]
      if (cp && want && cp.status !== want) patchC(cp.id, { status: want }, true)
    },
    fromCopy: (copyId, status) => {
      const want = COPY_TO_TASK[status]
      if (!want) return
      tasksRef.current.filter((t) => t.status !== want && copyFor(t, contentRef.current)?.id === copyId && canEditT(t)).forEach((t) => setStatus(t.id, want === STAT[4] && !assigner ? COMPLETED : want, true))
    },
  }
  // Older pairs that disagree (e.g. task Approved, copy still To write): once, the one further along wins.
  const reconciled = useRef(false)
  useEffect(() => {
    if (reconciled.current || ui.viewer !== 'Owner' || !rawTasks.length || !content.length) return
    reconciled.current = true
    for (const t of rawTasks) {
      const cp = copyFor(t, content)
      if (!cp || COPY_TO_TASK[cp.status] === t.status) continue
      if (STAT.indexOf(t.status) > CSTAT.indexOf(cp.status)) { if (TASK_TO_COPY[t.status]) patchC(cp.id, { status: TASK_TO_COPY[t.status] }, true) }
      else if (COPY_TO_TASK[cp.status]) setStatus(t.id, COPY_TO_TASK[cp.status], true)
    }
  }, [rawTasks, content, ui.viewer]) // eslint-disable-line react-hooks/exhaustive-deps

  /** The next code from what this person can see (instant). */
  const codeNow = useCallback((client: string, format: string, except = '', month?: string) =>
    nextCode(codedList(contentRef.current, tasksRef.current), client, format, except, month), [])
  /** The same, checked against everything in the database, so a number someone else used is not given again. */
  const codeFor = useCallback(async (client: string, format: string, except = '', month?: string) => {
    const code = codeNow(client, format, except, month)
    const n = code ? await api.nextCodeNumber(client, format, except).catch(() => null) : null
    return n ? withNumber(code, n) : code
  }, [codeNow])

  // What a new task looked like when it was opened: left with only its automatic code, it is thrown away.
  const draftRef = useRef('')
  const draftSnap = (t: Task) => JSON.stringify([t.id, t.title, t.client, t.service, t.owner_ids, t.roles, t.due, t.time, t.notes, t.label, t.status])
  const isBlankDraft = useCallback((t: Task) => !t.title.trim() || draftSnap(t) === draftRef.current, [])

  /** Start a new task, for the given client or the one in the filters. */
  const newTask = useCallback(async (folderClient?: string) => {
    const { idByName } = namesRef.current
    const person = ui.fPerson
    const role = ui.fRole
    const client = folderClient ?? (ui.fClient === NO_CLIENT ? '' : ui.fClient)
    const row = await api.createTask({
      title: await codeFor(client, CODED[SERV[0]]), client, service: SERV[0],
      owner_id: assigner ? (idByName[person] || null) : me.id,
      assignee_role: assigner
        ? ((person && api.ROLES.includes(PEOPLE[person]) ? PEOPLE[person] : role) || null)
        : (api.ROLES.includes(me.role_title) ? me.role_title : null),
      status: 'To do', cadence: 'Weekly', due: iso(3),
    })
    const nt = fromRow(row)
    draftRef.current = draftSnap(nt)
    setTasks((l) => [nt, ...l])
    set({ taskEdit: nt.id, delArm: false, fresh: 't' + nt.id, ...(folderClient !== undefined ? { tab: 'tasks' as const, taskSub: 'list' as const, from: null } : {}) }, true)
    window.scrollTo(0, 0)
    return nt.id
  }, [ui.fClient, ui.fPerson, ui.fRole, assigner, me, PEOPLE, fromRow, set, codeFor])

  /** A task given to one person from elsewhere in the app (e.g. "write the copy" when an idea moves to copywriting). */
  const assignTask = useCallback(async (t: { title: string; client: string; person: string; due: string; notes: string; contentId?: number }) => {
    const id = namesRef.current.idByName[t.person] || (t.person === me.full_name ? me.id : null)
    const row = await api.createTask({
      title: t.title, client: t.client, service: 'Content', owner_id: id,
      assignee_role: api.ROLES.includes(PEOPLE[t.person]) ? PEOPLE[t.person] : null,
      status: 'To do', cadence: 'Weekly', due: t.due || iso(3), notes: t.notes,
      ...(api.tasksHaveStage && t.contentId ? { content_id: t.contentId } : {}),
    })
    const nt = { ...fromRow(row), contentId: t.contentId ?? null }
    setTasks((l) => [nt, ...l])
    return nt
  }, [me, PEOPLE, fromRow])

  /** Leave a task or content editor: back to where you came from (Overview/Team) or the list. */
  const closeEditor = useCallback(() => {
    const from = uiRef.current.from
    if (from) { setUI((s) => ({ ...s, tab: from, taskEdit: null, editId: null, delArm: false, fresh: null, from: null, anim: s.anim + 1 })); window.scrollTo(0, 0); return }
    setUI((s) => {
      // An idea or copy opened from its own address: back to that client's board.
      const c = s.tab === 'content' ? contentRef.current.find((x) => x.id === s.editId) : undefined
      const board = s.tab === 'content' ? { tab: 'tasks' as const, taskSub: 'list' as const, fClient: s.cClient || (c ? c.client.trim() || NO_CLIENT : '') } : {}
      return { ...s, ...board, taskEdit: null, editId: null, delArm: false, fresh: null, anim: s.anim + 1 }
    })
    window.scrollTo(0, 0)
  }, [])

  // Left a new draft another way (menu, Back button): forget it, and remove it if it is still empty.
  useEffect(() => {
    const f = ui.fresh
    if (!f) return
    const open = f[0] === 't' ? ui.taskEdit : ui.editId
    if (open === +f.slice(1)) return
    setUI((s) => ({ ...s, fresh: null }))
    const id = +f.slice(1)
    if (f[0] === 't') {
      const t = rawTasks.find((x) => x.id === id)
      if (t && isBlankDraft(t)) { tBox.current!.drop(id); api.deleteTask(id).then(() => setTasks((l) => l.filter((x) => x.id !== id))).catch(() => {}) }
    } else {
      const c = contentRef.current.find((x) => x.id === id)
      if (c && isAutoTitle(c.title) && !c.body.trim()) removeC(id).catch(() => {})
    }
  }, [ui.fresh, ui.taskEdit, ui.editId]) // eslint-disable-line react-hooks/exhaustive-deps

  /** Put your own name on a task meant for your whole role. */
  const claimTask = useCallback((id: number) => {
    const now = tasksRef.current.find((t) => t.id === id)?.owner_ids || []
    setTasks((l) => l.map((t) => (t.id === id ? { ...t, owner_ids: [...now, me.id] } : t)))
    queueT(id, now.length ? { co_owner_ids: [...now.slice(1), me.id] } : { owner_id: me.id })
    flushT()
    toast("It's yours. Good luck!")
  }, [me, queueT, flushT])

  const removeTask = useCallback(async (id: number, msg = 'Task deleted') => {
    tBox.current!.drop(id)
    await api.deleteTask(id)
    syncSoon('task', id, 0)
    setTasks((l) => l.filter((x) => x.id !== id))
    set({ taskEdit: null, delArm: false, fresh: null }, true)
    if (msg) toast(msg)
  }, [set])

  const postComment = useCallback(async (taskId: number, text: string, parent: number | null) => {
    const row = await api.addComment(taskId, text, parent)
    setTasks((l) => l.map((t) => (t.id === taskId ? { ...t, comments: [...t.comments, fromComment(row)] } : t)))
    toast('Comment posted')
  }, [])

  const removeComment = useCallback(async (taskId: number, id: number) => {
    await api.deleteComment(id)
    setTasks((l) => l.map((t) => (t.id === taskId ? { ...t, comments: t.comments.filter((c) => c.id !== id && c.parent !== id) } : t)))
  }, [])

  /** Change one field of the open content entry. People outside the content team: label and status only. */
  const setCField = useCallback((f: keyof ContentEntry, v: unknown) => {
    if (ui.editId !== null && (canEditC || f === 'label' || f === 'status')) patchC(ui.editId, { [f]: v } as Partial<ContentEntry>)
  }, [ui.editId, patchC, canEditC])

  // Live: when anyone changes a task or content (on any device), reload them here. Needs the tables in
  // Supabase's realtime publication (24_workflow.sql); until then the Overview reloads every minute.
  useEffect(() => {
    let t: number | undefined
    const kick = () => {
      clearTimeout(t)
      t = window.setTimeout(() => {
        if (hasPending() || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) return
        if (uiRef.current.taskEdit === null) loadTasks()
        if (uiRef.current.editId === null && cModeRef.current === 'db') loadContent()
      }, 1200)
    }
    const ch = api.sb.channel('live-work')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, kick)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'content_entries' }, kick)
      .subscribe()
    return () => { clearTimeout(t); api.sb.removeChannel(ch) }
  }, [loadTasks, loadContent]) // eslint-disable-line react-hooks/exhaustive-deps

  // Before the tab closes or hides, send unsaved edits.
  useEffect(() => {
    const vis = () => {
      if (document.hidden) {
        if (hasPending()) flushT()
        saveCNow()
      } else if (!hasPending() && !(document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) {
        // Back on the tab: pick up what teammates changed meanwhile (unless a task is open).
        if (uiRef.current.taskEdit === null) loadTasks()
        if (uiRef.current.editId === null && cModeRef.current === 'db') loadContent()
      }
    }
    const hide = () => { if (hasPending()) flushT(); saveCNow() }
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('pagehide', hide)
    return () => { document.removeEventListener('visibilitychange', vis); window.removeEventListener('pagehide', hide) }
  }, [flushT, saveCNow, loadTasks, loadContent])

  const ownerName = full ? me.full_name : 'Owner'

  // Punch in/out and status (supabase/06_attendance.sql). ok=false until it loads (or if not set up).
  const [punch, setPunch] = useState<{ open: AttendanceRow | null; status: StatusRow | null; ok: boolean }>({ open: null, status: null, ok: false })
  const [attTick, setAttTick] = useState(0)
  const loadPunch = useCallback(async () => {
    try { const r = await api.myOpenPunch(me.id); setPunch({ ...r, ok: true }) } catch { setPunch((p) => ({ ...p, ok: false })) }
  }, [me.id])
  // Leave requests waiting for the Founder (owner accounts only).
  const [leavePending, setLeavePending] = useState(0)
  const [leaveTick, setLeaveTick] = useState(0)
  const loadLeavePending = useCallback(async () => {
    if (!me.is_owner) return
    try { setLeavePending((await api.listLeave()).filter((r) => r.status === 'Pending').length) } catch { /* not set up yet */ }
  }, [me.is_owner])
  const leaveChanged = useCallback(() => { setLeaveTick((t) => t + 1); loadLeavePending() }, [loadLeavePending])

  const punchAction = useCallback(async (what: 'in' | 'out' | WorkStatus) => {
    if (what === 'in') await api.punchIn()
    else if (what === 'out') await api.punchOut()
    else await api.setWorkStatus(what)
    await loadPunch()
    setAttTick((t) => t + 1)
  }, [loadPunch])

  return {
    me, full, assigner, calOwner, look, seesCal, placeC, ownerName, ui, set, go, resetFilters,
    closeEditor, flushT, flushC, names, cal, loadCal, syncSoon,
    tasks, allTasks, tasksErr, loadTasks, canEditT, setTField, pickWho, waitsForMe, setStatus, sharesToCalendar, shareOne, shareTask, newTask, codeNow, codeFor, isBlankDraft, assignTask, claimTask, removeTask, postComment, removeComment, hasPending,
    content, statusLog, setCField, loadContent, createC, patchC, removeC, canEditC, cMode,
    members, membersErr, invites, refreshMembers, setDirectory,
    PEOPLE, saved,
    punch, loadPunch, punchAction, attTick,
    leavePending, loadLeavePending, leaveTick, leaveChanged,
  }
}

export type Store = ReturnType<typeof useStoreValue>
const Ctx = createContext<Store | null>(null)

export function StoreProvider({ me, children }: { me: Profile; children: ReactNode }) {
  const v = useStoreValue(me)
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>
}

export function useStore(): Store {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside StoreProvider')
  return s
}

/** Clients come from the work entered so far (no fixed list). */
export function useClients(): string[] {
  const { tasks, content } = useStore()
  return useMemo(() => {
    const seen = new Set<string>()
    for (const x of [...tasks, ...content]) { const c = (x.client || '').trim(); if (c) seen.add(c) }
    return [...seen].sort((a, b) => a.localeCompare(b))
  }, [tasks, content])
}
