// Leads (Founder and Developer): possible clients, from first contact to won or lost.
// Saved in the database once supabase/42_leads.sql has been run; until then in this browser.
import { sb } from '../supa'

export const STAGES = ['New', 'Contacted', 'Meeting', 'Proposal sent', 'Negotiating', 'Won', 'Lost'] as const
/** Stages still being worked on (not won or lost). */
export const OPEN_STAGES: readonly string[] = STAGES.slice(0, 5)
export const SOURCES = ['Instagram', 'Referral', 'Website', 'WhatsApp', 'Walk-in', 'Cold outreach', 'Ads', 'Other'] as const

export interface Lead {
  id: number
  name: string
  contact_person: string
  phone: string
  email: string
  instagram: string
  website: string
  location: string
  source: string
  services: string[]
  budget: number | null
  stage: string
  /** yyyy-mm-dd or null */
  follow_up: string | null
  notes: string
  created_at: string
  updated_at: string
}
export type LeadFields = Omit<Lead, 'id' | 'created_at' | 'updated_at'>

export function blankLead(): LeadFields {
  return { name: '', contact_person: '', phone: '', email: '', instagram: '', website: '', location: '', source: 'Instagram', services: [], budget: null, stage: 'New', follow_up: null, notes: '' }
}

// ---- saving ----
const KEY = 'shaff-leads-v1'
let mode: 'db' | 'local' = 'db'
export const leadsMode = () => mode

function readLocal(): Lead[] {
  try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : [] } catch { return [] }
}
function writeLocal(list: Lead[]) { localStorage.setItem(KEY, JSON.stringify(list)) }
const missingTable = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null
  return !!x && (x.code === '42P01' || x.code === 'PGRST205' || /relation .* does not exist|could not find the table/i.test(x.message || ''))
}
/** False until supabase/42_leads.sql adds the website to leads. */
let hasWebsite = true
export const leadsHaveWebsite = () => mode === 'local' || hasWebsite
const missingWebsite = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null
  return !!x && (x.code === '42703' || x.code === 'PGRST204') && /website/i.test(x.message || '')
}
const BASE_FIELDS = 'id, name, contact_person, phone, email, instagram, location, source, services, budget, stage, follow_up, notes, created_at, updated_at'
const fields = (): string => BASE_FIELDS + (hasWebsite ? ', website' : '')
const fix = (l: Lead): Lead => ({ ...blankLead(), ...l, website: l.website || '', services: l.services || [], budget: l.budget === null || l.budget === undefined ? null : Number(l.budget) })

// Overview, Business and Leads can all ask at once: one request serves them, so nothing is copied in twice.
let loading: Promise<Lead[]> | null = null
export function listLeads(): Promise<Lead[]> {
  return (loading ||= load().finally(() => { loading = null }))
}

let stuck = 0
/** Leads still only in this browser because copying them into the database failed. */
export const leadsStuck = () => stuck

/** Leads entered before the leads table existed live only in this browser. Once the table is there, copy them in
 *  together (all or none) and keep the browser copy as a backup. True when something was copied. */
async function moveLocalToDb(rows: Lead[]): Promise<boolean> {
  const local = readLocal().map(fix).filter((l) => l.name.trim())
  stuck = 0
  if (!local.length) return false
  const id = (l: Lead) => l.name.trim() + '|' + Date.parse(l.created_at)
  const have = new Set(rows.map(id))
  const add = local.filter((l) => !have.has(id(l)))
  if (add.length) {
    const r = await sb.from('leads').insert(add.map((l) => ({ ...only(l), name: l.name.trim(), created_at: l.created_at })))
    if (r.error) { stuck = add.length; return false } // not allowed or offline: they stay here, try again next time
  }
  localStorage.setItem(KEY + '-moved', JSON.stringify(local))
  localStorage.removeItem(KEY)
  return add.length > 0
}

async function load(): Promise<Lead[]> {
  hasWebsite = true
  let r = await sb.from('leads').select(fields()).order('created_at', { ascending: false })
  if (r.error && missingWebsite(r.error)) { hasWebsite = false; r = await sb.from('leads').select(fields()).order('created_at', { ascending: false }) }
  if (r.error) {
    if (!missingTable(r.error)) throw r.error
    mode = 'local'
    return readLocal().map(fix).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  }
  mode = 'db'
  const rows = ((r.data as unknown as Lead[]) || []).map(fix)
  return (await moveLocalToDb(rows)) ? load() : rows
}

/** Only the editable fields: an open lead also carries its id, which the database refuses to change. */
const only = (f: LeadFields) => Object.fromEntries(Object.keys(blankLead()).filter((k) => k !== 'website' || leadsHaveWebsite()).map((k) => [k, f[k as keyof LeadFields]])) as unknown as LeadFields

export async function addLead(f: LeadFields): Promise<Lead> {
  const data = { ...only(f), name: f.name.trim() }
  if (mode === 'local') {
    const at = new Date().toISOString()
    const l: Lead = { id: Date.now(), ...data, created_at: at, updated_at: at }
    writeLocal([l, ...readLocal()])
    return l
  }
  const r = await sb.from('leads').insert(data).select(fields()).single()
  if (r.error) throw r.error
  return fix(r.data as unknown as Lead)
}

export async function saveLead(id: number, f: LeadFields): Promise<Lead> {
  const data = { ...only(f), name: f.name.trim() }
  if (mode === 'local') {
    const old = readLocal().find((x) => x.id === id)
    const l: Lead = { id, ...data, created_at: old?.created_at || new Date().toISOString(), updated_at: new Date().toISOString() }
    writeLocal(readLocal().map((x) => (x.id === id ? l : x)))
    return l
  }
  const r = await sb.from('leads').update(data).eq('id', id).select(fields())
  if (r.error) throw r.error
  if (!r.data || !r.data.length) throw new Error('Not allowed')
  return fix(r.data[0] as unknown as Lead)
}

export async function deleteLead(id: number) {
  if (mode === 'local') { writeLocal(readLocal().filter((l) => l.id !== id)); return }
  const r = await sb.from('leads').delete().eq('id', id)
  if (r.error) throw r.error
}
