// Client content calendars (supabase/11_client_calendar.sql): data used by the tracker and the client page.
// Owner only (hi@shaffedits.com): the database returns nothing to anyone else and refuses their changes.
import { sb } from './supa'

export const TYPES = ['Reel', 'Static', 'Carousel', 'Stories'] as const
export const POST_STATUS = ['Planned', 'In progress', 'Ready for review', 'Approved', 'Posted'] as const
/** Posts in one week: 5 to start, up to this many (the database allows the same). */
export const MAX_SLOTS = 10
/** Calendar lengths the owner can pick (the database allows the same). */
export const LENGTHS = [3, 6, 9, 12] as const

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
}

export interface ClientCalendar {
  id: number
  client_name: string
  start_month: string
  /** 3, 6, 9 or 12 */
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

export const listItems = async (calendarId: number) =>
  must(await sb.from('calendar_items').select(ITEM).eq('calendar_id', calendarId)) as CalItem[]

export const createCalendar = async (client: string, month: string, months: number) =>
  must(await sb.rpc('create_client_calendar', { p_client: client, p_start: month + '-01', p_months: months })) as number

/** Longer adds the new months with the weekly plan; shorter deletes the months that drop off. */
export async function setMonths(id: number, months: number) {
  must(await sb.rpc('set_calendar_months', { p_id: id, p_months: months }))
}

/** Writes only the posts given, so other weeks and months are never touched. */
export async function saveItems(calendarId: number, items: CalItem[]) {
  must(await sb.from('calendar_items').upsert(items.map((i) => ({ ...i, calendar_id: calendarId })), { onConflict: 'calendar_id,month_no,week_no,slot' }))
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

/** "Reel 1" and "Reel 2" when a week has more than one of a type. */
export function typeLabel(week: CalItem[], it: CalItem) {
  const same = week.filter((x) => x.content_type === it.content_type)
  return same.length > 1 ? `${it.content_type} ${same.indexOf(it) + 1}` : it.content_type
}
