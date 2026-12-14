// Clients (Founder and Developer): each client's details, saved in the database once
// supabase/13_clients.sql has been run; until then in this browser.
// Their tasks, content, proposals and calendar are matched by name (see clientKey).
import { sb } from '../supa'

export const CLIENT_STATUS = ['Lead', 'Onboarding', 'Active', 'Paused', 'Ended'] as const

export interface Client {
  id: number
  name: string
  contact_person: string
  phone: string
  email: string
  instagram: string
  website: string
  location: string
  services: string[]
  monthly_fee: number | null
  /** yyyy-mm-dd or null */
  start_date: string | null
  status: string
  notes: string
  updated_at: string
}
export type ClientFields = Omit<Client, 'id' | 'updated_at'>

/** How names are matched: "Sample Client A " and "sample client a" are the same client. */
export const clientKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

export function blankClient(name = ''): ClientFields {
  return { name, contact_person: '', phone: '', email: '', instagram: '', website: '', location: '', services: [], monthly_fee: null, start_date: null, status: 'Active', notes: '' }
}

// ---- saving ----
const KEY = 'shaff-clients-v1'
let mode: 'db' | 'local' = 'db'
export const clientsMode = () => mode

function readLocal(): Client[] {
  try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : [] } catch { return [] }
}
function writeLocal(list: Client[]) { localStorage.setItem(KEY, JSON.stringify(list)) }
const missingTable = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null
  return !!x && (x.code === '42P01' || x.code === 'PGRST205' || /relation .* does not exist|could not find the table/i.test(x.message || ''))
}
const dupName = (e: unknown) => (e as { code?: string } | null)?.code === '23505'
const FIELDS = 'id, name, contact_person, phone, email, instagram, website, location, services, monthly_fee, start_date, status, notes, updated_at'
const fix = (c: Client): Client => ({ ...blankClient(), ...c, services: c.services || [], monthly_fee: c.monthly_fee === null || c.monthly_fee === undefined ? null : Number(c.monthly_fee) })

export async function listClients(): Promise<Client[]> {
  const r = await sb.from('clients').select(FIELDS).order('name')
  if (r.error) {
    if (!missingTable(r.error)) throw r.error
    mode = 'local'
    return readLocal().map(fix).sort((a, b) => a.name.localeCompare(b.name))
  }
  mode = 'db'
  return ((r.data as Client[]) || []).map(fix)
}

function taken(name: string, id: number | null) {
  if (readLocal().some((c) => c.id !== id && clientKey(c.name) === clientKey(name))) throw new Error('A client with this name already exists.')
}

export async function addClient(f: ClientFields): Promise<Client> {
  const data = { ...f, name: f.name.trim() }
  if (mode === 'local') {
    taken(data.name, null)
    const c: Client = { id: Date.now(), ...data, updated_at: new Date().toISOString() }
    writeLocal([...readLocal(), c])
    return c
  }
  const r = await sb.from('clients').insert(data).select(FIELDS).single()
  if (r.error) throw dupName(r.error) ? new Error('A client with this name already exists.') : r.error
  return fix(r.data as Client)
}

export async function saveClient(id: number, f: ClientFields): Promise<Client> {
  const data = { ...f, name: f.name.trim() }
  if (mode === 'local') {
    taken(data.name, id)
    const c: Client = { id, ...data, updated_at: new Date().toISOString() }
    writeLocal(readLocal().map((x) => (x.id === id ? c : x)))
    return c
  }
  const r = await sb.from('clients').update(data).eq('id', id).select(FIELDS)
  if (r.error) throw dupName(r.error) ? new Error('A client with this name already exists.') : r.error
  if (!r.data || !r.data.length) throw new Error('Not allowed')
  return fix(r.data[0] as Client)
}

export async function deleteClient(id: number) {
  if (mode === 'local') { writeLocal(readLocal().filter((c) => c.id !== id)); return }
  const r = await sb.from('clients').delete().eq('id', id)
  if (r.error) throw r.error
}
