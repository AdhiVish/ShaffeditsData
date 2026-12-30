// Salary (hi@shaffedits.com only): who is paid what, and every month's income and expenses.
// Saved in the database only (supabase/41_salary.sql), never in the browser.
import { sb } from '../supa'
import type { Client } from './clientData'

export const PERSON_KINDS = ['Full-time', 'Part-time', 'Freelancer', 'Full-time intern', 'Part-time intern'] as const
/** Expense category for each kind of person. */
const PAY_OF: Record<string, string> = {
  'Full-time': 'Salaries', 'Part-time': 'Part-time pay', Freelancer: 'Freelancers', 'Full-time intern': 'Stipends', 'Part-time intern': 'Stipends',
}
export const payCategory = (kind: string) => PAY_OF[kind] || 'Salaries'
export const PAY_CATS = ['Salaries', 'Part-time pay', 'Stipends', 'Freelancers']
/** Everything that is not team pay, with what belongs in it. Each is listed on the month page, even at ₹0. */
export const OTHER_CATS: Array<[string, string]> = [
  ['Models and talent', 'Models or anyone hired for a shoot'], ['Shoot expenses', 'Location, equipment hire, crew'], ['Shoot props', 'Props, costumes, sets'],
  ['Office rent', 'Monthly rent'], ['Office maintenance', 'Electricity, internet, cleaning, repairs'], ['Software and subscriptions', 'Editing apps, AI tools, stock, hosting'],
  ['Travel allowance', 'Fuel, cabs, tickets'], ['Food allowance', 'Team and shoot meals'], ['Equipment', 'Cameras, lights, computers'], ['Other expenses', 'Anything else'],
]
export const EXPENSE_CATS = [...PAY_CATS, ...OTHER_CATS.map(([k]) => k)]
export const INCOME_CATS = ['Client retainers', 'One-off projects', 'Other income']

export interface Person {
  id: number
  /** The team member's account, or null for someone without one. */
  profile_id: string | null
  name: string
  kind: string
  monthly_pay: number | null
  /** yyyy-mm-01 or null */
  start_month: string | null
  active: boolean
  notes: string
}
export type PersonFields = Omit<Person, 'id'>

export interface Entry {
  id: number
  /** yyyy-mm-01 */
  month: string
  kind: 'income' | 'expense'
  category: string
  label: string
  amount: number
  person_id: number | null
  client_id: number | null
  /** yyyy-mm-dd, or null while still to pay or receive */
  paid_on: string | null
  repeats: boolean
  source_key: string | null
  notes: string
}
export type EntryFields = Omit<Entry, 'id'>

export const blankPerson = (): PersonFields => ({ profile_id: null, name: '', kind: 'Freelancer', monthly_pay: null, start_month: null, active: true, notes: '' })
export const blankEntry = (month: string, kind: Entry['kind']): EntryFields =>
  ({ month, kind, category: kind === 'income' ? INCOME_CATS[1] : 'Shoot expenses', label: '', amount: 0, person_id: null, client_id: null, paid_on: null, repeats: false, source_key: null, notes: '' })

// ---- months (yyyy-mm-01) ----
export const monthOf = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-01'
export function addMonths(m: string, n: number): string {
  const [y, mo] = m.split('-').map(Number)
  return monthOf(new Date(y, mo - 1 + n, 1))
}
export function monthLabel(m: string, short = false): string {
  const [y, mo] = m.split('-').map(Number)
  return new Date(y, mo - 1, 1).toLocaleDateString('en-IN', { month: short ? 'short' : 'long', year: 'numeric' })
}

/** The month Salary opens on when it is reached from Business. */
export const jump = { month: '' }

// ---- totals ----
export interface Totals { income: number; expense: number; profit: number; pay: number; toPay: number; toReceive: number }
const isPay = (e: Entry) => e.kind === 'expense' && PAY_CATS.includes(e.category)
/** Money in, pay and other expenses of one month, biggest first. */
export function split(entries: Entry[], month: string) {
  const list = entries.filter((e) => e.month === month).sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label))
  return { income: list.filter((e) => e.kind === 'income'), pay: list.filter(isPay), other: list.filter((e) => e.kind === 'expense' && !isPay(e)) }
}
export const sum = (list: Entry[]) => Math.round(list.reduce((n, e) => n + e.amount, 0) * 100) / 100
export function totals(entries: Entry[], month: string): Totals {
  const { income, pay, other } = split(entries, month)
  const out = [...pay, ...other]
  return {
    income: sum(income), expense: sum(out), profit: Math.round((sum(income) - sum(out)) * 100) / 100, pay: sum(pay),
    toPay: sum(out.filter((e) => !e.paid_on)), toReceive: sum(income.filter((e) => !e.paid_on)),
  }
}
/** Expenses of one month by category, biggest first. */
export function byCategory(entries: Entry[], month: string): Array<{ k: string; v: number }> {
  const m = new Map<string, number>()
  entries.forEach((e) => { if (e.month === month && e.kind === 'expense') m.set(e.category, (m.get(e.category) || 0) + e.amount) })
  return [...m].map(([k, v]) => ({ k, v })).filter((r) => r.v > 0).sort((a, b) => b.v - a.v)
}
/** Up to 12 months ending with this one, newest first; months with nothing in them are left out. */
export function history(entries: Entry[], month: string) {
  return Array.from({ length: 12 }, (_, i) => addMonths(month, -i)).filter((m) => entries.some((e) => e.month === m)).map((m) => ({ month: m, ...totals(entries, m) }))
}

/** What "Fill in" adds to a month: pay for everyone active, active clients' retainers, and the
 *  repeating items of the last month before it. Anything already there is left alone. */
export function missing(month: string, entries: Entry[], people: Person[], clients: Client[]): EntryFields[] {
  const here = entries.filter((e) => e.month === month)
  const keys = new Set(here.map((e) => e.source_key).filter(Boolean))
  const out: EntryFields[] = []
  for (const c of clients) {
    const key = 'client:' + c.id
    if (c.hidden || c.status !== 'Active' || !c.monthly_fee || (c.start_date && c.start_date.slice(0, 7) > month.slice(0, 7)) || keys.has(key)) continue
    out.push({ ...blankEntry(month, 'income'), category: INCOME_CATS[0], label: c.name, amount: c.monthly_fee, client_id: c.id, source_key: key })
  }
  for (const p of people) {
    const key = 'pay:' + p.id
    if (!p.active || !p.monthly_pay || (p.start_month && p.start_month > month) || keys.has(key)) continue
    out.push({ ...blankEntry(month, 'expense'), category: payCategory(p.kind), label: p.name, amount: p.monthly_pay, person_id: p.id, source_key: key })
  }
  const before = entries.filter((e) => e.month < month).reduce((m, e) => (e.month > m ? e.month : m), '')
  const same = (a: Entry | EntryFields) => a.kind + '|' + a.category + '|' + a.label.trim().toLowerCase()
  const have = new Set(here.map(same))
  for (const e of entries) {
    if (e.month !== before || !e.repeats || have.has(same(e))) continue
    have.add(same(e))
    const { id: _id, ...f } = e // eslint-disable-line @typescript-eslint/no-unused-vars
    out.push({ ...f, month, paid_on: null, source_key: ('repeat:' + same(e)).slice(0, 400) })
  }
  return out
}

// ---- database ----
/** The tables are not there yet: 41_salary.sql has not been run. */
export class NotSetUp extends Error {}
const fail = (e: unknown): never => {
  const x = e as { code?: string; message?: string }
  if (x.code === '42P01' || x.code === 'PGRST205' || /relation .* does not exist|could not find the table/i.test(x.message || '')) throw new NotSetUp('Salary is not set up yet.')
  throw new Error(x.message || 'Something went wrong.')
}
const PF: string = 'id, profile_id, name, kind, monthly_pay, start_month, active, notes'
const EF: string = 'id, month, kind, category, label, amount, person_id, client_id, paid_on, repeats, source_key, notes'
const fixP = (p: Person): Person => ({ ...p, monthly_pay: p.monthly_pay === null || p.monthly_pay === undefined ? null : Number(p.monthly_pay) })
const fixE = (e: Entry): Entry => ({ ...e, amount: Number(e.amount) })

export async function listPeople(): Promise<Person[]> {
  const r = await sb.from('salary_people').select(PF).order('name')
  if (r.error) fail(r.error)
  return ((r.data as unknown as Person[]) || []).map(fixP)
}
/** Every entry; read in pages because the database returns at most 1000 rows at a time. */
export async function listEntries(): Promise<Entry[]> {
  const out: Entry[] = []
  for (let at = 0; ; at += 1000) {
    const r = await sb.from('money_entries').select(EF).order('id').range(at, at + 999)
    if (r.error) fail(r.error)
    const rows = (r.data as unknown as Entry[]) || []
    out.push(...rows.map(fixE))
    if (rows.length < 1000) return out
  }
}
const pick = <T extends object>(f: T, like: T) => Object.fromEntries(Object.keys(like).map((k) => [k, f[k as keyof T]])) as T

export async function savePerson(id: number | null, f: PersonFields): Promise<Person> {
  const row = { ...pick(f, blankPerson()), name: f.name.trim() }
  const r = id === null ? await sb.from('salary_people').insert(row).select(PF).single() : await sb.from('salary_people').update(row).eq('id', id).select(PF).single()
  if (r.error) fail(r.error)
  if (!r.data) throw new Error('Not allowed')
  return fixP(r.data as unknown as Person)
}
export async function saveEntry(id: number | null, f: EntryFields): Promise<Entry> {
  const row = { ...pick(f, blankEntry(f.month, f.kind)), label: f.label.trim() }
  const r = id === null ? await sb.from('money_entries').insert(row).select(EF).single() : await sb.from('money_entries').update(row).eq('id', id).select(EF).single()
  if (r.error) fail(r.error)
  if (!r.data) throw new Error('Not allowed')
  return fixE(r.data as unknown as Entry)
}
export async function addEntries(rows: EntryFields[]): Promise<void> {
  const r = await sb.from('money_entries').insert(rows)
  if (r.error) fail(r.error)
}
export async function removeRow(table: 'salary_people' | 'money_entries', id: number): Promise<void> {
  const r = await sb.from(table).delete().eq('id', id)
  if (r.error) fail(r.error)
}
