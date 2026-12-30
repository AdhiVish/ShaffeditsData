// Supabase client and account/task helpers shared by every page.
import { createClient } from '@supabase/supabase-js'
import { config } from './config'
import { absUrl } from './routes'
import type { CommentRow, DirectoryEntry, Invite, Profile, TaskRow } from './types'

export const cfg = config

// Stay signed in on this device for 30 days from the moment you sign in (closing the app
// or the browser does not sign you out). After 30 days you are asked to sign in again.
const KEEP_DAYS = 30
const SINCE = 'shaff-signed-in-at'
const isSession = (key: string) => /-auth-token$/.test(key) // the sign-in itself, not its helper keys
const keepSignedIn = {
  getItem(key: string) {
    const at = Number(localStorage.getItem(SINCE) || 0)
    if (isSession(key) && at && Date.now() - at > KEEP_DAYS * 864e5) {
      localStorage.removeItem(key)
      localStorage.removeItem(SINCE)
      return null
    }
    return localStorage.getItem(key)
  },
  setItem(key: string, value: string) {
    if (isSession(key) && !localStorage.getItem(SINCE)) localStorage.setItem(SINCE, String(Date.now()))
    localStorage.setItem(key, value)
  },
  removeItem(key: string) {
    localStorage.removeItem(key)
    if (isSession(key)) localStorage.removeItem(SINCE)
  },
}

export const sb = createClient(config.supabaseUrl, config.supabaseKey, {
  auth: {
    storage: keepSignedIn,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    // Email links bring their tokens in the #hash (the forgot page reads it).
    flowType: 'implicit',
  },
})

// Agency roles: the same titles as the team on the website. Keep in sync with supabase/15_website_roles.sql.
//   FULL: see and manage everything. ASSIGNERS: can give tasks to anyone. CONTENT_EDITORS: edit ideas and copy.
//   SIGNUP_ROLES: what people can pick themselves on Create account (only roles that receive tasks).
//   ROLES: what full access can give someone (the Founder title comes only from an owner email).
// Whole titles only: "Web Developer & Paid Social Intern" must never count as the full-access title.
export const FOUNDER = 'Founder & Creative Director'
export const WEB_DEV = 'Web Developer & Search Marketing Specialist'
export const COORDINATOR = 'Content & Social Media Coordinator'
// Old titles stay accepted until supabase/15_website_roles.sql has renamed everyone.
const FULL = [FOUNDER, WEB_DEV, 'Founder', 'Developer']
const ASSIGNERS = [...FULL, COORDINATOR, 'Content Manager']
// Content & Social Media Interns ideate and write copy too, but cannot assign tasks.
export const CONTENT_INTERN = 'Content & Social Media Intern'
const CONTENT_EDITORS = [...ASSIGNERS, CONTENT_INTERN]
export const ROLES = [WEB_DEV, COORDINATOR, 'Video Editor', 'Graphic Designer', 'Web Developer & Paid Social Intern', 'Content & Social Media Intern']
export const SIGNUP_ROLES = ['Video Editor', 'Graphic Designer', 'Web Developer & Paid Social Intern', 'Content & Social Media Intern']
export const SERVICES = ['Content', 'Design', 'Video', 'Website', 'Meta Ads', 'Google Ads & SEO']

/** Founder & Creative Director and Web Developer & Search Marketing Specialist: see and manage everything. */
export function isFull(p: Profile | null): boolean {
  return !!p && (p.is_owner || FULL.includes(p.role_title))
}

/** Client calendars belong to this one account. The database enforces it (11_client_calendar.sql). */
export const CALENDAR_OWNER = 'hi@shaffedits.com'

/** Only hi@shaffedits.com, approved as owner, sees Client calendars. The app check only hides the
 *  screen; the database refuses everyone else whatever the app shows. */
export function isCalendarOwner(p: Profile | null): boolean {
  return !!p && p.is_owner && p.status === 'approved' && p.email.trim().toLowerCase() === CALENDAR_OWNER
}

/** Business page: Shafeeq (hi@) and Adhi only. */
export const BUSINESS_EMAILS = ['hi@shaffedits.com', 'adhi@shaffedits.com']
export function canSeeBusiness(p: Profile | null): boolean {
  return !!p && p.status === 'approved' && BUSINESS_EMAILS.includes(p.email.trim().toLowerCase())
}

/** Salary page: hi@shaffedits.com only, not Adhi. The database enforces it (41_salary.sql). */
export const canSeeSalary = isCalendarOwner

/** Full access and the Content & Social Media Coordinator: can give tasks to anyone. */
export function canAssign(p: Profile | null): boolean {
  return !!p && (p.is_owner || ASSIGNERS.includes(p.role_title))
}

const FIELDS = 'id, email, full_name, role_title, phone, services, status, is_owner, viewer, created_at'
const TASK_FIELDS = 'id, title, client, service, owner_id, assignee_role, created_by, status, cadence, due, done_on, notes, created_at'
const COMMENT_FIELDS = 'id, task_id, parent_id, author_id, author_name, body, created_at'
const INVITE_FIELDS = 'email, full_name, role_title, phone, services, created_at'

function must<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw r.error
  return r.data as T
}

/** The signed-in user's profile (any status), or null if not signed in. */
export async function currentProfile(): Promise<Profile | null> {
  const s = await sb.auth.getSession()
  const user = s.data.session?.user
  if (!user) return null
  return must(await sb.from('profiles').select(FIELDS).eq('id', user.id).maybeSingle()) as Profile | null
}

/** Full access only (enforced by the database): every member, newest first. */
export async function listMembers(): Promise<Profile[]> {
  return (must(await sb.from('profiles').select(FIELDS).order('created_at', { ascending: false })) as Profile[]) || []
}

/** Full access only: approve or reject a member. */
export async function setMemberStatus(id: string, status: 'approved' | 'rejected') {
  const s = await sb.auth.getSession()
  const me = s.data.session?.user
  const d = must(await sb.from('profiles')
    .update({ status, reviewed_at: new Date().toISOString(), reviewed_by: me ? me.id : null })
    .eq('id', id).select('id'))
  if (!d || !d.length) throw new Error('Not allowed')
}

/** Full access only: change a member's role. */
export async function setMemberRole(id: string, role: string) {
  const d = must(await sb.from('profiles').update({ role_title: role }).eq('id', id).select('id'))
  if (!d || !d.length) throw new Error('Not allowed')
}

/** Names and roles of approved team members (everyone signed in may read these). */
export async function teamDirectory(): Promise<DirectoryEntry[]> {
  return (must(await sb.rpc('team_directory')) as DirectoryEntry[]) || []
}

// Tasks and comments. The database decides what each person can see.
/** False until supabase/09_calendar.sql adds a time and reminder to tasks. */
export let tasksHaveTime = true
/** False until supabase/25_workflow.sql adds a stage and a copy link to tasks (and the new services). */
export let tasksHaveStage = true
/** False until supabase/26_task_board.sql adds a colour label to tasks. */
export let tasksHaveLabel = true
/** False until supabase/28a_shared_tasks.sql lets a task have several people and roles. */
export let tasksHaveTeam = true
/** False until supabase/31_one_status.sql keeps Completed apart from Shared with client. */
export let tasksHaveDelivery = true
/** False until supabase/36_share_to_calendar.sql connects tasks to the client calendars. */
export let tasksHaveShare = true
/** False until supabase/43_clear_completed.sql deletes completed tasks after one month. */
export let tasksHaveClear = true
export async function listTasks(): Promise<TaskRow[]> {
  for (;;) {
    const extra: string = (tasksHaveTime ? ', due_time, reminder_minutes' : '') + (tasksHaveStage ? ', stage, content_id' : '') + (tasksHaveLabel ? ', label' : '') + (tasksHaveTeam ? ', co_owner_ids, co_roles' : '') + (tasksHaveDelivery ? ', delivery' : '') + (tasksHaveShare ? ', format, shared_at' : '') + (tasksHaveClear ? ', completed_at' : '')
    const r = await sb.from('tasks').select(TASK_FIELDS + extra).order('created_at', { ascending: false })
    if (!r.error) return (r.data as unknown as TaskRow[]) || []
    // Judge by what this request asked for: another load running at the same time may already have switched the flag off.
    if (extra.includes('completed_at') && /completed_at/i.test(r.error.message)) { tasksHaveClear = false; continue }
    if (extra.includes('shared_at') && /shared_at|tasks\.format/i.test(r.error.message)) { tasksHaveShare = false; continue }
    if (extra.includes('delivery') && /delivery/i.test(r.error.message)) { tasksHaveDelivery = false; continue }
    if (extra.includes('co_roles') && /co_owner_ids|co_roles/.test(r.error.message)) { tasksHaveTeam = false; continue }
    if (extra.includes('label') && /label/i.test(r.error.message)) { tasksHaveLabel = false; continue } // first: the time check below matches any missing column
    if (extra.includes('stage') && /stage|content_id/i.test(r.error.message)) { tasksHaveStage = false; continue }
    if (tasksHaveTime && /due_time|reminder_minutes|column/i.test(r.error.message)) { tasksHaveTime = false; continue }
    throw r.error
  }
}

export async function listComments(): Promise<CommentRow[]> {
  return (must(await sb.from('task_comments').select(COMMENT_FIELDS).order('created_at', { ascending: true })) as CommentRow[]) || []
}

export async function createTask(row: Partial<TaskRow>): Promise<TaskRow> {
  return must(await sb.from('tasks').insert(row).select(TASK_FIELDS).single()) as TaskRow
}

export async function updateTask(id: number, patch: Partial<TaskRow>) {
  const d = must(await sb.from('tasks').update(patch).eq('id', id).select('id'))
  if (!d || !d.length) throw new Error('Not allowed')
}

/** Next code number for a client and format over all ideas, copy and tasks; null until 33_task_codes.sql has been run (or offline). */
export async function nextCodeNumber(client: string, format: string, except: string): Promise<number | null> {
  const r = await sb.rpc('next_code_number', { p_client: client, p_format: format, p_except: except })
  return r.error || typeof r.data !== 'number' ? null : r.data
}

/** What the reports keep of tasks deleted automatically (43_clear_completed.sql); null when it cannot be read. */
export async function listPastTasks(): Promise<TaskRow[] | null> {
  const out: TaskRow[] = []
  for (let at = 0; ; at += 1000) {
    const r = await sb.from('past_tasks').select('id, title, client, service, status, owner_id, co_owner_ids, assignee_role, co_roles, created_by, content_id, due, done_on, created_at, completed_at').order('id').range(at, at + 999)
    if (r.error) return null
    const rows = (r.data as unknown as TaskRow[]) || []
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}

/** Tasks that were deleted automatically but still have an event in someone's Google Calendar. */
export async function leftoverTaskEvents(): Promise<number[]> {
  const r = await sb.rpc('leftover_task_events')
  return r.error || !Array.isArray(r.data) ? [] : (r.data as number[])
}

export async function deleteTask(id: number) {
  must(await sb.from('tasks').delete().eq('id', id))
}

/** Reference links and images on a task (supabase/27_task_refs.sql). Images are small data URLs. */
export interface TaskRef { id: number; kind: 'link' | 'image'; url: string; name: string; added_by: string | null }
/** One task's references, oldest first; null until 27_task_refs.sql has been run. */
export async function listTaskRefs(taskId: number): Promise<TaskRef[] | null> {
  const r = await sb.from('task_refs').select('id, kind, url, name, added_by').eq('task_id', taskId).order('id')
  if (r.error && (r.error.code === '42P01' || r.error.code === 'PGRST205')) return null
  return (must(r) as TaskRef[]) || []
}
export async function addTaskRef(taskId: number, kind: TaskRef['kind'], url: string, name: string): Promise<TaskRef> {
  const d = must(await sb.from('task_refs').insert({ task_id: taskId, kind, url, name }).select('id, added_by').single()) as Pick<TaskRef, 'id' | 'added_by'>
  return { id: d.id, added_by: d.added_by, kind, url, name }
}
export async function removeTaskRef(id: number) {
  const d = must(await sb.from('task_refs').delete().eq('id', id).select('id'))
  if (!d || !d.length) throw new Error('Not allowed')
}

export async function addComment(taskId: number, body: string, parentId: number | null): Promise<CommentRow> {
  return must(await sb.from('task_comments')
    .insert({ task_id: taskId, body, parent_id: parentId || null })
    .select(COMMENT_FIELDS).single()) as CommentRow
}

export async function deleteComment(id: number) {
  must(await sb.from('task_comments').delete().eq('id', id))
}

// Work emails added by the Founder/Developer. Signing up with one approves the account straight away.
export async function listInvites(): Promise<Invite[]> {
  return (must(await sb.from('member_invites').select(INVITE_FIELDS).order('created_at', { ascending: false })) as Invite[]) || []
}

export async function addInvite(inv: Omit<Invite, 'created_at'>): Promise<Invite> {
  return must(await sb.from('member_invites').insert(inv).select(INVITE_FIELDS).single()) as Invite
}

export async function removeInvite(email: string) {
  must(await sb.from('member_invites').delete().eq('email', email))
}

/** Sign in with Google or Apple. The browser leaves for the provider and comes back to `back`, signed in. */
export async function signInWith(provider: 'google' | 'apple', back: string) {
  const queryParams: Record<string, string> = {}
  if (provider === 'google') {
    queryParams.prompt = 'select_account'
    if (config.googleDomain) queryParams.hd = config.googleDomain
  }
  const r = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: back, queryParams } })
  if (r.error) throw r.error
}

/** Forgot password: email a link that opens /forgot to set a new one. */
export async function sendReset(email: string) {
  const r = await sb.auth.resetPasswordForEmail(email, { redirectTo: absUrl('forgot') })
  if (r.error) throw r.error
}

/** Friendly message when the server can't be reached. */
export function offline(): string {
  return navigator.onLine === false ? 'You are offline. Check your connection and try again.' : 'Could not reach the server. Try again.'
}

// Sign-in / sign-out times (supabase/05_activity.sql). Times come from the database clock.
export interface SessionRow {
  id: number
  user_id: string
  started_at: string
  last_seen_at: string
  ended_at: string | null
  device: string
}

export async function sessionStart(device: string): Promise<number | null> {
  return (must(await sb.rpc('session_start', { p_device: device })) as number | null) ?? null
}

export async function sessionPing(id: number) {
  must(await sb.rpc('session_ping', { p_id: id }))
}

export async function sessionEnd(id: number) {
  must(await sb.rpc('session_end', { p_id: id }))
}

/** Visits that started on or after `since` (Founder/Developer see everyone's). */
export async function listSessions(since: string): Promise<SessionRow[]> {
  return (must(await sb.from('member_sessions').select('id, user_id, started_at, last_seen_at, ended_at, device')
    .gte('started_at', since).order('started_at', { ascending: false }).limit(1000)) as SessionRow[]) || []
}

// Attendance (supabase/06_attendance.sql): punch in/out and status while working.
export const WORK_STATUSES = ['Working', 'In a meeting', 'Break', 'Lunch', 'Personal time'] as const
export type WorkStatus = (typeof WORK_STATUSES)[number]
/** Statuses that count as time away (not work). */
export const AWAY: WorkStatus[] = ['Break', 'Lunch', 'Personal time']

export interface AttendanceRow { id: number; user_id: string; day: string; punch_in: string; punch_out: string | null; auto_out?: boolean }

/** Close any punch left open after 6:30 pm. Ignored if the database is not set up. */
export async function autoPunchOut() { try { await sb.rpc('auto_punch_out') } catch { /* ignore */ } }
export interface StatusRow { id: number; attendance_id: number; user_id: string; status: WorkStatus; started_at: string; ended_at: string | null }

export async function punchIn(): Promise<AttendanceRow> {
  return must(await sb.rpc('punch_in')) as AttendanceRow
}
export async function punchOut(): Promise<AttendanceRow> {
  return must(await sb.rpc('punch_out')) as AttendanceRow
}
export async function setWorkStatus(status: WorkStatus) {
  must(await sb.rpc('set_work_status', { p_status: status }))
}

/** Attendance and statuses between two days (yyyy-mm-dd, inclusive). Owners get everyone's. */
export async function listAttendance(from: string, to: string, userId?: string) {
  await autoPunchOut()
  let q = sb.from('attendance').select('id, user_id, day, punch_in, punch_out, auto_out').gte('day', from).lte('day', to).order('punch_in')
  if (userId) q = q.eq('user_id', userId)
  const rows = (must(await q) as AttendanceRow[]) || []
  const ids = rows.map((r) => r.id)
  const st = ids.length
    ? ((must(await sb.from('attendance_status').select('id, attendance_id, user_id, status, started_at, ended_at').in('attendance_id', ids).order('started_at')) as StatusRow[]) || [])
    : []
  return { rows, statuses: st }
}

/** Your open punch (if any) and its current status. */
export async function myOpenPunch(userId: string) {
  await autoPunchOut()
  const a = must(await sb.from('attendance').select('id, user_id, day, punch_in, punch_out, auto_out').eq('user_id', userId).is('punch_out', null).maybeSingle()) as AttendanceRow | null
  if (!a) return { open: null, status: null as StatusRow | null }
  const s = must(await sb.from('attendance_status').select('id, attendance_id, user_id, status, started_at, ended_at').eq('attendance_id', a.id).is('ended_at', null).maybeSingle()) as StatusRow | null
  return { open: a, status: s }
}

// Ideas and copy (supabase/07_content.sql). Everyone approved reads; Content Manager + full access edit.
export interface ContentRow {
  id: number; kind: 'ideation' | 'copy'; title: string; client: string; format: string; platform: string; author: string
  publish_date: string | null; status: string; body: string; links: string[]; idea_id: number | null; label?: string; created_at?: string
  calendar_week?: number | null; calendar_month?: string | null
}
/** False until 39_content_to_calendar.sql has been run: then the Week 1-4 choice is hidden. */
export let contentHasWeek = false
const CONTENT_FIELDS = 'id, kind, title, client, format, platform, author, publish_date, status, body, links, idea_id, created_at'
export async function listContent(): Promise<ContentRow[]> {
  const w = await sb.from('content_entries').select(CONTENT_FIELDS + ', label, calendar_week, calendar_month').order('created_at', { ascending: false })
  contentHasWeek = !w.error
  if (!w.error) return ((w.data as unknown) as ContentRow[]) || []
  // With the colour label once 21_content_label.sql has added it; without it until then.
  const r = await sb.from('content_entries').select(CONTENT_FIELDS + ', label').order('created_at', { ascending: false })
  if (!r.error) return ((r.data as unknown) as ContentRow[]) || []
  return (must(await sb.from('content_entries').select(CONTENT_FIELDS).order('created_at', { ascending: false })) as ContentRow[]) || []
}
export async function createContent(row: Omit<ContentRow, 'id'>): Promise<ContentRow> {
  const { label, ...rest } = row // a new entry has no label yet ('' is the database default)
  return must(await sb.from('content_entries').insert(label ? row : rest).select(CONTENT_FIELDS).single()) as ContentRow
}
export async function updateContent(id: number, patch: Partial<ContentRow>) {
  const d = must(await sb.from('content_entries').update(patch).eq('id', id).select('id'))
  if (!d || !d.length) throw new Error('Not allowed')
}
/** Label and status only: anyone on the team may change these (29_everyone_can_complete.sql). */
export async function setContentStatus(id: number, patch: Partial<ContentRow>) {
  const { error } = await sb.rpc('set_content_status', { p_id: id, p_status: patch.status ?? null, p_label: patch.label ?? null })
  if (error) throw error.code === 'PGRST202' ? Object.assign(new Error('the database step 29_everyone_can_complete.sql has to be run first.'), { code: 'PGRST202' }) : error
}
/** One status change (24_workflow.sql). */
export interface HistoryRow { from_status: string | null; to_status: string; changed_by: string | null; changed_at: string }
/** Status changes of a task or content entry, oldest first; [] until 24_workflow.sql has been run. */
export async function statusHistory(kind: 'task' | 'content', id: number): Promise<HistoryRow[]> {
  const r = await sb.from('status_history').select('from_status, to_status, changed_by, changed_at').eq('kind', kind).eq('item_id', id).order('changed_at')
  return r.error ? [] : ((r.data as HistoryRow[]) || [])
}
/** Every status change, by 't12' (task) or 'c34' (content), oldest first; empty until 25_workflow.sql has been run. */
export async function allHistory(): Promise<Map<string, HistoryRow[]>> {
  const out = new Map<string, HistoryRow[]>()
  for (let at = 0; ; at += 1000) {
    const r = await sb.from('status_history').select('id, kind, item_id, from_status, to_status, changed_by, changed_at').order('id').range(at, at + 999)
    const rows = r.error ? [] : ((r.data as Array<HistoryRow & { kind: string; item_id: number }>) || [])
    for (const x of rows) { const k = (x.kind === 'task' ? 't' : 'c') + x.item_id; const l = out.get(k); if (l) l.push(x); else out.set(k, [x]) }
    if (rows.length < 1000) return out
  }
}
/** Client logos by client key. */
export async function listLogos(): Promise<Record<string, string>> {
  const r = await sb.from('client_logos').select('client_key, logo')
  return Object.fromEntries(((must(r) as Array<{ client_key: string; logo: string }>) || []).map((x) => [x.client_key, x.logo]))
}
export async function saveLogo(client_key: string, logo: string) {
  const r = await sb.from('client_logos').upsert({ client_key, logo, updated_at: new Date().toISOString() })
  if (r.error) throw r.error
}
/** Looking only: attendance, leave and client calendars of everyone (40_look_everywhere.sql). False until that has been run. */
export async function canLookEverywhere(): Promise<boolean> {
  const { data, error } = await sb.rpc('can_look_everywhere')
  if (error && error.code !== 'PGRST202') throw error // offline: keep what was known
  return data === true
}
export async function deleteContent(id: number) {
  must(await sb.from('content_entries').delete().eq('id', id))
}
/** Full access, the Content & Social Media Coordinator and the Content & Social Media Interns can edit content. */
export function canEditContent(p: Profile | null): boolean {
  return !!p && (p.is_owner || CONTENT_EDITORS.includes(p.role_title))
}

/** The first day each person ever punched in (leave is only counted from then). */
export async function firstPunchDays(userIds: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  await Promise.all(userIds.map(async (id) => {
    const r = must(await sb.from('attendance').select('day').eq('user_id', id).order('day').limit(1)) as Array<{ day: string }> | null
    if (r && r[0]) out[id] = r[0].day
  }))
  return out
}

// Leave requests (supabase/08_leave.sql). Teammates apply; owner accounts approve or deny.
export const LEAVE_TYPES = ['Planned', 'Unplanned', 'Sick'] as const
export type LeaveType = (typeof LEAVE_TYPES)[number]
export interface LeaveRow {
  id: number; user_id: string; leave_type: LeaveType; start_date: string; end_date: string; reason: string
  status: 'Pending' | 'Approved' | 'Denied' | 'Cancelled'; decided_at: string | null; decision_note: string; created_at: string
}
const LEAVE_FIELDS = 'id, user_id, leave_type, start_date, end_date, reason, status, decided_at, decision_note, created_at'
/** Requests that overlap [from, to] (or all, newest first). Owners get everyone's. */
export async function listLeave(opts: { from?: string; to?: string; userId?: string } = {}): Promise<LeaveRow[]> {
  let q = sb.from('leave_requests').select(LEAVE_FIELDS).order('start_date', { ascending: false })
  if (opts.from) q = q.gte('end_date', opts.from)
  if (opts.to) q = q.lte('start_date', opts.to)
  if (opts.userId) q = q.eq('user_id', opts.userId)
  return (must(await q.limit(500)) as LeaveRow[]) || []
}
export async function requestLeave(type: LeaveType, start: string, end: string, reason: string): Promise<LeaveRow> {
  return must(await sb.rpc('request_leave', { p_type: type, p_start: start, p_end: end, p_reason: reason })) as LeaveRow
}
export async function cancelLeave(id: number) { must(await sb.rpc('cancel_leave', { p_id: id })) }
export async function decideLeave(id: number, approve: boolean, note: string) {
  must(await sb.rpc('decide_leave', { p_id: id, p_approve: approve, p_note: note }))
}


// Google Calendar (supabase/09_calendar.sql + the "gcal" server function).
/** Call the gcal server function; throws with a readable message. */
async function gcal<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const r = await sb.functions.invoke('gcal', { body })
  if (r.error) {
    let msg = r.error.message
    try { const j = await (r.error as { context?: Response }).context?.json(); if (j?.error) msg = j.error } catch { /* keep */ }
    throw new Error(msg)
  }
  return r.data as T
}
export const gcalRedirect = () => window.location.origin + import.meta.env.BASE_URL.replace(/\/$/, '') + '/gcal'
export async function myCalendar(): Promise<{ connected: boolean; google_email: string } | null> {
  const r = await sb.rpc('my_calendar')
  if (r.error) return null // not set up yet
  const row = (r.data as Array<{ connected: boolean; google_email: string }>)?.[0]
  return row || { connected: false, google_email: '' }
}
export async function calendarConnectedIds(): Promise<string[]> {
  const r = await sb.rpc('calendar_connected_ids')
  return r.error ? [] : ((r.data as string[]) || [])
}
export async function gcalAuthUrl(): Promise<string> { return (await gcal<{ url: string }>({ action: 'auth_url', redirect_uri: gcalRedirect() })).url }
export async function gcalConnect(code: string): Promise<string> { return (await gcal<{ email: string }>({ action: 'connect', code, redirect_uri: gcalRedirect() })).email }
export async function gcalDisconnect() { await gcal({ action: 'disconnect' }) }
export interface SyncResult { ok: boolean; meet?: string; results?: Array<{ uid: string; ok: boolean; reason?: string; detail?: string }> }
export async function gcalSync(source: 'task' | 'meeting' | 'leave', id: number): Promise<SyncResult> {
  return gcal<SyncResult>({ action: 'sync', source, id })
}

// Meetings
export interface MeetingRow {
  id: number; title: string; agenda: string; starts_at: string; ends_at: string; attendees: string[]
  with_meet: boolean; meet_link: string; reminder_minutes: number; created_by: string | null; created_at: string
}
const MEETING_FIELDS = 'id, title, agenda, starts_at, ends_at, attendees, with_meet, meet_link, reminder_minutes, created_by, created_at'
export async function listMeetings(): Promise<MeetingRow[]> {
  return (must(await sb.from('meetings').select(MEETING_FIELDS).order('starts_at', { ascending: true }).limit(500)) as MeetingRow[]) || []
}
export type MeetingInput = Pick<MeetingRow, 'title' | 'agenda' | 'starts_at' | 'ends_at' | 'attendees' | 'with_meet' | 'reminder_minutes'>
export async function createMeeting(m: MeetingInput): Promise<MeetingRow> {
  return must(await sb.from('meetings').insert(m).select(MEETING_FIELDS).single()) as MeetingRow
}
export async function updateMeeting(id: number, m: Partial<MeetingInput>) {
  const d = must(await sb.from('meetings').update(m).eq('id', id).select('id'))
  if (!d || !d.length) throw new Error('Not allowed')
}
export interface MeetingPerson { id: string; full_name: string; role_title: string; founder: boolean }
/** Everyone who can be invited: the team and the Founder. Null until 35_meeting_people.sql is run. */
export async function meetingPeople(): Promise<MeetingPerson[] | null> {
  const r = await sb.rpc('meeting_people')
  return r.error ? null : ((r.data as MeetingPerson[]) || [])
}
/** May this person set up meetings? People named in meeting_makers (34_meeting_makers.sql) can, whatever their role. */
export async function canMakeMeetings(): Promise<boolean> {
  const r = await sb.rpc('can_make_meetings')
  return !r.error && r.data === true
}
export async function deleteMeeting(id: number) { must(await sb.from('meetings').delete().eq('id', id)) }
export async function getMeeting(id: number): Promise<MeetingRow | null> {
  return must(await sb.from('meetings').select(MEETING_FIELDS).eq('id', id).maybeSingle()) as MeetingRow | null
}

/* ---------- Push notifications (10_push.sql + Edge Function 'push') ---------- */

export async function savePush(sub: PushSubscriptionJSON) {
  must(await sb.rpc('save_push', { p_endpoint: sub.endpoint, p_p256dh: sub.keys?.p256dh ?? '', p_auth: sub.keys?.auth ?? '', p_device: navigator.userAgent.slice(0, 200) }))
}
export async function dropPush(endpoint: string) {
  must(await sb.rpc('drop_push', { p_endpoint: endpoint }))
}
/** Send yourself a test notification. */
export async function testPush() {
  must(await sb.rpc('test_push'))
}
