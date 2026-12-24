// Leads (Founder and Developer): possible clients, from first contact to won or lost.
// Saved in the database once supabase/22_leads.sql has been run; until then in this browser.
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
  return { name: '', contact_person: '', phone: '', email: '', instagram: '', location: '', source: 'Instagram', services: [], budget: null, stage: 'New', follow_up: null, notes: '' }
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
const FIELDS: string = 'id, name, contact_person, phone, email, instagram, location, source, services, budget, stage, follow_up, notes, created_at, updated_at'
const fix = (l: Lead): Lead => ({ ...blankLead(), ...l, services: l.services || [], budget: l.budget === null || l.budget === undefined ? null : Number(l.budget) })

export async function listLeads(): Promise<Lead[]> {
  const r = await sb.from('leads').select(FIELDS).order('created_at', { ascending: false })
  if (r.error) {
    if (!missingTable(r.error)) throw r.error
    mode = 'local'
    return readLocal().map(fix).sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  }
  mode = 'db'
  return ((r.data as unknown as Lead[]) || []).map(fix)
}

/** Only the editable fields: an open lead also carries its id, which the database refuses to change. */
const only = (f: LeadFields) => Object.fromEntries(Object.keys(blankLead()).map((k) => [k, f[k as keyof LeadFields]])) as unknown as LeadFields

export async function addLead(f: LeadFields): Promise<Lead> {
  const data = { ...only(f), name: f.name.trim() }
  if (mode === 'local') {
    const at = new Date().toISOString()
    const l: Lead = { id: Date.now(), ...data, created_at: at, updated_at: at }
    writeLocal([l, ...readLocal()])
    return l
  }
  const r = await sb.from('leads').insert(data).select(FIELDS).single()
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
  const r = await sb.from('leads').update(data).eq('id', id).select(FIELDS)
  if (r.error) throw r.error
  if (!r.data || !r.data.length) throw new Error('Not allowed')
  return fix(r.data[0] as unknown as Lead)
}

export async function deleteLead(id: number) {
  if (mode === 'local') { writeLocal(readLocal().filter((l) => l.id !== id)); return }
  const r = await sb.from('leads').delete().eq('id', id)
  if (r.error) throw r.error
}
