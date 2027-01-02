// Saving HR documents (Founder and Developer only). In the database once supabase/24_hr_documents.sql
// has been run; until then in this browser. Company settings are one extra row with template 'settings'.
import { sb } from '../supa'
import { DEFAULT_COMPANY, type Company } from './engine'
import { blankSalary, type Salary } from './money'
import type { Block, Values } from './model'
import { TEMPLATE, type TemplateId } from './templates'

export interface DocData {
  values: Values
  blocks: Block[]
  salary: Salary
  /** Signature images as PNG data URLs. company = this document's own (else the one in Settings). */
  sigs: { company?: string; employee?: string }
  /** This document's own header, footer, colours and logo, over the ones in Settings. */
  look?: Partial<Company>
  /** This document's own name in the footer, over the template's. */
  footer?: string
}

export interface HrDoc {
  id: number
  template: TemplateId
  title: string
  employee: string
  designation: string
  reference: string
  data: DocData
  created_at: string
  updated_at: string
}
export type DocFields = Pick<HrDoc, 'template' | 'title' | 'employee' | 'designation' | 'reference' | 'data'>

export interface Settings {
  company: Company
  /** Filled into every new document. */
  legal_entity: string
  signatory: string
  signatory_title: string
  agree_city: string
  court_city: string
  /** Company signature (PNG data URL) used on documents that do not have their own. */
  signature: string
}
export const DEFAULT_SETTINGS: Settings = {
  company: DEFAULT_COMPANY, legal_entity: '', signatory: 'Shafeeq', signatory_title: 'Founder & Creative Director',
  agree_city: 'Chennai', court_city: 'Chennai', signature: '',
}

// ---- saving ----
const KEY = 'shaff-hr-docs-v1'
let mode: 'db' | 'local' = 'db'
export const docsMode = () => mode

type Row = HrDoc
function readLocal(): Row[] {
  try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : [] } catch { return [] }
}
function writeLocal(list: Row[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)) } catch { throw new Error('This browser is out of space for documents. Run supabase/24_hr_documents.sql to save them online.') }
}
const missingTable = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null
  return !!x && (x.code === '42P01' || x.code === 'PGRST205' || /relation .* does not exist|could not find the table/i.test(x.message || ''))
}
/** The database only takes the document types it knows; new ones arrive with 44_official_documents.sql. */
const saveError = (e: { code?: string; message?: string }) =>
  (e.code === '23514' && /template/.test(e.message || '') ? new Error('run supabase/44_official_documents.sql in Supabase first, then try again.') : e)
const COLS = 'id, template, title, employee, designation, reference, data, created_at, updated_at'
const fix = (d: Row): Row => {
  const x: Partial<DocData> = d.data || {}
  return { ...d, data: { values: x.values || {}, blocks: x.blocks || [], salary: x.salary || blankSalary(), sigs: x.sigs || {}, ...(x.look ? { look: x.look } : {}), ...(x.footer !== undefined ? { footer: x.footer } : {}) } }
}

let settingsRow: Row | null = null

/** All documents (newest edit first) and the company settings. */
export async function loadAll(): Promise<{ docs: HrDoc[]; settings: Settings }> {
  let rows: Row[]
  const r = await sb.from('hr_documents').select(COLS).order('updated_at', { ascending: false })
  if (r.error) {
    if (!missingTable(r.error)) throw r.error
    mode = 'local'
    rows = readLocal().sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1))
  } else { mode = 'db'; rows = (r.data as unknown as Row[]) || [] }
  settingsRow = rows.find((x) => (x.template as string) === 'settings') || null
  const s = (settingsRow?.data as unknown as Partial<Settings>) || {}
  const settings: Settings = { ...DEFAULT_SETTINGS, ...s, company: { ...DEFAULT_COMPANY, ...(s.company || {}) } }
  return { docs: rows.filter((x) => (x.template as string) !== 'settings' && TEMPLATE[x.template]).map(fix), settings }
}

export async function addDoc(f: DocFields): Promise<HrDoc> {
  if (mode === 'local') {
    const at = new Date().toISOString()
    const d: Row = { id: Date.now(), ...f, created_at: at, updated_at: at }
    writeLocal([d, ...readLocal()])
    return d
  }
  const r = await sb.from('hr_documents').insert(f).select(COLS).single()
  if (r.error) throw saveError(r.error)
  return fix(r.data as unknown as Row)
}

export async function saveDoc(id: number, f: DocFields): Promise<HrDoc> {
  if (mode === 'local') {
    const old = readLocal().find((x) => x.id === id)
    const d: Row = { id, ...f, created_at: old?.created_at || new Date().toISOString(), updated_at: new Date().toISOString() }
    writeLocal(readLocal().map((x) => (x.id === id ? d : x)))
    return d
  }
  const r = await sb.from('hr_documents').update(f).eq('id', id).select(COLS)
  if (r.error) throw r.error
  if (!r.data || !r.data.length) throw new Error('Not allowed')
  return fix(r.data[0] as unknown as Row)
}

export async function deleteDoc(id: number) {
  if (mode === 'local') { writeLocal(readLocal().filter((d) => d.id !== id)); return }
  const r = await sb.from('hr_documents').delete().eq('id', id)
  if (r.error) throw r.error
}

export async function saveSettings(s: Settings): Promise<void> {
  const f = { template: 'settings', title: 'Company settings', employee: '', designation: '', reference: '', data: s as unknown as DocData }
  if (settingsRow) settingsRow = await saveDoc(settingsRow.id, f as unknown as DocFields)
  else settingsRow = await addDoc(f as unknown as DocFields)
}
