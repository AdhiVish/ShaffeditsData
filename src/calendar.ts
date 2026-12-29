// Client content calendars (supabase/11_client_calendar.sql): data used by the tracker and the client page.
// Owner only (hi@shaffedits.com): the database returns nothing to anyone else and refuses their changes.
import { sb } from './supa'

export const TYPES = ['Reel', 'Static', 'Carousel', 'Stories'] as const
export const POST_STATUS = ['Planned', 'In progress', 'Ready for review', 'Approved', 'Delivered', 'Posted'] as const
/** Posts in one week: 5 to start, up to this many (the database allows the same). */
export const MAX_SLOTS = 10
/** Calendar lengths the owner can pick (the database allows the same). */
export const LENGTHS = Array.from({ length: 12 }, (_, i) => i + 1)
/** '1 month', '6 months'. */
export const monthsText = (n: number) => n + (n === 1 ? ' month' : ' months')

export interface CalItem {
  month_no: number
  week_no: number
  slot: number
  content_type: string
  title: string
  /** Shoot / edit day. Internal: never on the client link. */
  reel_date?: string | null
  post_date: string | null
  caption?: string
  notes: string
  status: string
  /** The task this post comes from (36_share_to_calendar.sql): its name and type are the task's. */
  task_id?: number | null
  /** The copy this post comes from (39_content_to_calendar.sql): its name and type are the copy's. */
  content_id?: number | null
}

export interface ClientCalendar {
  id: number
  client_name: string
  start_month: string
  /** 1 to 12 */
  months: number
  share_token: string
  share_enabled: boolean
}

export type SharedCalendar = Pick<ClientCalendar, 'client_name' | 'start_month'> & { months?: number; items: CalItem[] }

/** The calendar's month numbers, 1 to its length (3 if not given). */
export const monthNos = (months?: number) => Array.from({ length: months || 3 }, (_, i) => i + 1)

const CAL = 'id, client_name, start_month, months, share_token, share_enabled'
const ITEM = 'month_no, week_no, slot, content_type, title, reel_date, post_date, caption, notes, status'

function must<T>(r: { data: T | null; error: unknown }): T {
  if (r.error) throw r.error
  return r.data as T
}

export const itemKey = (i: Pick<CalItem, 'month_no' | 'week_no' | 'slot'>) => `${i.month_no}-${i.week_no}-${i.slot}`

/** 'December 2026' for month 1, the following months for 2 and 3. */
export function monthName(start: string, monthNo: number): string {
  const [y, m] = start.split('-').map(Number)
  return new Date(y, m - 2 + monthNo, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
}

export const listCalendars = async () =>
  must(await sb.from('client_calendars').select(CAL).order('client_name')) as ClientCalendar[]

export async function listItems(calendarId: number): Promise<CalItem[]> {
  const w = await sb.from('calendar_items').select(ITEM + ', task_id, content_id').eq('calendar_id', calendarId)
  if (!w.error) return w.data as unknown as CalItem[]
  if (!/content_id/.test(w.error.message)) throw w.error
  const r = await sb.from('calendar_items').select(ITEM + ', task_id').eq('calendar_id', calendarId)
  if (!r.error) return r.data as unknown as CalItem[]
  if (!/task_id/.test(r.error.message)) throw r.error
  return must(await sb.from('calendar_items').select(ITEM).eq('calendar_id', calendarId)) as CalItem[] // before 36_share_to_calendar.sql
}

/** Where a shared task went. calendar_id is null when the client has no calendar, month and week when it is not a post. */
export interface SharedTo { calendar_id: number | null; month_no: number | null; week_no: number | null }
/** Puts the task on its client's calendar and completes it, both or neither. `format` '' = not a post: only completed. */
export const shareTask = async (taskId: number, format: string) =>
  must(await sb.rpc('share_task_to_calendar', { p_task: taskId, p_format: format })) as SharedTo

/** Puts a copy in Week 1-4 of a month on its client's calendar, or takes it off (week null). Content team only. */
export const placeContent = async (copyId: number, week: number | null, month: string | null) =>
  must(await sb.rpc('place_content_on_calendar', { p_copy: copyId, p_week: week, p_month: month })) as { calendar_id: number | null; month: string | null }

/** The calendar week of a yyyy-mm-dd date: days 1-7 = 1, 8-14 = 2, 15-21 = 3, the rest = 4 (as in the database). */
export const weekOf = (d: string) => Math.min(4, Math.floor((+d.slice(8, 10) - 1) / 7) + 1)
/** The month a chosen week falls in: the publish date's month; without one this month, or the next when that week is over. */
export function monthFor(date: string, week: number): string {
  if (date) return date.slice(0, 7) + '-01'
  const now = new Date(), over = week < 4 && now.getDate() > week * 7
  const d = new Date(now.getFullYear(), now.getMonth() + (over ? 1 : 0), 1)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'
}

export const createCalendar = async (client: string, month: string, months: number) =>
  must(await sb.rpc('create_client_calendar', { p_client: client, p_start: month + '-01', p_months: months })) as number

/** Longer adds the new months with the weekly plan; shorter deletes the months that drop off. */
export async function setMonths(id: number, months: number) {
  must(await sb.rpc('set_calendar_months', { p_id: id, p_months: months }))
}

/** Writes only the posts given, so other weeks and months are never touched. The link to a task is never written from here. */
export async function saveItems(calendarId: number, items: CalItem[]) {
  must(await sb.from('calendar_items').upsert(items.map(({ task_id: _t, content_id: _c, ...i }) => ({ ...i, calendar_id: calendarId })), { onConflict: 'calendar_id,month_no,week_no,slot' }))
}

/** A new empty post at the end of a week. Returns it, or throws when the week is full. */
export async function addItem(calendarId: number, all: CalItem[], month: number, week: number, type = 'Reel'): Promise<CalItem> {
  const used = all.filter((i) => i.month_no === month && i.week_no === week).map((i) => i.slot)
  const slot = Array.from({ length: MAX_SLOTS }, (_, n) => n + 1).find((n) => !used.includes(n))
  if (!slot) throw new Error('This week already has ' + MAX_SLOTS + ' posts.')
  const it: CalItem = { month_no: month, week_no: week, slot, content_type: type, title: '', reel_date: null, post_date: null, caption: '', notes: '', status: 'Planned' }
  must(await sb.from('calendar_items').insert({ ...it, calendar_id: calendarId }))
  return it
}

export async function deleteItem(calendarId: number, it: CalItem) {
  must(await sb.from('calendar_items').delete().eq('calendar_id', calendarId).eq('month_no', it.month_no).eq('week_no', it.week_no).eq('slot', it.slot))
}

export async function setSharing(id: number, on: boolean) {
  must(await sb.from('client_calendars').update({ share_enabled: on }).eq('id', id))
}

export const newLink = async (id: number) => must(await sb.rpc('new_calendar_link', { p_id: id })) as string

export async function deleteCalendar(id: number) {
  must(await sb.from('client_calendars').delete().eq('id', id))
}

export const sharedCalendar = async (token: string) =>
  must(await sb.rpc('shared_calendar', { p_token: token })) as SharedCalendar | null

/** First day of the calendar month (1 to 3) as yyyy-mm-dd. */
export function monthStart(start: string, monthNo: number): string {
  const [y, m] = start.split('-').map(Number)
  const d = new Date(y, m - 2 + monthNo, 1)
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'
}

/** Adds days to a yyyy-mm-dd date (local time, no time-zone drift). */
export function addDays(d: string, n: number): string {
  const x = new Date(d + 'T00:00:00')
  x.setDate(x.getDate() + n)
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0')
}

/** 'Dec 2026': short month labels when a calendar has many months. */
export function monthShort(start: string, monthNo: number): string {
  const [y, m] = start.split('-').map(Number)
  return new Date(y, m - 2 + monthNo, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
}

export function longDay(d: string) {
  return new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

export function dayLabel(d: string) {
  return new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })
}

/** Something is planned here. Places still open in the weekly plan are not shown to the client. */
export const isPlanned = (it: CalItem) => !!(it.title || it.post_date || it.caption || it.notes || it.status !== 'Planned')
