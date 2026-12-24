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
  /** Deleted from Clients while tasks or content still use the name (14_clients_hidden.sql). */
  hidden: boolean
}
export type ClientFields = Omit<Client, 'id' | 'updated_at' | 'hidden'>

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
const FIELDS: string = 'id, name, contact_person, phone, email, instagram, website, location, services, monthly_fee, start_date, status, notes, updated_at'
const fix = (c: Client): Client => ({ ...blankClient(), ...c, hidden: !!c.hidden, services: c.services || [], monthly_fee: c.monthly_fee === null || c.monthly_fee === undefined ? null : Number(c.monthly_fee) })

// Deleted names, kept in this browser until 14_clients_hidden.sql adds the hidden column.
const HKEY = 'shaff-clients-hidden-v1'
let hasHidden = true
function readHidden(): string[] {
  try { const a = JSON.parse(localStorage.getItem(HKEY) || '[]'); return Array.isArray(a) ? a : [] } catch { return [] }
}
/** Names deleted in this browser only (before 14_clients_hidden.sql is run). */
export const hiddenHere = () => new Set(readHidden())
function setHiddenHere(key: string, on: boolean) {
  const s = hiddenHere()
  if (on) s.add(key); else s.delete(key)
  localStorage.setItem(HKEY, JSON.stringify([...s]))
}
export const hiddenColumnMissing = () => mode === 'db' && !hasHidden
const missingHidden = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null
  return !!x && (x.code === '42703' || x.code === 'PGRST204' || /hidden/i.test(x.message || ''))
}
/** Saving a client brings a deleted name back. */
const shown = (): { hidden?: boolean } => (mode === 'local' || hasHidden ? { hidden: false } : {})

export async function listClients(): Promise<Client[]> {
  let r = await sb.from('clients').select(FIELDS + ', hidden').order('name')
  hasHidden = true
  if (r.error && missingHidden(r.error)) { hasHidden = false; r = await sb.from('clients').select(FIELDS).order('name') }
  if (r.error) {
    if (!missingTable(r.error)) throw r.error
    mode = 'local'
    return readLocal().map(fix).sort((a, b) => a.name.localeCompare(b.name))
  }
  mode = 'db'
  const rows = ((r.data as unknown as Client[]) || []).map(fix)
  return (await moveLocalToDb(rows)) ?? rows
}

/** Clients entered before the clients table existed live only in this browser. Once the table is there,
 *  copy them in once (names already in the database are skipped) and keep the browser copy as a backup.
 *  Returns the fresh list when something was copied, else null. */
async function moveLocalToDb(rows: Client[]): Promise<Client[] | null> {
  const local = readLocal()
  if (!local.length) return null
  const have = new Set(rows.map((c) => clientKey(c.name)))
  let moved = 0
  for (const c of local) {
    if (!c.name || have.has(clientKey(c.name))) continue
    const { id: _id, updated_at: _u, hidden, ...f } = fix(c) // eslint-disable-line @typescript-eslint/no-unused-vars
    const ins = await sb.from('clients').insert({ ...f, ...(hasHidden ? { hidden: !!hidden } : {}) })
    if (ins.error && !dupName(ins.error)) return moved ? listClients() : null // not allowed or offline: try again next time
    have.add(clientKey(c.name)); moved++
  }
  localStorage.setItem(KEY + '-moved', JSON.stringify(local))
  localStorage.removeItem(KEY)
  return moved ? listClients() : null
}

function taken(name: string, id: number | null) {
  if (readLocal().some((c) => c.id !== id && clientKey(c.name) === clientKey(name))) throw new Error('A client with this name already exists.')
}

/** Only the editable fields: an open client also carries its id, which the database refuses to change. */
const only = (f: ClientFields) => Object.fromEntries(Object.keys(blankClient()).map((k) => [k, f[k as keyof ClientFields]])) as unknown as ClientFields

export async function addClient(f: ClientFields): Promise<Client> {
  const data = { ...only(f), name: f.name.trim(), ...shown() }
  setHiddenHere(clientKey(data.name), false)
  if (mode === 'local') {
    taken(data.name, null)
    const c: Client = { id: Date.now(), ...data, hidden: false, updated_at: new Date().toISOString() }
    writeLocal([...readLocal(), c])
    return c
  }
  const r = await sb.from('clients').insert(data).select(FIELDS + (hasHidden ? ', hidden' : '')).single()
  if (r.error) throw dupName(r.error) ? new Error('A client with this name already exists.') : r.error
  return fix(r.data as unknown as Client)
}

export async function saveClient(id: number, f: ClientFields): Promise<Client> {
  const data = { ...only(f), name: f.name.trim(), ...shown() }
  setHiddenHere(clientKey(data.name), false)
  if (mode === 'local') {
    taken(data.name, id)
    const c: Client = { id, ...data, hidden: false, updated_at: new Date().toISOString() }
    writeLocal(readLocal().map((x) => (x.id === id ? c : x)))
    return c
  }
  const r = await sb.from('clients').update(data).eq('id', id).select(FIELDS + (hasHidden ? ', hidden' : ''))
  if (r.error) throw dupName(r.error) ? new Error('A client with this name already exists.') : r.error
  if (!r.data || !r.data.length) throw new Error('Not allowed')
  return fix(r.data[0] as unknown as Client)
}

export async function deleteClient(id: number) {
  if (mode === 'local') { writeLocal(readLocal().filter((c) => c.id !== id)); return }
  const r = await sb.from('clients').delete().eq('id', id)
  if (r.error) throw r.error
}

/** Delete a name from Clients while tasks, content or proposals still use it: its details are
 *  cleared and the name is hidden (so it does not come back as "Not saved"). Returns the row to keep. */
export async function hideClient(name: string, existing: Client | null): Promise<Client | null> {
  const key = clientKey(name)
  const row = { ...blankClient(existing?.name || name.trim()), hidden: true }
  if (mode === 'local') {
    const c: Client = { id: existing?.id ?? Date.now(), ...row, updated_at: new Date().toISOString() }
    writeLocal(existing ? readLocal().map((x) => (x.id === existing.id ? c : x)) : [...readLocal(), c])
    return c
  }
  if (!hasHidden) {
    if (existing) await deleteClient(existing.id)
    setHiddenHere(key, true)
    return null
  }
  const r = existing
    ? await sb.from('clients').update(row).eq('id', existing.id).select(FIELDS + ', hidden').single()
    : await sb.from('clients').insert(row).select(FIELDS + ', hidden').single()
  if (r.error) throw r.error
  return fix(r.data as unknown as Client)
}

// ---- client names for the Tasks page (everyone) ----
/** Names of saved clients that are not deleted. Everyone approved can read them through
 *  client_names() (16_client_names.sql). Before that is run: full access reads the table itself,
 *  everyone else gets [] (Content then shows the clients named in tasks and content). */
export async function listClientNames(): Promise<string[]> {
  const r = await sb.rpc('client_names')
  if (!r.error && Array.isArray(r.data)) return (r.data as Array<{ name: string } | string>).map((x) => (typeof x === 'string' ? x : x.name)).filter(Boolean)
  try {
    const hidden = hiddenHere()
    return (await listClients()).filter((c) => !c.hidden && !hidden.has(clientKey(c.name))).map((c) => c.name)
  } catch { return [] }
}
