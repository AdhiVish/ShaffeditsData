// Documents (Founder and Developer): Shaff Edits HR letters, made from the original PDFs.
// Dashboard → pick a template → edit fields, wording, salary and signatures with a live preview →
// save the draft → download a real, selectable-text PDF that looks like the original.
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useIsPresent } from 'motion/react'
import '../styles/documents.css'
import { toast } from '../app/lib'
import { useStore } from '../app/store'
import { addDoc, DEFAULT_SETTINGS, deleteDoc, docsMode, loadAll, saveDoc, saveSettings, type DocFields, type HrDoc, type Settings } from './docData'
import { layout, loadFonts, type Fonts, type Page } from './engine'
import { autoSalary, blankSalary, grossA, inr, SALARY_KEYS, totalB, totalCTC, type Salary, type SalaryKey } from './money'
import { emptyCount, FIELD, GROUPS, resolve, usedFields, type Block, type FieldDef, type Sig, type Values } from './model'
import { toPdf, saveFile } from './pdf'
import { ensureFontFaces, PageSvg } from './Preview'
import { TEMPLATE, TEMPLATES, type Template, type TemplateId } from './templates'

const PAGES: Record<TemplateId, number> = { offer: 2, appointment: 5, agreement: 7, nda: 5, confirmation: 1, internship: 1 }
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x))
const todayIso = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10) }
const fyNow = () => { const d = new Date(); const y = d.getFullYear() % 100; return d.getMonth() >= 3 ? `${y}-${y + 1}` : `${y - 1}-${y}` }

/** Employee-specific values cleared by "New for another employee". */
const PERSONAL = ['intern_name', 'reg_no', 'college_dept', 'college', 'intern_role', 'intern_start', 'intern_end', 'intern_duration', 'intern_body',
  'name', 'first_name', 'gender', 'address1', 'city', 'state', 'pin', 'email', 'mobile', 'age', 'res_address', 'pan',
  'designation', 'department', 'manager', 'doj', 'ctc', 'ctc_words', 'monthly_salary', 'from_date', 'to_date', 'offer_date', 'accept_date', 'valid_until', 'work_place', 'work_mode']

function refOf(t: Template, v: Values) {
  const meta = t.blocks.find((b) => b.t === 'meta') as Extract<Block, { t: 'meta' }> | undefined
  if (!meta) return ''
  const r = resolve(v, blankSalary())
  return meta.ref.replace(/\{([A-Za-z_][A-Za-z0-9_]*)(?::[a-z]+)?(?:\|[^}]*)?\}/g, (_, k) => r.get(k) || '…')
}

function nextRefNo(docs: HrDoc[], t: TemplateId, year: string) {
  const nums = docs.filter((d) => d.template === t && (d.data.values.ref_year === year || d.data.values.ref_fy === year))
    .map((d) => parseInt(d.data.values.ref_no, 10)).filter((n) => isFinite(n))
  return String((nums.length ? Math.max(...nums) : 0) + 1).padStart(3, '0')
}

/** A new document from a template (or a copy of another document). */
function makeDoc(t: Template, settings: Settings, docs: HrDoc[], base?: HrDoc, forNewPerson = false): DocFields {
  const year = String(new Date().getFullYear())
  const values: Values = base ? clone(base.data.values) : {
    legal_entity: settings.legal_entity, signatory: settings.signatory, signatory_title: settings.signatory_title,
    agree_city: settings.agree_city, court_city: settings.court_city, ...t.defaults,
  }
  if (forNewPerson) PERSONAL.forEach((k) => delete values[k])
  values.ref_year = year
  if (t.id === 'confirmation') values.ref_fy = fyNow()
  values.ref_no = nextRefNo(docs, t.id, t.id === 'confirmation' ? values.ref_fy : year)
  values.doc_date = todayIso()
  const data = base ? clone(base.data) : { values, blocks: clone(t.blocks), salary: blankSalary(), sigs: {} }
  data.values = values
  if (forNewPerson) { data.salary = blankSalary(); data.sigs = { company: data.sigs.company } }
  return fieldsOf(t, data)
}

function fieldsOf(t: Template, data: HrDoc['data']): DocFields {
  const v = data.values
  const who = (v.name || v.intern_name || '').trim()
  return {
    template: t.id, title: t.name + (who ? ' – ' + who : ''), employee: who,
    designation: (v.designation || v.intern_role || '').trim(), reference: refOf(t, v), data,
  }
}

function fileName(d: HrDoc) {
  const t = TEMPLATE[d.template]
  const who = (d.employee || 'Draft').normalize('NFKD').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')
  return `Shaff_Edits_${t.file}_${who || 'Draft'}.pdf`
}

function pagesFor(fonts: Fonts, d: HrDoc, s: Settings): Page[] {
  const t = TEMPLATE[d.template]
  return layout(fonts, {
    blocks: d.data.blocks, r: resolve(d.data.values, d.data.salary), footer: t.footer, company: s.company,
    sigs: { company: d.data.sigs.company || s.signature || undefined, employee: d.data.sigs.employee },
  })
}

async function download(d: HrDoc, s: Settings) {
  const fonts = await loadFonts()
  const bytes = await toPdf(fonts, pagesFor(fonts, d, s), { title: d.title, subject: TEMPLATE[d.template].name })
  saveFile(bytes, fileName(d))
}

function ago(iso: string) {
  const s = (Date.now() - Date.parse(iso)) / 1000
  if (s < 60) return 'Just now'
  if (s < 3600) return Math.floor(s / 60) + ' min ago'
  if (s < 86400) return Math.floor(s / 3600) + ' h ago'
  if (s < 172800) return 'Yesterday'
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

// ---------------------------------------------------------------- icons

const Ic = ({ d, s = 18 }: { d: string; s?: number }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
)
const I = {
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  down: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  person: 'M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  trash: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6',
  doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
  plus: 'M12 5v14M5 12h14',
  save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  left: 'M15 18l-6-6 6-6', right: 'M9 18l6-6-6-6',
  zin: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3M11 8v6M8 11h6',
  zout: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3M8 11h6',
  fit: 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  spark: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z',
  x: 'M6 6l12 12M18 6L6 18',
}

// ---------------------------------------------------------------- page

export default function Documents() {
  const { ui: liveUi, set } = useStore()
  // While this page fades out it must keep showing what it showed: the address has already moved on,
  // and a second editor in the old page would swallow the first keystrokes.
  const present = useIsPresent()
  const shown = useRef(liveUi)
  if (present) shown.current = liveUi
  const ui = shown.current
  const [docs, setDocs] = useState<HrDoc[] | null>(null)
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [err, setErr] = useState('')
  const [fonts, setFonts] = useState<Fonts | null>(null)

  useEffect(() => {
    loadAll().then((r) => { setDocs(r.docs); setSettings(r.settings) }).catch((e) => { setErr(e?.message || 'Could not load documents.'); setDocs([]) })
    Promise.all([loadFonts(), ensureFontFaces()]).then(([f]) => setFonts(f)).catch(() => setErr('The document fonts did not load. Check your connection and reload.'))
  }, [])

  const go = useCallback((p: { docId?: number | null; docSub?: 'home' | 'saved' | 'settings' }) => {
    set({ docId: p.docId ?? null, docSub: p.docSub ?? 'home', delArm: false }, true)
    window.scrollTo(0, 0)
  }, [set])

  const upsert = (d: HrDoc) => setDocs((x) => [d, ...(x || []).filter((y) => y.id !== d.id)])

  async function create(t: Template, base?: HrDoc, forNewPerson = false) {
    try {
      const d = await addDoc(makeDoc(t, settings, docs || [], base, forNewPerson))
      upsert(d)
      go({ docId: d.id })
      toast(base ? (forNewPerson ? 'New copy ready for another employee.' : 'Copy made.') : t.name + ' created.')
    } catch (e) { toast('Could not create it: ' + ((e as Error)?.message || 'try again.')) }
  }
  async function remove(d: HrDoc) {
    if (!confirm(`Delete "${d.title}"?\n\nThis cannot be undone.`)) return
    try {
      await deleteDoc(d.id)
      setDocs((x) => (x || []).filter((y) => y.id !== d.id))
      if (ui.docId === d.id) go({ docSub: 'saved' })
      toast('Document deleted.')
    } catch { toast('Could not delete it. Check your connection and try again.') }
  }
  async function dl(d: HrDoc) {
    try { await download(d, settings) } catch (e) { toast('Could not make the PDF: ' + ((e as Error)?.message || 'try again.')) }
  }

  if (!docs) return <p className="note">Loading documents…</p>
  const actions: Actions = { open: (d) => go({ docId: d.id }), download: dl, duplicate: (d) => create(TEMPLATE[d.template], d), another: (d) => create(TEMPLATE[d.template], d, true), remove }

  if (ui.docId !== null) {
    const d = docs.find((x) => x.id === ui.docId)
    if (!d) return (
      <div className="acts"><p className="note">This document was not found. It may have been deleted.</p>
        <button className="btn ghost" onClick={() => go({ docSub: 'saved' })}>← Saved documents</button></div>
    )
    if (!fonts) return <p className="note">{err || 'Loading the document fonts…'}</p>
    return <Editor key={d.id} start={d} settings={settings} fonts={fonts} onBack={() => go({ docSub: 'saved' })} onSaved={upsert} actions={actions} />
  }

  return (
    <div className="dz">
      <div className="dz-tabs" role="tablist" aria-label="Documents pages">
        {([['home', 'Dashboard'], ['saved', 'Saved documents'], ['settings', 'Settings']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={ui.docSub === k} onClick={() => go({ docSub: k })}>{l}{k === 'saved' && <b>{docs.length}</b>}</button>
        ))}
      </div>
      {err && <p className="note" role="alert" style={{ color: 'var(--bad)' }}>{err}</p>}
      {docsMode() === 'local' && <p className="note">Saved in this browser only until supabase/24_hr_documents.sql is run.</p>}
      {ui.docSub === 'saved' ? <Saved docs={docs} actions={actions} />
        : ui.docSub === 'settings' ? <SettingsPage settings={settings} onSave={async (s) => { await saveSettings(s); setSettings(s); toast('Settings saved.') }} />
          : <Dashboard docs={docs} onCreate={(t) => create(t)} actions={actions} onAll={() => go({ docSub: 'saved' })} />}
    </div>
  )
}

interface Actions {
  open(d: HrDoc): void
  download(d: HrDoc): Promise<void>
  duplicate(d: HrDoc): void
  another(d: HrDoc): void
  remove(d: HrDoc): void
}

// ---------------------------------------------------------------- dashboard

function Dashboard({ docs, onCreate, actions, onAll }: { docs: HrDoc[]; onCreate(t: Template): void; actions: Actions; onAll(): void }) {
  const [pick, setPick] = useState(false)
  const card = (t: Template) => (
    <div key={t.id} className="dz-tpl">
      <span className="dz-tpl-ic"><Ic d={I.doc} s={20} /></span>
      <span className="dz-code">{t.code}</span>
      <h3>{t.name}</h3>
      <p>{t.blurb} · {PAGES[t.id]} page{PAGES[t.id] > 1 ? 's' : ''}</p>
      <button className="dz-new" onClick={() => onCreate(t)}><Ic d={I.plus} s={16} /> New document</button>
    </div>
  )
  return (
    <>
      <div className="pp-list-head">
        <div>
          <h2>Document Studio</h2>
          <p>Edit any field, see it instantly in the original layout, and download a print-ready PDF.</p>
        </div>
        <div className="dz-pickwrap">
          <button className="btn" aria-expanded={pick} onClick={() => setPick((x) => !x)}>+ Create New Document</button>
          {pick && (
            <div className="dz-pick" role="menu">
              {TEMPLATES.map((t) => <button key={t.id} role="menuitem" onClick={() => { setPick(false); onCreate(t) }}><b>{t.name}</b><span>{t.code} · {t.blurb}</span></button>)}
            </div>
          )}
        </div>
      </div>
      <h3 className="dz-h">Start from a template</h3>
      <div className="dz-tpls">{TEMPLATES.filter((t) => t.id === 'offer' || t.id === 'appointment').map(card)}</div>
      <h3 className="dz-h dz-h-sm">Other documents</h3>
      <div className="dz-tpls">{TEMPLATES.filter((t) => t.id !== 'offer' && t.id !== 'appointment').map(card)}</div>
      <div className="dz-recent-h">
        <h3 className="dz-h">Recently edited</h3>
        {docs.length > 0 && <button className="dz-link" onClick={onAll}>View all saved documents →</button>}
      </div>
      {docs.length ? <DocTable docs={docs.slice(0, 5)} actions={actions} /> : <p className="dz-empty">Nothing here yet — pick a template above to create your first document.</p>}
    </>
  )
}

// ---------------------------------------------------------------- saved list

const KINDS: Array<[string, string]> = [['', 'All types'], ['offer', 'Offer letters'], ['appointment', 'Appointment letters'], ['internship', 'Internship letters'], ['other', 'Agreements & NDAs']]

function Saved({ docs, actions }: { docs: HrDoc[]; actions: Actions }) {
  const [q, setQ] = useState('')
  const [kind, setKind] = useState('')
  const qq = q.trim().toLowerCase()
  const shown = docs.filter((d) => (!kind || TEMPLATE[d.template].group === kind) &&
    (!qq || [d.title, d.employee, d.designation, d.reference].join(' ').toLowerCase().includes(qq)))
  return (
    <>
      <div className="pp-list-head">
        <div>
          <h2>Saved Documents</h2>
          <p>Every draft and finished document. Edit, duplicate, re-download or delete.</p>
        </div>
      </div>
      <div className="filters dz-filters">
        <input type="search" placeholder="Search name, role, reference…" aria-label="Search documents" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Document type" value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      {shown.length ? <DocTable docs={shown} actions={actions} /> : <p className="dz-empty">{docs.length ? 'No documents match.' : 'No documents yet. Create one from the Dashboard.'}</p>}
    </>
  )
}

function DocTable({ docs, actions }: { docs: HrDoc[]; actions: Actions }) {
  const [busy, setBusy] = useState<number | null>(null)
  return (
    <div className="dz-table" role="table" aria-label="Documents">
      <div className="dz-tr dz-th" role="row">
        <span role="columnheader">Document</span><span role="columnheader">Type</span><span role="columnheader">Reference</span><span role="columnheader">Last edited</span><span />
      </div>
      {docs.map((d) => (
        <div key={d.id} className="dz-tr" role="row">
          <button className="dz-who" role="cell" onClick={() => actions.open(d)}>
            <span className="dz-file"><Ic d={I.doc} s={17} /></span>
            <span><b>{d.employee || 'No name yet'}</b><small>{d.designation || '—'}</small></span>
          </button>
          <span role="cell" className="dz-type">{TEMPLATE[d.template].name}</span>
          <span role="cell" className="dz-ref">{d.reference}</span>
          <span role="cell" className="dz-when">{ago(d.updated_at)}</span>
          <span role="cell" className="dz-acts">
            <button title="Edit" aria-label={'Edit ' + d.title} onClick={() => actions.open(d)}><Ic d={I.edit} /></button>
            <button title="Download PDF" aria-label={'Download ' + d.title} disabled={busy === d.id}
              onClick={async () => { setBusy(d.id); await actions.download(d); setBusy(null) }}><Ic d={I.down} /></button>
            <button title="Duplicate" aria-label={'Duplicate ' + d.title} onClick={() => actions.duplicate(d)}><Ic d={I.copy} /></button>
            <button title="Same document for another employee" aria-label={'New ' + TEMPLATE[d.template].name + ' for another employee'} onClick={() => actions.another(d)}><Ic d={I.person} /></button>
            <button title="Delete" aria-label={'Delete ' + d.title} className="dz-del" onClick={() => actions.remove(d)}><Ic d={I.trash} /></button>
          </span>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- settings

function SettingsPage({ settings, onSave }: { settings: Settings; onSave(s: Settings): Promise<void> }) {
  const [s, setS] = useState<Settings>(settings)
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(s) !== JSON.stringify(settings)
  const co = (k: keyof Settings['company'], v: string) => setS((x) => ({ ...x, company: { ...x.company, [k]: v } }))
  const field = (label: string, v: string, on: (v: string) => void, hint = '') => (
    <label>{label}<input value={v} placeholder={hint} onChange={(e) => on(e.target.value)} /></label>
  )
  return (
    <div className="editor dz-settings">
      <h3>New documents start with</h3>
      <div className="fields">
        {field('Legal entity name', s.legal_entity, (v) => setS({ ...s, legal_entity: v }), 'Registered name of the business')}
        {field('Authorised signatory', s.signatory, (v) => setS({ ...s, signatory: v }))}
        {field('Signatory designation', s.signatory_title, (v) => setS({ ...s, signatory_title: v }))}
        {field('Agreements signed at (city)', s.agree_city, (v) => setS({ ...s, agree_city: v }))}
        {field('Courts / arbitration at (city)', s.court_city, (v) => setS({ ...s, court_city: v }))}
      </div>
      <SignatureField label="Company signature (used on every document unless a document has its own)" value={s.signature} onChange={(v) => setS({ ...s, signature: v })} />
      <h3>Letterhead and footer</h3>
      <div className="fields">
        {field('Email', s.company.email, (v) => co('email', v))}
        {field('Website', s.company.website, (v) => co('website', v))}
        {field('Phone / WhatsApp', s.company.phone, (v) => co('phone', v))}
        {field('Address line 1', s.company.addr1, (v) => co('addr1', v))}
        {field('Address line 2', s.company.addr2, (v) => co('addr2', v))}
        {field('Footer: registered office', s.company.regOffice, (v) => co('regOffice', v))}
        {field('Footer: GSTIN', s.company.gstin, (v) => co('gstin', v))}
      </div>
      <div className="acts">
        <button className="btn" disabled={busy || !dirty} onClick={async () => { setBusy(true); try { await onSave(s) } catch (e) { toast('Could not save: ' + ((e as Error)?.message || 'try again.')) } setBusy(false) }}>Save settings</button>
        {dirty && <button className="btn ghost" onClick={() => setS(settings)}>Undo changes</button>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- signatures

/** Reads an image file, makes white paper transparent, trims it and returns a PNG data URL. */
async function cleanSignature(src: string): Promise<string> {
  const img = new Image()
  img.src = src
  await img.decode()
  const scale = Math.min(1, 900 / img.naturalWidth)
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale))
  const g = c.getContext('2d')!
  g.drawImage(img, 0, 0, c.width, c.height)
  const px = g.getImageData(0, 0, c.width, c.height)
  let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4
    const lum = 0.3 * px.data[i] + 0.59 * px.data[i + 1] + 0.11 * px.data[i + 2]
    const a = px.data[i + 3] * Math.min(1, Math.max(0, (235 - lum) / 60))
    px.data[i + 3] = a
    if (a > 30) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  }
  if (x1 < 0) throw new Error('No signature found in that image.')
  g.putImageData(px, 0, 0)
  const out = document.createElement('canvas')
  out.width = x1 - x0 + 9; out.height = y1 - y0 + 9
  out.getContext('2d')!.drawImage(c, x0 - 4, y0 - 4, out.width, out.height, 0, 0, out.width, out.height)
  return out.toDataURL('image/png')
}

function SignatureField({ label, value, onChange, note }: { label: string; value: string; onChange(v: string): void; note?: string }) {
  const [draw, setDraw] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  async function upload(f: File | undefined) {
    if (!f) return
    try {
      const url = await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = bad; r.readAsDataURL(f) })
      onChange(await cleanSignature(url))
    } catch (e) { toast((e as Error)?.message || 'Could not read that image.') }
    if (file.current) file.current.value = ''
  }
  return (
    <div className="dz-sig">
      <span className="dz-lab">{label}</span>
      <div className="dz-sig-box">{value ? <img src={value} alt="Signature" /> : <em>{note || 'No signature yet'}</em>}</div>
      <div className="dz-sig-acts">
        <button type="button" className="btn ghost" onClick={() => file.current?.click()}>Upload image</button>
        <button type="button" className="btn ghost" onClick={() => setDraw(true)}>Draw</button>
        {value && <button type="button" className="btn ghost danger" onClick={() => onChange('')}>Remove</button>}
        <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => upload(e.target.files?.[0])} />
      </div>
      {draw && <SigPad onDone={(v) => { setDraw(false); if (v) cleanSignature(v).then(onChange).catch(() => toast('Nothing was drawn.')) }} />}
    </div>
  )
}

function SigPad({ onDone }: { onDone(v: string | null): void }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const last = useRef<[number, number] | null>(null)
  const drew = useRef(false)
  useEffect(() => {
    const c = cv.current!
    const r = c.getBoundingClientRect()
    c.width = r.width * 2; c.height = r.height * 2
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
    g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 4.5; g.strokeStyle = '#111'
  }, [])
  const pos = (e: React.PointerEvent): [number, number] => { const r = cv.current!.getBoundingClientRect(); return [(e.clientX - r.left) * 2, (e.clientY - r.top) * 2] }
  return (
    <div className="dz-pad-bg" role="dialog" aria-modal="true" aria-label="Draw a signature">
      <div className="dz-pad">
        <b>Sign inside the box</b>
        <canvas ref={cv}
          onPointerDown={(e) => { (e.target as Element).setPointerCapture(e.pointerId); last.current = pos(e) }}
          onPointerMove={(e) => {
            if (!last.current) return
            const g = cv.current!.getContext('2d')!; const p = pos(e)
            g.beginPath(); g.moveTo(...last.current); g.lineTo(...p); g.stroke(); last.current = p; drew.current = true
          }}
          onPointerUp={() => { last.current = null }} />
        <div className="acts">
          <button className="btn ghost" onClick={() => onDone(null)}>Cancel</button>
          <button className="btn ghost" onClick={() => { const c = cv.current!; const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); drew.current = false }}>Clear</button>
          <button className="btn" onClick={() => onDone(drew.current ? cv.current!.toDataURL('image/png') : null)}>Use signature</button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- editor

type EdTab = 'details' | 'text' | 'salary' | 'signatures'

function Editor({ start, settings, fonts, onBack, onSaved, actions }: {
  start: HrDoc; settings: Settings; fonts: Fonts; onBack(): void; onSaved(d: HrDoc): void; actions: Actions
}) {
  const t = TEMPLATE[start.template]
  const [doc, setDoc] = useState<HrDoc>(start)
  const [saved, setSaved] = useState(JSON.stringify(start.data))
  const [state, setState] = useState<'saved' | 'saving' | 'dirty' | 'error'>('saved')
  const [tab, setTab] = useState<EdTab>('details')
  const [view, setView] = useState<'edit' | 'preview'>('edit')
  const [menu, setMenu] = useState(false)
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(doc.data) !== saved
  const hasSalary = doc.data.blocks.some((b) => b.t === 'salary')

  // keep the latest copy for autosave / leaving the page
  const ref = useRef(doc)
  ref.current = doc

  const save = useCallback(async (quiet: boolean) => {
    const cur = ref.current
    const f = fieldsOf(t, cur.data)
    setState('saving')
    try {
      const n = await saveDoc(cur.id, f)
      setSaved(JSON.stringify(cur.data))
      // keep whatever was typed while saving: only the list fields and the time come back
      setDoc((x) => ({ ...x, title: f.title, employee: f.employee, designation: f.designation, reference: f.reference, updated_at: n.updated_at }))
      onSaved({ ...n, data: cur.data })
      setState(JSON.stringify(ref.current.data) === JSON.stringify(cur.data) ? 'saved' : 'dirty')
      if (!quiet) toast('Draft saved.')
    } catch (e) {
      setState('error')
      if (!quiet) toast('Could not save: ' + ((e as Error)?.message || 'try again.'))
    }
  }, [t, onSaved])

  // autosave a moment after typing stops
  useEffect(() => {
    if (!dirty) return
    setState('dirty')
    const h = setTimeout(() => save(true), 1500)
    return () => clearTimeout(h)
  }, [doc.data, dirty, save])
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (JSON.stringify(ref.current.data) !== saved) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [saved])

  const setData = (fn: (d: HrDoc['data']) => HrDoc['data']) => setDoc((x) => ({ ...x, data: fn(x.data) }))
  const setVal = (k: string, v: string) => setData((d) => ({ ...d, values: { ...d.values, [k]: v } }))

  const deferred = useDeferredValue(doc)
  const pages = useMemo(() => pagesFor(fonts, deferred, settings), [fonts, deferred, settings])
  const left = emptyCount(doc.data.blocks, doc.data.values, doc.data.salary)

  async function pdf() {
    setBusy(true)
    try {
      if (dirty) await save(true)
      const bytes = await toPdf(fonts, pagesFor(fonts, ref.current, settings), { title: fieldsOf(t, ref.current.data).title, subject: t.name })
      saveFile(bytes, fileName({ ...ref.current, ...fieldsOf(t, ref.current.data) }))
    } catch (e) { toast('Could not make the PDF: ' + ((e as Error)?.message || 'try again.')) }
    setBusy(false)
  }

  const focusField = (key: string) => {
    const k = key.startsWith('sal_') || ((key === 'ctc' || key === 'ctc_words') && hasSalary) ? 'salary'
      : ['signatory', 'signatory_title', 'sign_date', 'accept_date'].includes(key) ? 'details' : 'details'
    const target = key === 'city_line' ? 'city' : key === 'title_name' || key.match(/^(her_his|Her_His|she_he|her_him)$/) ? 'gender' : key
    setTab(k); setView('edit')
    setTimeout(() => {
      const el = document.getElementById('df-' + target) as HTMLInputElement | null
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.focus({ preventScroll: true })
    }, 60)
  }

  const statusText = state === 'saving' ? 'Saving…' : state === 'error' ? 'Not saved — check your connection' : dirty ? 'Unsaved changes' : 'All changes saved'

  return (
    <div className="dz-ed">
      <div className="dz-bar">
        <button className="icon-btn dz-back" aria-label="Back to saved documents" onClick={() => { if (dirty) save(true); onBack() }}><Ic d={I.left} /></button>
        <div className="dz-bar-t">
          <h2>{fieldsOf(t, doc.data).title}</h2>
          <p>{t.name} · Draft · <span className={state === 'error' ? 'bad' : ''}>{statusText}</span>{left ? ` · ${left} field${left > 1 ? 's' : ''} to fill` : ' · Every field filled'}</p>
        </div>
        <div className="dz-bar-r">
          <div className="dz-more">
            <button className="icon-btn" aria-label="More actions" aria-expanded={menu} onClick={() => setMenu((x) => !x)}><Ic d={I.more} /></button>
            {menu && (
              <div className="dz-pick dz-menu" role="menu" onClick={() => setMenu(false)}>
                <button role="menuitem" onClick={() => actions.duplicate(ref.current)}><b>Duplicate</b><span>Same document, next reference number</span></button>
                <button role="menuitem" onClick={() => actions.another(ref.current)}><b>New for another employee</b><span>Keeps your wording, clears the person's details</span></button>
                <button role="menuitem" onClick={() => { if (confirm('Put back the original wording of every paragraph? Field values, salary and signatures stay.')) setData((d) => ({ ...d, blocks: clone(t.blocks) })) }}><b>Reset wording</b><span>Back to the original template text</span></button>
                <button role="menuitem" className="dz-danger" onClick={() => actions.remove(ref.current)}><b>Delete document</b><span>Cannot be undone</span></button>
              </div>
            )}
          </div>
          <button className="btn ghost dz-save" disabled={state === 'saving' || !dirty} onClick={() => save(false)} title="Save draft"><Ic d={I.save} s={16} /><span>Save Draft</span></button>
          <button className="btn dz-dl" disabled={busy} onClick={pdf}><Ic d={I.down} s={16} /><span>{busy ? 'Making PDF…' : 'Download PDF'}</span></button>
        </div>
      </div>

      <div className="dz-switch" role="tablist" aria-label="Edit or preview">
        <button role="tab" aria-selected={view === 'edit'} onClick={() => setView('edit')}>Edit</button>
        <button role="tab" aria-selected={view === 'preview'} onClick={() => setView('preview')}>Preview</button>
      </div>

      <div className={'dz-wrap show-' + view}>
        <section className="dz-side">
          <div className="dz-etabs" role="tablist" aria-label="Edit">
            {([['details', 'Details'], ['text', 'Text'], ...(hasSalary ? [['salary', 'Salary']] : []), ['signatures', 'Signatures']] as Array<[EdTab, string]>).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          <div className="dz-pane">
            {tab === 'details' && <DetailsTab doc={doc} hasSalary={hasSalary} setVal={setVal} />}
            {tab === 'text' && <TextTab blocks={doc.data.blocks} onChange={(blocks) => setData((d) => ({ ...d, blocks }))} />}
            {tab === 'salary' && <SalaryTab doc={doc} setVal={setVal} setSalary={(s) => setData((d) => ({ ...d, salary: s }))} />}
            {tab === 'signatures' && <SignTab doc={doc} settings={settings} setVal={setVal} setSigs={(s) => setData((d) => ({ ...d, sigs: s }))} />}
          </div>
        </section>
        <PreviewPane pages={pages} title={fieldsOf(t, doc.data).title} onField={focusField} />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- details

function FieldInput({ f, value, auto, onChange }: { f: FieldDef; value: string; auto?: string; onChange(v: string): void }) {
  const id = 'df-' + f.key
  let input: ReactNode
  if (f.type === 'select') input = (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {f.options!.map((o) => <option key={o} value={o}>{o || 'Choose…'}</option>)}
    </select>
  )
  else if (f.type === 'textarea') input = <textarea id={id} rows={f.rows || 2} value={value} placeholder={f.hint || f.ph} onChange={(e) => onChange(e.target.value)} />
  else if (f.type === 'date') input = <input id={id} type="date" value={value} onChange={(e) => onChange(e.target.value)} />
  else if (f.type === 'money') input = (
    <span className="dz-money"><i>₹</i><input id={id} inputMode="numeric" value={value} placeholder={f.ph.replace(/0/g, '0')}
      onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ''))} /></span>
  )
  else input = <input id={id} inputMode={f.type === 'number' ? 'numeric' : undefined} value={value} placeholder={auto || f.hint || f.ph} onChange={(e) => onChange(e.target.value)} />
  return (
    <div className="dz-field">
      <label htmlFor={id}>{f.label}{f.auto && <span className="dz-auto">Auto</span>}</label>
      {input}
      {f.type === 'money' && value && <small>₹ {inr(Number(value))}</small>}
      {f.help && <small>{f.help}</small>}
    </div>
  )
}

function DetailsTab({ doc, hasSalary, setVal }: { doc: HrDoc; hasSalary: boolean; setVal(k: string, v: string): void }) {
  const keys = usedFields(doc.data.blocks).filter((k) => !(hasSalary && (k === 'ctc' || k === 'ctc_words')))
  const v = doc.data.values
  const auto = resolve({ ...v, first_name: '', ctc_words: '', intern_duration: '' }, doc.data.salary)
  return (
    <>
      {GROUPS.map((g) => {
        const fs = keys.map((k) => FIELD[k]).filter((f) => f.group === g)
        if (!fs.length) return null
        return (
          <fieldset key={g} className="dz-group">
            <legend>{g}</legend>
            {fs.map((f) => <FieldInput key={f.key} f={f} value={v[f.key] || ''} auto={f.auto ? auto.get(f.key) : undefined} onChange={(x) => setVal(f.key, x)} />)}
          </fieldset>
        )
      })}
    </>
  )
}

// ---------------------------------------------------------------- text

function TA({ value, onChange, label, small }: { value: string; onChange(v: string): void; label: string; small?: boolean }) {
  const r = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { const el = r.current; if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px' } }, [value])
  return <textarea ref={r} className={small ? 'sm' : undefined} aria-label={label} rows={1} value={value} onChange={(e) => onChange(e.target.value)} />
}

const BLOCK_NAME: Record<Block['t'], string> = {
  head: 'Title', meta: 'Reference row', lines: 'Address', p: 'Paragraph', clause: 'Clause', kv: 'Key terms table', party: 'Party',
  label: 'Label', sigs: 'Signatures', witness: 'Witnesses', salary: 'Compensation table', note: 'Note', schedule: 'Prior work table',
  simplesig: 'Signature', break: 'Page break',
}

function TextTab({ blocks, onChange }: { blocks: Block[]; onChange(b: Block[]): void }) {
  const up = (i: number, b: Block) => onChange(blocks.map((x, j) => (j === i ? b : x)))
  const del = (i: number) => onChange(blocks.filter((_, j) => j !== i))
  const addP = (i: number) => onChange([...blocks.slice(0, i + 1), { t: 'p', text: 'New paragraph' }, ...blocks.slice(i + 1)])
  const sigEd = (s: Sig | null, on: (s: Sig) => void) => s && (
    <div className="dz-sub">
      <TA small label="Label" value={s.label} onChange={(v) => on({ ...s, label: v })} />
      <TA small label="Name" value={s.name} onChange={(v) => on({ ...s, name: v })} />
      <TA small label="Second line" value={s.line2} onChange={(v) => on({ ...s, line2: v })} />
      <TA small label="Date line" value={s.date} onChange={(v) => on({ ...s, date: v })} />
    </div>
  )
  return (
    <>
      <p className="dz-help">Change any wording here; the preview updates as you type. Words in <code>{'{curly brackets}'}</code> are filled from the Details tab — keep the brackets to keep the link. Put <code>**double stars**</code> around words to make them bold.</p>
      {blocks.map((b, i) => {
        let body: ReactNode = null
        if (b.t === 'head') body = <><TA small label="Eyebrow" value={b.eyebrow} onChange={(v) => up(i, { ...b, eyebrow: v })} /><TA label="Title" value={b.title} onChange={(v) => up(i, { ...b, title: v })} /><TA small label="Subtitle" value={b.sub} onChange={(v) => up(i, { ...b, sub: v })} /></>
        else if (b.t === 'meta') body = <><TA small label="Reference" value={b.ref} onChange={(v) => up(i, { ...b, ref: v })} /><TA small label="Date" value={b.date} onChange={(v) => up(i, { ...b, date: v })} /><TA small label="Classification" value={b.cls} onChange={(v) => up(i, { ...b, cls: v })} /></>
        else if (b.t === 'lines') body = <TA label="Lines" value={b.lines.join('\n')} onChange={(v) => up(i, { ...b, lines: v.split('\n') })} />
        else if (b.t === 'p' || b.t === 'party' || b.t === 'note' || b.t === 'label') body = <TA label={BLOCK_NAME[b.t]} value={b.text} onChange={(v) => up(i, { ...b, text: v })} />
        else if (b.t === 'kv') body = b.rows.map(([k, v], r) => (
          <div key={r} className="dz-kv"><TA small label="Term" value={k} onChange={(x) => up(i, { ...b, rows: b.rows.map((y, j) => (j === r ? [x, y[1]] : y)) })} />
            <TA small label="Value" value={v} onChange={(x) => up(i, { ...b, rows: b.rows.map((y, j) => (j === r ? [y[0], x] : y)) })} /></div>
        ))
        else if (b.t === 'clause') body = (
          <>
            <div className="dz-kv dz-cl"><TA small label="Number" value={b.num} onChange={(v) => up(i, { ...b, num: v })} /><TA small label="Clause title" value={b.title} onChange={(v) => up(i, { ...b, title: v })} /></div>
            {b.body.map((it, k) => {
              const setIt = (n: typeof it) => up(i, { ...b, body: b.body.map((x, j) => (j === k ? n : x)) })
              const rmIt = () => up(i, { ...b, body: b.body.filter((_, j) => j !== k) })
              if (it.t === 'p') return <div key={k} className="dz-row"><TA label="Paragraph" value={it.text} onChange={(v) => setIt({ ...it, text: v })} /><button className="dz-x" aria-label="Remove paragraph" onClick={rmIt}><Ic d={I.x} s={14} /></button></div>
              return (
                <div key={k} className="dz-list">
                  {it.items.map((s, n) => (
                    <div key={n} className="dz-row"><span className="dz-mk">{it.t === 'list' ? String.fromCharCode(97 + n) + '.' : '•'}</span>
                      <TA label="List item" value={s} onChange={(v) => setIt({ ...it, items: it.items.map((x, j) => (j === n ? v : x)) })} />
                      <button className="dz-x" aria-label="Remove item" onClick={() => setIt({ ...it, items: it.items.filter((_, j) => j !== n) })}><Ic d={I.x} s={14} /></button></div>
                  ))}
                  <button className="dz-add" onClick={() => setIt({ ...it, items: [...it.items, 'New item'] })}>+ Item</button>
                </div>
              )
            })}
            <button className="dz-add" onClick={() => up(i, { ...b, body: [...b.body, { t: 'p', text: 'New paragraph' }] })}>+ Paragraph in this clause</button>
          </>
        )
        else if (b.t === 'sigs') body = (
          <>
            {b.box && <><TA small label="Box title" value={b.box.title} onChange={(v) => up(i, { ...b, box: { ...b.box!, title: v } })} /><TA label="Box text" value={b.box.text} onChange={(v) => up(i, { ...b, box: { ...b.box!, text: v } })} /></>}
            {sigEd(b.left, (s) => up(i, { ...b, left: s }))}
            {sigEd(b.right, (s) => up(i, { ...b, right: s }))}
          </>
        )
        else if (b.t === 'witness') body = <TA label="Witness lines" value={b.lines.join('\n')} onChange={(v) => up(i, { ...b, lines: v.split('\n') })} />
        else if (b.t === 'schedule') body = b.rows.map(([a, c], r) => (
          <div key={r} className="dz-kv"><TA small label={'Row ' + (r + 1) + ' title'} value={a} onChange={(x) => up(i, { ...b, rows: b.rows.map((y, j) => (j === r ? [x, y[1]] : y)) })} />
            <TA small label={'Row ' + (r + 1) + ' year & format'} value={c} onChange={(x) => up(i, { ...b, rows: b.rows.map((y, j) => (j === r ? [y[0], x] : y)) })} /></div>
        ))
        else if (b.t === 'simplesig') body = <><TA small label="Name" value={b.name} onChange={(v) => up(i, { ...b, name: v })} /><TA small label="Designation" value={b.title} onChange={(v) => up(i, { ...b, title: v })} /></>
        else if (b.t === 'salary') body = <p className="dz-help">Amounts are edited in the Salary tab.</p>
        const name = b.t === 'clause' ? `${b.num} ${b.title}` : BLOCK_NAME[b.t]
        return (
          <details key={i} className="dz-blk" open={b.t === 'p' || b.t === 'lines'}>
            <summary><span>{name}</span>
              {b.t !== 'salary' && <button className="dz-x" title="Remove from this document" aria-label={'Remove ' + name} onClick={(e) => { e.preventDefault(); if (confirm(`Remove "${name}" from this document?`)) del(i) }}><Ic d={I.trash} s={14} /></button>}
            </summary>
            <div className="dz-blk-b">{body}<button className="dz-add" onClick={() => addP(i)}>+ Paragraph below</button></div>
          </details>
        )
      })}
    </>
  )
}

// ---------------------------------------------------------------- salary

const SAL_ROWS: Array<['sec', string] | ['row', SalaryKey, string] | ['tot', 'gross' | 'b' | 'ctc', string]> = [
  ['sec', 'A · Fixed earnings'],
  ['row', 'basic', 'Basic salary (≥ 50% of total remuneration)'], ['row', 'hra', 'House rent allowance (HRA)'],
  ['row', 'special', 'Special allowance'], ['row', 'other', 'Other allowances (e.g. internet / LTA)'],
  ['tot', 'gross', 'Gross salary (A)'],
  ['sec', 'B · Employer contributions'],
  ['row', 'pf', 'Employer PF contribution (12% of PF wages)'], ['row', 'esi', 'Employer ESI contribution (if applicable)'],
  ['row', 'gratuity', 'Gratuity (4.81% of basic)'], ['row', 'medical', 'Group medical insurance premium'],
  ['tot', 'b', 'Total employer contributions (B)'],
  ['sec', 'C · Variable (if applicable)'],
  ['row', 'bonus', 'Performance bonus / incentive (target)'],
  ['tot', 'ctc', 'Total annual CTC (A + B + C)'],
]

function SalaryTab({ doc, setVal, setSalary }: { doc: HrDoc; setVal(k: string, v: string): void; setSalary(s: Salary): void }) {
  const s = doc.data.salary
  const v = doc.data.values
  const ctc = Number(v.ctc || 0)
  const auto = resolve({ ...v, ctc_words: '' }, s)
  const num = (x: string) => (x.replace(/[^0-9]/g, '') === '' ? null : Number(x.replace(/[^0-9]/g, '')))
  const show = (n: number | null) => (n === null ? '' : inr(n))
  const set = (k: SalaryKey, n: number | null) => setSalary({ ...s, [k]: n })
  const total = totalCTC(s)
  return (
    <>
      <FieldInput f={FIELD.ctc} value={v.ctc || ''} onChange={(x) => setVal('ctc', x)} />
      <FieldInput f={FIELD.ctc_words} value={v.ctc_words || ''} auto={auto.get('ctc_words')} onChange={(x) => setVal('ctc_words', x)} />
      <div className="acts">
        <button className="btn ghost dz-autofill" disabled={!ctc} onClick={() => setSalary(autoSalary(ctc, s))}><Ic d={I.spark} s={16} /> Auto-fill structure from CTC</button>
        {SALARY_KEYS.some((k) => s[k] !== null) && <button className="btn ghost" onClick={() => { if (confirm('Clear every amount in the table?')) setSalary(blankSalary()) }}>Clear table</button>}
      </div>
      <p className="dz-help">Basic 50% of CTC, HRA 40% of basic, employer PF 12% of basic (on up to ₹15,000), gratuity 4.81% of basic, ESI only if gross is ₹21,000 a month or less; special allowance takes the rest. Change any amount after.</p>
      <div className="dz-sal" role="table" aria-label="Compensation structure">
        <div className="dz-sal-h" role="row"><span>Component</span><span>Monthly ₹</span><span>Annual ₹</span></div>
        {SAL_ROWS.map((r, i) => {
          if (r[0] === 'sec') return <div key={i} className="dz-sal-sec" role="row">{r[1]}</div>
          if (r[0] === 'tot') {
            const n = r[1] === 'gross' ? grossA(s) : r[1] === 'b' ? totalB(s) : totalCTC(s)
            return <div key={i} className="dz-sal-r tot" role="row"><span>{r[2]}</span><input readOnly tabIndex={-1} aria-label={r[2] + ' monthly'} value={r[1] === 'ctc' ? '—' : show(n === null ? null : n / 12)} /><input readOnly tabIndex={-1} aria-label={r[2] + ' annual'} value={show(n)} /></div>
          }
          const k = r[1]
          return (
            <div key={i} className="dz-sal-r" role="row">
              <span title={r[2]}>{r[2]}</span>
              {k === 'bonus' ? <input readOnly tabIndex={-1} aria-label={r[2] + ' monthly'} value="—" />
                : <input id={'df-sal_' + k} inputMode="numeric" aria-label={r[2] + ' monthly'} placeholder="0,000" value={show(s[k] === null ? null : s[k]! / 12)} onChange={(e) => { const n = num(e.target.value); set(k, n === null ? null : n * 12) }} />}
              <input inputMode="numeric" aria-label={r[2] + ' annual'} placeholder="0,00,000" value={show(s[k])} onChange={(e) => set(k, num(e.target.value))} />
            </div>
          )
        })}
      </div>
      {total !== null && ctc > 0 && Math.round(total) !== Math.round(ctc) && (
        <p className="dz-help dz-warn">The table adds up to ₹ {inr(total)} but the CTC is ₹ {inr(ctc)}. Adjust an amount, or use Auto-fill.</p>
      )}
    </>
  )
}

// ---------------------------------------------------------------- signatures tab

function SignTab({ doc, settings, setVal, setSigs }: { doc: HrDoc; settings: Settings; setVal(k: string, v: string): void; setSigs(s: HrDoc['data']['sigs']): void }) {
  const used = new Set(usedFields(doc.data.blocks))
  const v = doc.data.values
  const sg = doc.data.sigs
  const hasEmp = JSON.stringify(doc.data.blocks).includes('"who":"employee"')
  return (
    <>
      <fieldset className="dz-group">
        <legend>Company</legend>
        {(['signatory', 'signatory_title', 'sign_date'] as const).filter((k) => used.has(k)).map((k) => <FieldInput key={k} f={FIELD[k]} value={v[k] || ''} onChange={(x) => setVal(k, x)} />)}
        <SignatureField label="Signature on this document" value={sg.company || ''} note={settings.signature ? 'Using the company signature from Settings' : 'No signature — add one here or in Settings'}
          onChange={(x) => setSigs({ ...sg, company: x || undefined })} />
        {settings.signature && !sg.company && <img className="dz-sig-def" src={settings.signature} alt="Company signature from Settings" />}
      </fieldset>
      {hasEmp && (
        <fieldset className="dz-group">
          <legend>Employee</legend>
          {used.has('accept_date') && <FieldInput f={FIELD.accept_date} value={v.accept_date || ''} onChange={(x) => setVal('accept_date', x)} />}
          <SignatureField label="Employee signature" value={sg.employee || ''} note="Leave empty for the employee to sign by hand" onChange={(x) => setSigs({ ...sg, employee: x || undefined })} />
        </fieldset>
      )}
    </>
  )
}

// ---------------------------------------------------------------- preview

function PreviewPane({ pages, title, onField }: { pages: Page[]; title: string; onField(k: string): void }) {
  const box = useRef<HTMLDivElement>(null)
  const [fitW, setFitW] = useState(600)
  const [zoom, setZoom] = useState<number | null>(null) // null = fit to width
  const [cur, setCur] = useState(0)
  const [mark, setMark] = useState(false)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setFitW(Math.max(200, el.clientWidth - 32)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const fit = fitW / 595.28
  const scale = zoom ?? fit
  const onScroll = () => {
    const el = box.current
    if (!el) return
    const kids = Array.from(el.querySelectorAll<HTMLElement>('.dz-page'))
    const mid = el.scrollTop + el.clientHeight / 3
    let i = 0
    kids.forEach((k, j) => { if (k.offsetTop <= mid) i = j })
    setCur(i)
  }
  const goPage = (i: number) => {
    const el = box.current?.querySelectorAll<HTMLElement>('.dz-page')[i]
    if (el && box.current) box.current.scrollTo({ top: el.offsetTop - 12, behavior: 'smooth' })
  }
  const n = pages.length
  return (
    <section className="dz-prev" aria-label="Preview">
      <div className="dz-ptools">
        <button className="icon-btn" aria-label="Previous page" disabled={cur <= 0} onClick={() => goPage(cur - 1)}><Ic d={I.left} /></button>
        <span className="dz-pn">Page {Math.min(cur + 1, n)} / {n}</span>
        <button className="icon-btn" aria-label="Next page" disabled={cur >= n - 1} onClick={() => goPage(cur + 1)}><Ic d={I.right} /></button>
        <span className="dz-sp" />
        <button className="icon-btn" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.3, Math.round((scale - 0.1) * 10) / 10))}><Ic d={I.zout} /></button>
        <span className="dz-pn dz-z">{Math.round(scale * 100)}%</span>
        <button className="icon-btn" aria-label="Zoom in" onClick={() => setZoom(Math.min(3, Math.round((scale + 0.1) * 10) / 10))}><Ic d={I.zin} /></button>
        <button className={'icon-btn' + (zoom === null ? ' on' : '')} aria-label="Fit to width" aria-pressed={zoom === null} onClick={() => setZoom(null)}><Ic d={I.fit} /></button>
        <button className={'icon-btn' + (mark ? ' on' : '')} aria-label="Show filled-in fields" title="Show filled-in fields" aria-pressed={mark} onClick={() => setMark((x) => !x)}><Ic d={I.eye} /></button>
      </div>
      <div className="dz-pages" ref={box} onScroll={onScroll}>
        {pages.map((p, i) => (
          <div key={i} className="dz-page" style={{ width: 595.28 * scale, height: 841.89 * scale }}>
            <PageSvg page={p} mark={mark} onField={onField} label={`${title}, page ${i + 1} of ${n}`} />
          </div>
        ))}
      </div>
    </section>
  )
}
