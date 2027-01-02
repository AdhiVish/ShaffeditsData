// Proposals (Founder and Developer): client proposals built from the Shaff Edits template.
// The side panel holds every editable part; the preview beside it is the PDF, page by page.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import '../styles/proposals.css'
import { SaveToDrive } from './Drive'
import { nextCode, pdfName } from './docCode'
import { toast } from './lib'
import {
  createProposal, DEFAULT_LOOK, deleteProposal, listProposals, logoFromFile, money, PAGE_MODES, PAGES, periodDate, saveProposal, SCOPE_NAMES, scopeKeys, SERVICES, storageMode, taglineFor, taglineIsAuto, template, unifiedPages, autoTagline,
  autoStrategyIntro, autoStrategyTitle, autoCoreText, autoCoreWord, coreTextFor, coreTextIsAuto, coreWordFor, coreWordIsAuto, pillarsAreAuto, pillarsFor, strategyIntroFor, strategyIntroIsAuto, strategyTitleFor, strategyTitleIsAuto,
  newBlock, newCustomPage, uid,
  type Bg, type Block, type BlockType, type BrandBlock, type BrandItem, type CustomPage, type Item, type PageKey, type Plan, type PlanBlock, type PlanKey, type PageMode, type ProcessPage, type Proposal, type ProposalData, type ProposalLook, type ScopePage,
} from './proposalData'
import { useStore } from './store'
import ClientLogo from './ClientLogo'

const BASE = import.meta.env.BASE_URL
const LOGO_W = BASE + 'proposal/shaffedits-white.png'

function nextPeriod(): [string, string] {
  const d = new Date()
  const from = new Date(d.getFullYear(), d.getMonth() + 1, 1)
  const to = new Date(d.getFullYear(), d.getMonth() + 4, 0)
  const f = (x: Date) => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0')
  return [f(from), f(to)]
}
const CODE = 'SE-PRO'
const pdfTitle = (d: ProposalData) => pdfName('Proposal', d.client, d.ref, 'Client Name')
/** The proposal's own colours, read by the page styles. */
const lookVars = (d: ProposalData) => ({ '--pg-dark': d.look.dark, '--pg-lime': d.look.lime, '--pg-blue': d.look.blue }) as CSSProperties
const ago = (s: string) => new Date(s).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export default function Proposals() {
  const { ui, set } = useStore()
  const [list, setList] = useState<Proposal[] | null>(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    listProposals().then(setList).catch((e) => { setErr(e?.message || 'Could not load proposals.'); setList([]) })
  }, [])

  const open = (id: number | null) => { set({ propId: id }, true); window.scrollTo(0, 0) }

  if (!list) return <p className="note">Loading proposals…</p>
  if (ui.propId !== null) {
    const p = list.find((x) => x.id === ui.propId)
    if (!p) return (
      <div className="acts"><p className="note">This proposal was not found. It may have been deleted.</p>
        <button className="btn ghost" onClick={() => open(null)}>← All proposals</button></div>
    )
    return (
      <Editor
        key={p.id}
        p={p}
        codes={list.filter((x) => x.id !== p.id).map((x) => x.data.ref)}
        onBack={() => open(null)}
        onSaved={(np) => setList((l) => (l || []).map((x) => (x.id === np.id ? np : x)))}
        onDeleted={() => { setList((l) => (l || []).filter((x) => x.id !== p.id)); open(null) }}
      />
    )
  }

  async function add(from?: Proposal) {
    try {
      let d: ProposalData
      if (from) d = { ...structuredClone(from.data), client: from.data.client ? from.data.client + ' (copy)' : '' }
      else { d = template(); [d.periodFrom, d.periodTo] = nextPeriod() }
      // look again first: someone else may have used the next code since this page was opened
      const now = await listProposals()
      d.ref = nextCode(now.map((x) => x.data.ref), CODE)
      const p = await createProposal(d)
      setList([p, ...now])
      open(p.id)
    } catch (e) { toast('Could not create it: ' + ((e as Error)?.message || 'try again.')) }
  }

  async function remove(p: Proposal) {
    if (!confirm('Delete the proposal for ' + (p.client || 'Untitled proposal') + '?\n\nThis cannot be undone.')) return
    try {
      await deleteProposal(p.id)
      setList((l) => (l || []).filter((x) => x.id !== p.id))
      toast('Proposal deleted.')
    } catch { toast('Could not delete it. Check your connection and try again.') }
  }

  return (
    <div className="pp-list">
      <div className="pp-list-head">
        <div>
          <h2>Client proposals</h2>
          <p>Start from the Shaff Edits monthly proposal, change anything in the side panel and download it as a PDF.</p>
        </div>
        <button className="btn" onClick={() => add()}>+ New proposal</button>
      </div>
      {err && <p className="note" role="alert" style={{ color: 'var(--bad)' }}>{err}</p>}
      {storageMode() === 'local' && <p className="note">Saved in this browser only until supabase/12_proposals.sql is run.</p>}
      <div className="cards pp-cards">
        {list.length ? list.map((p) => (
          <div key={p.id} className="card pp-card" role="button" tabIndex={0} onClick={() => open(p.id)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(p.id) }}>
            <div className="pp-mini" aria-hidden="true"><span className="d" /><b>Monthly<br />Proposal<i>.</i></b></div>
            <div className="pp-card-b">
              <h3 className="lg-name">{p.client && <ClientLogo name={p.client} size={28} />}<span>{p.client || 'Untitled proposal'}</span></h3>
              <div className="sub">{p.data.periodFrom ? periodDate(p.data.periodFrom) + ' – ' + periodDate(p.data.periodTo) : 'No period set'}</div>
              {p.data.ref && <div className="sub pp-ref">{p.data.ref}</div>}
              <div className="sub">Edited {ago(p.updated_at)}</div>
              <div className="pp-card-acts">
                <button className="btn ghost pp-dup" onClick={(e) => { e.stopPropagation(); add(p) }}>Duplicate</button>
                <button className="btn ghost pp-dup pp-card-del" aria-label={'Delete the proposal for ' + (p.client || 'Untitled proposal')} onClick={(e) => { e.stopPropagation(); remove(p) }}>Delete</button>
              </div>
            </div>
          </div>
        )) : <p className="empty" style={{ color: 'var(--mute-inv)' }}>No proposals yet. Tap + New proposal to start one from the template.</p>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- editor

function Editor({ p, codes, onBack, onSaved, onDeleted }: { p: Proposal; codes: string[]; onBack: () => void; onSaved: (p: Proposal) => void; onDeleted: () => void }) {
  const [d, setD] = useState<ProposalData>(p.data)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [delArm, setDelArm] = useState(false)
  const [printing, setPrinting] = useState(false)
  const pageRefs = useRef<Record<string, HTMLDivElement | null>>({})

  const up = (patch: Partial<ProposalData>) => { setD((x) => ({ ...x, ...patch })); setDirty(true) }

  /** Proposals made before the official codes get theirs the first time their PDF is saved. */
  async function withCode(): Promise<ProposalData> {
    if (d.ref.trim()) return d
    const n = { ...d, ref: nextCode((await listProposals()).map((x) => x.data.ref), CODE) }
    const at = await saveProposal(p.id, n)
    setD((x) => ({ ...x, ref: n.ref }))
    onSaved({ ...p, client: n.client, data: n, updated_at: at })
    return n
  }

  async function save() {
    if (saving) return
    setSaving(true)
    try {
      const at = await saveProposal(p.id, d)
      onSaved({ ...p, client: d.client, data: d, updated_at: at })
      setDirty(false)
      toast('Proposal saved.')
    } catch (e) { toast('Could not save: ' + ((e as Error)?.message || 'check your connection.')) } finally { setSaving(false) }
  }

  // Ctrl/Cmd+S saves; leaving with unsaved changes asks first.
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveRef.current() } }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function back() {
    if (dirty && !confirm('You have unsaved changes. Leave without saving?')) return
    onBack()
  }

  async function remove() {
    if (!delArm) { setDelArm(true); setTimeout(() => setDelArm(false), 4000); return }
    try { await deleteProposal(p.id); toast('Proposal deleted.'); onDeleted() } catch { toast('Could not delete it. Try again.') }
  }

  async function pdf() {
    let named: ProposalData
    try { named = await withCode() } catch (e) { toast('Could not give it a code: ' + ((e as Error)?.message || 'check your connection.')); return }
    setPrinting(true)
    const title = document.title
    document.title = pdfTitle(named)
    // Let the print copy lay out (and fit its titles) before the print dialog opens.
    setTimeout(() => {
      const done = () => { document.title = title; setPrinting(false); window.removeEventListener('afterprint', done) }
      window.addEventListener('afterprint', done)
      window.print()
    }, 250)
  }

  // Keep the action bar and side panel just under the page's title bar while scrolling.
  useLayoutEffect(() => {
    const top = document.querySelector<HTMLElement>('header.top')
    if (!top) return
    const put = () => document.documentElement.style.setProperty('--top-h', top.offsetHeight + 'px')
    put()
    const ro = new ResizeObserver(put)
    ro.observe(top)
    return () => ro.disconnect()
  }, [])

  const jump = (k: string) => {
    const el = pageRefs.current[k]
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="pp-ed">
      <div className="pp-bar">
        <button className="btn ghost" onClick={back}>← All proposals</button>
        <span className={'pp-state' + (dirty ? ' on' : '')}>{dirty ? 'Unsaved changes' : 'All changes saved'}</span>
        <PageJump d={d} jump={jump} />
        <div className="pp-bar-r">
          <button className={'btn ghost pp-del' + (delArm ? ' armed' : '')} onClick={remove}>{delArm ? 'Tap again to delete' : 'Delete'}</button>
          <button className="btn ghost" onClick={pdf} disabled={printing}>Download PDF</button>
          <SaveToDrive client={d.client} name={pdfTitle({ ...d, ref: d.ref || nextCode(codes, CODE) })} make={async () => proposalPdf(await withCode())} />
          <button className="btn" onClick={save} disabled={saving || !dirty}>{saving ? 'Saving…' : 'Save'}</button>
        </div>
      </div>
      <div className="pp-wrap">
        <Side d={d} up={up} jump={jump} codes={codes} />
        <Preview d={d} pageRefs={pageRefs} />
      </div>
      {printing && createPortal(<div className="pp-print" style={lookVars(d)}><Doc d={d} /></div>, document.body)}
    </div>
  )
}

/** "Go to page" dropdown in the action bar: shows the page in view and jumps to the one picked. */
function PageJump({ d, jump }: { d: ProposalData; jump: (k: string) => void }) {
  const list = entries(d)
  const [cur, setCur] = useState('')
  useEffect(() => {
    const look = () => {
      const bar = document.querySelector('.pp-bar')
      const line = (bar?.getBoundingClientRect().bottom || 0) + 60
      let k = ''
      for (const el of Array.from(document.querySelectorAll<HTMLElement>('.pp-prev .pp-slot'))) { if (el.getBoundingClientRect().top <= line) k = el.dataset.k || ''; else break }
      setCur(k || (document.querySelector<HTMLElement>('.pp-prev .pp-slot')?.dataset.k ?? ''))
    }
    look()
    window.addEventListener('scroll', look, { passive: true })
    window.addEventListener('resize', look)
    return () => { window.removeEventListener('scroll', look); window.removeEventListener('resize', look) }
  }, [list.length])
  if (!list.length) return null
  return (
    <label className="pp-jump" title="Go to page">
      <span>Page</span>
      <select value={list.some((e) => e.key === cur) ? cur : list[0].key} onChange={(e) => { setCur(e.target.value); jump(e.target.value) }}>
        {list.map((e, i) => <option key={e.key} value={e.key}>{i + 1} · {e.label}</option>)}
      </select>
    </label>
  )
}

// ---------------------------------------------------------------- side panel

type Up = (patch: Partial<ProposalData>) => void

const SVC_KEYS: PageKey[] = ["content", "smm", "combo", "ads", "seo", "gads", "web", "brand"]

function Sec({ k, title, d, up, jump, children, open }: { k?: PageKey; title: string; d: ProposalData; up: Up; jump: (k: string) => void; children: ReactNode; open?: boolean }) {
  const on = k ? d.show[k] : true
  return (
    <details className={'pp-sec' + (on ? '' : ' off')} open={open} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && k) jump(k) }}>
      <summary>
        <span>{title}</span>
        {k && (
          <label className="pp-show" onClick={(e) => e.stopPropagation()} title="Include this page in the proposal">
            <input type="checkbox" checked={on} onChange={(e) => up({ show: { ...d.show, [k]: e.target.checked } })} />
            <span>{on ? 'Shown' : 'Hidden'}</span>
          </label>
        )}
      </summary>
      <div className="pp-sec-b">{children}</div>
    </details>
  )
}

function F({ label, value, onChange, area, placeholder, type }: { label: string; value: string; onChange: (v: string) => void; area?: boolean; placeholder?: string; type?: string }) {
  return (
    <label className="pp-f">
      <span>{label}</span>
      {area
        ? <textarea value={value} placeholder={placeholder} rows={3} onChange={(e) => onChange(e.target.value)} />
        : <input type={type || 'text'} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}
    </label>
  )
}

/** A line that follows the ticked services, shown as editable text. Left as the automatic line, it keeps following them;
 *  edited, it becomes this proposal's own line (stored; '' = automatic). Emptying the box while typing does not snap back until you leave it. */
function AutoField({ label, own, auto, onChange, rows = 2 }: { label: string; own: string; auto: string; onChange: (v: string) => void; rows?: number }) {
  const [draft, setDraft] = useState<string | null>(null)
  const isAuto = !own.trim()
  const set = (v: string) => { setDraft(v); onChange(v.trim() && v.trim() !== auto ? v : '') }
  return (
    <>
      <label className="pp-f">
        <span>{label}</span>
        <textarea rows={rows} value={draft ?? (isAuto ? auto : own)} onChange={(e) => set(e.target.value)} onBlur={() => setDraft(null)} />
      </label>
      <p className="pp-note">
        {isAuto
          ? 'Automatic: it changes with the services you tick. Edit it to use your own words instead.'
          : <>Your own words, kept whatever you tick. <button type="button" className="pp-link" onClick={() => { setDraft(null); onChange('') }}>Back to automatic</button></>}
      </p>
    </>
  )
}

function move<T>(a: T[], i: number, j: number): T[] {
  if (j < 0 || j >= a.length) return a
  const b = a.slice(); const [x] = b.splice(i, 1); b.splice(j, 0, x); return b
}

function Items({ value, onChange, what, max = 12, titleLabel = 'Title', textLabel = 'Text' }: { value: Item[]; onChange: (v: Item[]) => void; what: string; max?: number; titleLabel?: string; textLabel?: string }) {
  const set = (i: number, patch: Partial<Item>) => onChange(value.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  return (
    <div className="pp-items">
      {value.map((x, i) => (
        <div key={i} className="pp-item">
          <div className="pp-item-h">
            <b>{what} {i + 1}</b>
            <span>
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => onChange(move(value, i, i - 1))}>↑</button>
              <button type="button" aria-label="Move down" disabled={i === value.length - 1} onClick={() => onChange(move(value, i, i + 1))}>↓</button>
              <button type="button" aria-label={'Remove ' + what.toLowerCase()} onClick={() => onChange(value.filter((_, j) => j !== i))}>✕</button>
            </span>
          </div>
          <F label={titleLabel} value={x.title} onChange={(v) => set(i, { title: v })} />
          <F label={textLabel} value={x.text} area onChange={(v) => set(i, { text: v })} />
        </div>
      ))}
      {value.length < max && <button type="button" className="pp-add" onClick={() => onChange([...value, { title: '', text: '' }])}>+ Add {what.toLowerCase()}</button>}
    </div>
  )
}

function Plans({ b, onChange }: { b: PlanBlock; onChange: (b: PlanBlock) => void }) {
  const set = (patch: Partial<PlanBlock>) => onChange({ ...b, ...patch })
  const setPlan = (i: number, patch: Partial<Plan>) => set({ plans: b.plans.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  return (
    <>
      <F label="Page title" value={b.heading} onChange={(v) => set({ heading: v })} />
      <F label="Line under the title" value={b.intro} onChange={(v) => set({ intro: v })} />
      <F label="Table label" value={b.label} onChange={(v) => set({ label: v })} />
      <div className="pp-two">
        <label className="pp-f"><span>Recommended</span>
          <select value={b.recommended} onChange={(e) => set({ recommended: +e.target.value })}>
            <option value={-1}>None</option>
            {b.plans.map((x, i) => <option key={i} value={i}>{x.name || 'Option ' + (i + 1)}</option>)}
          </select>
        </label>
        <label className="pp-f"><span>Client's pick (Investment)</span>
          <select value={b.selected} onChange={(e) => set({ selected: +e.target.value })}>
            <option value={-1}>Not included</option>
            {b.plans.map((x, i) => <option key={i} value={i}>{x.name || 'Option ' + (i + 1)}</option>)}
          </select>
        </label>
      </div>
      {b.plans.map((x, i) => (
        <div key={i} className="pp-item">
          <div className="pp-item-h">
            <b>{x.name || 'Option ' + (i + 1)}</b>
            <span>
              <button type="button" aria-label="Move left" disabled={i === 0} onClick={() => set({ plans: move(b.plans, i, i - 1) })}>←</button>
              <button type="button" aria-label="Move right" disabled={i === b.plans.length - 1} onClick={() => set({ plans: move(b.plans, i, i + 1) })}>→</button>
              {b.plans.length > 1 && <button type="button" aria-label="Remove option" onClick={() => set({
                plans: b.plans.filter((_, j) => j !== i),
                recommended: b.recommended === i ? -1 : b.recommended > i ? b.recommended - 1 : b.recommended,
                selected: b.selected === i ? -1 : b.selected > i ? b.selected - 1 : b.selected,
              })}>✕</button>}
            </span>
          </div>
          <div className="pp-two">
            <F label="Name" value={x.name} onChange={(v) => setPlan(i, { name: v })} />
            <label className="pp-f"><span>{b.billing === 'one-time' ? 'Price, one-time (₹)' : 'Price per month (₹)'}</span>
              <input type="number" min={0} step={500} inputMode="numeric" placeholder="Empty shows —" value={x.price ?? ''}
                onChange={(e) => setPlan(i, { price: e.target.value === '' ? null : Math.max(0, +e.target.value) })} />
            </label>
          </div>
          <label className="pp-f"><span>What's included (one per line)</span>
            <textarea rows={Math.min(10, Math.max(4, x.items.length + 1))} value={x.items.join('\n')} onChange={(e) => setPlan(i, { items: e.target.value.split('\n') })} />
          </label>
          <F label="Small print at the bottom (optional)" value={x.foot} onChange={(v) => setPlan(i, { foot: v })} />
        </div>
      ))}
      {b.plans.length < 4 && <button type="button" className="pp-add" onClick={() => set({ plans: [...b.plans, { name: 'Option ' + (b.plans.length + 1), price: null, items: [], foot: '' }] })}>+ Add option</button>}
      <p className="pp-h">Notes under the table</p>
      <Items value={b.notes} onChange={(v) => set({ notes: v })} what="Note" max={5} titleLabel="Label" />
    </>
  )
}

function Brand({ b, onChange }: { b: BrandBlock; onChange: (b: BrandBlock) => void }) {
  const set = (patch: Partial<BrandBlock>) => onChange({ ...b, ...patch })
  const setItem = (i: number, patch: Partial<BrandItem>) => set({ items: b.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  const n = b.items.filter((x) => x.on).length
  return (
    <>
      <F label="Page title" value={b.heading} onChange={(v) => set({ heading: v })} />
      <F label="Line under the title" value={b.intro} onChange={(v) => set({ intro: v })} />
      <F label="Table label" value={b.label} onChange={(v) => set({ label: v })} />
      <p className="pp-h">Designs ({n} ticked)</p>
      <p className="pp-note">Only ticked designs appear in the proposal.</p>
      {b.items.map((x, i) => (
        <div key={i} className={'pp-item pp-bi' + (x.on ? ' on' : '')}>
          <div className="pp-item-h">
            <label className="pp-tick"><input type="checkbox" checked={x.on} onChange={(e) => setItem(i, { on: e.target.checked })} /><b>{x.name || 'Design ' + (i + 1)}</b></label>
            <span>
              <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => set({ items: move(b.items, i, i - 1) })}>↑</button>
              <button type="button" aria-label="Move down" disabled={i === b.items.length - 1} onClick={() => set({ items: move(b.items, i, i + 1) })}>↓</button>
              <button type="button" aria-label="Remove design" onClick={() => set({ items: b.items.filter((_, j) => j !== i) })}>✕</button>
            </span>
          </div>
          {x.on && (
            <>
              <div className="pp-two">
                <F label="Name" value={x.name} onChange={(v) => setItem(i, { name: v })} />
                <label className="pp-f"><span>Price, one-time (₹)</span>
                  <input type="number" min={0} step={500} inputMode="numeric" placeholder="Empty shows —" value={x.price ?? ''}
                    onChange={(e) => setItem(i, { price: e.target.value === '' ? null : Math.max(0, +e.target.value) })} />
                </label>
              </div>
              <F label="Short description" value={x.text} onChange={(v) => setItem(i, { text: v })} />
            </>
          )}
        </div>
      ))}
      {b.items.length < 20 && <button type="button" className="pp-add" onClick={() => set({ items: [...b.items, { name: '', text: '', price: null, on: true }] })}>+ Add design</button>}
      <p className="pp-h">Notes under the list</p>
      <Items value={b.notes} onChange={(v) => set({ notes: v })} what="Note" max={5} titleLabel="Label" />
    </>
  )
}

function Logos({ d, up }: { d: ProposalData; up: Up }) {
  const input = useRef<HTMLInputElement>(null)
  async function add(files: FileList | null) {
    if (!files) return
    const out: string[] = []
    for (const f of Array.from(files).slice(0, 4 - d.logos.length)) {
      try { out.push(await logoFromFile(f)) } catch { toast(f.name + ' is not an image.') }
    }
    if (out.length) up({ logos: [...d.logos, ...out] })
  }
  return (
    <div className="pp-f">
      <span>Client logos (up to 4, PNG with a clear background works best)</span>
      <div className="pp-logos">
        {d.logos.map((src, i) => (
          <div key={i} className="pp-logo">
            <img src={src} alt={'Logo ' + (i + 1)} />
            <span>
              <button type="button" aria-label="Move left" disabled={i === 0} onClick={() => up({ logos: move(d.logos, i, i - 1) })}>←</button>
              <button type="button" aria-label="Remove logo" onClick={() => up({ logos: d.logos.filter((_, j) => j !== i) })}>✕</button>
            </span>
          </div>
        ))}
        {d.logos.length < 4 && <button type="button" className="pp-logo add" onClick={() => input.current?.click()}>+ Add logo</button>}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = '' }} />
    </div>
  )
}

/** Shaff Edits side of the proposal: logo, name and colours. */
function LookFields({ look, onChange }: { look: ProposalLook; onChange: (l: ProposalLook) => void }) {
  const file = useRef<HTMLInputElement>(null)
  const set = (p: Partial<ProposalLook>) => onChange({ ...look, ...p })
  return (
    <>
      <p className="pp-h">Our logo</p>
      <div className="pp-ourlogo" style={{ background: look.dark }}><img src={look.logo || LOGO_W} alt="Our logo" /></div>
      <div className="pp-cacts">
        <button type="button" className="btn ghost" onClick={() => file.current?.click()}>Upload logo</button>
        {look.logo && <button type="button" className="btn ghost" onClick={() => set({ logo: '' })}>Use the Shaff Edits logo</button>}
        <input ref={file} type="file" aria-label="Our logo file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (f) try { set({ logo: await logoFromFile(f) }) } catch { toast('Could not read that image. Use a PNG or JPG.') }
        }} />
      </div>
      <F label="Name at the top of every page" value={look.name} onChange={(v) => set({ name: v })} />
      <p className="pp-h">Colours</p>
      {([['dark', 'Dark pages and bars'], ['lime', 'Lime: pages, dots and highlights'], ['blue', 'Blue: closing page, dots and numbers']] as const).map(([k, l]) => (
        <label key={k} className="pp-color"><input type="color" value={look[k]} onChange={(e) => set({ [k]: e.target.value })} /><span>{l}</span>
          {look[k] !== DEFAULT_LOOK[k] && <button type="button" className="pp-link" onClick={(e) => { e.preventDefault(); set({ [k]: DEFAULT_LOOK[k] }) }}>Undo</button>}</label>
      ))}
    </>
  )
}

function Side({ d, up, jump, codes }: { d: ProposalData; up: Up; jump: (k: string) => void; codes: string[] }) {
  const twin = !!d.ref.trim() && codes.some((c) => (c || '').toLowerCase() === d.ref.trim().toLowerCase())
  const free = nextCode(codes, CODE)
  const sp = { d, up, jump }
  const unified = unifiedPages(d)
  const list = (a: string[], i: number, v: string) => a.map((x, j) => (j === i ? v : x))
  return (
    <aside className="pp-side" aria-label="Customise the proposal">
      <Sec title="Services in this proposal" {...sp} open>
        <p className="pp-note">Tick what this client gets. Each service is its own page, and the Investment page adds up the ticked ones.</p>
        <div className="pp-svc">
          {SERVICES.map(([k, label]) => (
            <label key={k} className={d.show[k] ? 'on' : ''}>
              <input type="checkbox" checked={d.show[k]} onChange={(e) => { up({ show: { ...d.show, [k]: e.target.checked } }); if (e.target.checked) setTimeout(() => jump(k), 60) }} />
              <span>{label}</span>
              <em>{k === 'web' || k === 'brand' ? 'One-time' : 'Monthly'}</em>
            </label>
          ))}
        </div>
      </Sec>
      <div className="pp-custom-h">
        <div><b>Custom pages</b><span>Build a page from scratch about anything, and place it anywhere.</span></div>
        <button type="button" className="btn" onClick={() => { const c = newCustomPage(); up({ custom: [...d.custom, c] }); setTimeout(() => jump('x:' + c.id), 80) }}>+ Add custom page</button>
      </div>
      {d.custom.map((c, i) => (
        <CustomSec key={c.id} c={c} i={i} d={d} up={up} jump={jump} />
      ))}
      <Sec title="Client & details" {...sp}>
        <F label="Client name" value={d.client} placeholder="e.g. Mr. Uzayr" onChange={(v) => up({ client: v })} />
        <F label="Proposal code" value={d.ref} placeholder={free} onChange={(v) => up({ ref: v })} />
        <p className="pp-note">{twin ? <b className="pp-over">Another proposal already has this code. </b> : 'Given automatically; you can type your own. It is on the cover and in the PDF’s file name. '}
          {(twin || !d.ref) && <button type="button" className="pp-link" onClick={() => up({ ref: free })}>Use {free}</button>}</p>
        <div className="pp-two">
          <F label="Period from" type="date" value={d.periodFrom} onChange={(v) => up({ periodFrom: v })} />
          <F label="Period to" type="date" value={d.periodTo} onChange={(v) => up({ periodTo: v })} />
        </div>
        <Logos d={d} up={up} />
        <F label="Header on every page" value={d.header} onChange={(v) => up({ header: v })} />
        <div className="pp-two">
          <F label="Email" value={d.email} onChange={(v) => up({ email: v })} />
          <F label="Website" value={d.website} onChange={(v) => up({ website: v })} />
        </div>
      </Sec>
      <Sec title="Our logo & colours" {...sp}>
        <LookFields look={d.look} onChange={(look) => up({ look })} />
      </Sec>
      <Sec k="cover" title="Cover" {...sp}>
        <F label="Title (each word on its own line)" value={d.coverTitle} onChange={(v) => up({ coverTitle: v })} />
        <F label="Subtitle" value={d.coverSub} onChange={(v) => up({ coverSub: v })} />
      </Sec>
      <Sec k="hello" title="Hello" {...sp}>
        <F label="Title" value={d.helloTitle} onChange={(v) => up({ helloTitle: v })} />
        <AutoField label="Tagline" own={taglineIsAuto(d) ? '' : d.tagline} auto={autoTagline(d)} onChange={(v) => up({ tagline: v })} />
        <F label="Before the logos" value={d.planFor} onChange={(v) => up({ planFor: v })} />
      </Sec>
      <Sec k="strategy" title="Strategy" {...sp}>
        <AutoField label="Title" own={strategyTitleIsAuto(d) ? '' : d.strategyTitle} auto={autoStrategyTitle(d)} onChange={(v) => up({ strategyTitle: v })} rows={1} />
        <AutoField label="Line under the title" own={strategyIntroIsAuto(d) ? '' : d.strategyIntro} auto={autoStrategyIntro(d)} onChange={(v) => up({ strategyIntro: v })} rows={3} />
        <p className="pp-h">Lime box</p>
        <F label="Small label" value={d.coreLabel} onChange={(v) => up({ coreLabel: v })} />
        <AutoField label="Big word" own={coreWordIsAuto(d) ? '' : d.coreWord} auto={autoCoreWord(d)} onChange={(v) => up({ coreWord: v })} rows={1} />
        <AutoField label="Text" own={coreTextIsAuto(d) ? '' : d.coreText} auto={autoCoreText(d)} onChange={(v) => up({ coreText: v })} rows={3} />
        <p className="pp-h">Pillars</p>
        <p className="pp-note">
          {pillarsAreAuto(d)
            ? 'Automatic: they change with the services you tick. Edit any of them to use your own instead.'
            : <>Your own pillars, kept whatever you tick. <button type="button" className="pp-link" onClick={() => up({ pillars: [] })}>Back to automatic</button></>}
        </p>
        <Items value={pillarsFor(d)} onChange={(v) => up({ pillars: v })} what="Pillar" max={4} />
      </Sec>
      <Sec k="scope" title="Scope" {...sp}>
        <label className="pp-f"><span>Scope & Process pages</span>
          <select value={d.pageMode} onChange={(e) => up({ pageMode: e.target.value as PageMode })}>
            {PAGE_MODES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <p className="pp-note">{unified
          ? 'Showing one unified Scope page and one unified Process page.'
          : 'One Scope page and one Process page for each ticked service. Content Creation and Social Media Management together share one.'}</p>
        <F label="Title (all scope pages)" value={d.scopeTitle} onChange={(v) => up({ scopeTitle: v })} />
        {unified ? (
          <ScopeFields sc={d.scopeAll} onChange={(sc) => up({ scopeAll: sc })} />
        ) : (
          <>
            {!scopeKeys(d).length && <p className="pp-note">Tick a service above to get its Scope page.</p>}
            {scopeKeys(d).map((k, i) => (
              <div key={k} className="pp-scope-one">
                <p className="pp-h"><button type="button" className="pp-link" onClick={() => jump(i ? 'scope:' + k : 'scope')}>{SCOPE_NAMES[k]} →</button></p>
                <ScopeFields sc={d.scopes[k]} onChange={(sc) => up({ scopes: { ...d.scopes, [k]: sc } })} />
              </div>
            ))}
          </>
        )}
      </Sec>
      <Sec k="process" title="Process" {...sp}>
        <F label="Title (all process pages)" value={d.processTitle} onChange={(v) => up({ processTitle: v })} />
        {unified ? (
          <>
            <F label="Line under the title" value={d.processIntro} onChange={(v) => up({ processIntro: v })} />
            <F label="Small caps line" value={d.processSub} onChange={(v) => up({ processSub: v })} />
            <F label="Header (top right)" value={d.processHeader} onChange={(v) => up({ processHeader: v })} />
            <p className="pp-h">Steps</p>
            <Items value={d.process} onChange={(v) => up({ process: v })} what="Step" max={6} />
          </>
        ) : (
          <>
            {!scopeKeys(d).length && <p className="pp-note">Tick a service above to get its Process page.</p>}
            {scopeKeys(d).map((k, i) => {
              const pr = d.processes[k]
              const set = (patch: Partial<ProcessPage>) => up({ processes: { ...d.processes, [k]: { ...pr, ...patch } } })
              return (
                <div key={k} className="pp-scope-one">
                  <p className="pp-h"><button type="button" className="pp-link" onClick={() => jump(i ? 'process:' + k : 'process')}>{SCOPE_NAMES[k]} →</button></p>
                  <F label="Header (top right)" value={pr.header} onChange={(v) => set({ header: v })} />
                  <F label="Line under the title" value={pr.intro} onChange={(v) => set({ intro: v })} />
                  <F label="Small caps line" value={pr.sub} onChange={(v) => set({ sub: v })} />
                  <Items value={pr.items} onChange={(v) => set({ items: v })} what="Step" max={6} />
                </div>
              )
            })}
          </>
        )}
      </Sec>
      <details className="pp-sec pp-group">
        <summary><span>Services</span><small>{SVC_KEYS.filter((k) => d.show[k]).length} of {SVC_KEYS.length} shown</small></summary>
        <div className="pp-group-b">
        <Sec k="content" title="Content Creation" {...sp}>
          <Plans b={d.content} onChange={(b) => up({ content: b })} />
        </Sec>
        <Sec k="smm" title="Social Media Management" {...sp}>
          <Plans b={d.smm} onChange={(b) => up({ smm: b })} />
        </Sec>
        <Sec k="combo" title="Content Creation & Social Media Management" {...sp}>
          <Plans b={d.combo} onChange={(b) => up({ combo: b })} />
        </Sec>
        <Sec k="ads" title="Meta Ads" {...sp}>
          <Plans b={d.ads} onChange={(b) => up({ ads: b })} />
        </Sec>
        <Sec k="seo" title="SEO" {...sp}>
          <Plans b={d.seo} onChange={(b) => up({ seo: b })} />
        </Sec>
        <Sec k="gads" title="Google Ads" {...sp}>
          <Plans b={d.gads} onChange={(b) => up({ gads: b })} />
        </Sec>
        <Sec k="web" title="Website Design & Development" {...sp}>
          <Plans b={d.web} onChange={(b) => up({ web: b })} />
        </Sec>
        <Sec k="brand" title="Branding" {...sp}>
          <Brand b={d.brand} onChange={(b) => up({ brand: b })} />
        </Sec>
        </div>
      </details>
      <Sec k="investment" title="Investment" {...sp}>
        <F label="Title" value={d.investTitle} onChange={(v) => up({ investTitle: v })} />
        <F label="Line under the title" value={d.investIntro} onChange={(v) => up({ investIntro: v })} />
        <F label="Note under the table" value={d.investNote} area onChange={(v) => up({ investNote: v })} />
        <p className="pp-note">The rows come from the client's pick and price on each ticked service, split into Monthly and One-time, with a total for each.</p>
      </Sec>
      <Sec k="close" title="Let's make it" {...sp}>
        <div className="pp-two">
          <F label="Title, line 1" value={d.closeTitle1} onChange={(v) => up({ closeTitle1: v })} />
          <F label="Title, line 2" value={d.closeTitle2} onChange={(v) => up({ closeTitle2: v })} />
        </div>
        <p className="pp-h">Next steps</p>
        {d.steps.map((s, i) => <F key={i} label={'Step ' + (i + 1)} value={s} onChange={(v) => up({ steps: list(d.steps, i, v) })} />)}
        <p className="pp-h">Payment</p>
        <F label="Label" value={d.splitsLabel} onChange={(v) => up({ splitsLabel: v })} />
        {d.splits.map((s, i) => (
          <div key={i} className="pp-item">
            <div className="pp-two">
              <F label="Share" value={s.pct} onChange={(v) => up({ splits: d.splits.map((x, j) => (j === i ? { ...x, pct: v } : x)) })} />
              <F label="Name" value={s.title} onChange={(v) => up({ splits: d.splits.map((x, j) => (j === i ? { ...x, title: v } : x)) })} />
            </div>
            <F label="When it's due" value={s.text} area onChange={(v) => up({ splits: d.splits.map((x, j) => (j === i ? { ...x, text: v } : x)) })} />
          </div>
        ))}
        <F label="Note at the bottom" value={d.closeNote} area onChange={(v) => up({ closeNote: v })} />
      </Sec>
    </aside>
  )
}

// ---------------------------------------------------------------- preview + pages

const PAGE_W = 794 // A4 at 96 dpi
const PAGE_H = 1123

interface Entry { key: string; label: string; node: (n: number) => ReactNode; /** Pages in one group share a section number. */ grp?: string; n?: number }

/** The pages in order: standard pages that are switched on, with custom pages slotted in after the page they follow. */
function entries(d: ProposalData): Entry[] {
  const out: Entry[] = []
  const add = (after: PageKey | 'start') => d.custom.filter((c) => c.show && c.after === after).forEach((c) =>
    out.push({ key: 'x:' + c.id, label: c.title || 'Custom page', node: (n) => <CustomPg c={c} d={d} n={n} /> }))
  add('start')
  for (const [k, label] of PAGES) {
    const uni = unifiedPages(d)
    if (k === 'scope') {
      // Unified: one Scope page. Otherwise one per ticked service (Content + Social Media share one).
      if (d.show.scope) {
        if (uni) out.push({ key: 'scope', label: 'Scope', grp: 'scope', node: (n) => <ScopePg s={d.scopeAll} d={d} n={n} /> })
        else scopeKeys(d).forEach((sk, i) => out.push({ key: i ? 'scope:' + sk : 'scope', label: 'Scope · ' + SCOPE_NAMES[sk], grp: 'scope', node: (n) => <ScopePg s={d.scopes[sk]} d={d} n={n} /> }))
      }
    } else if (k === 'process') {
      if (d.show.process) {
        if (uni) out.push({ key: 'process', label, grp: 'process', node: (n) => <Page k={k} d={d} n={n} /> })
        else scopeKeys(d).forEach((sk, i) => out.push({ key: i ? 'process:' + sk : 'process', label: 'Process · ' + SCOPE_NAMES[sk], grp: 'process', node: (n) => <ProcessPg p={d.processes[sk]} d={d} n={n} /> }))
      }
    } else if (d.show[k]) out.push({ key: k, label, node: (n) => <Page k={k} d={d} n={n} /> })
    add(k)
  }
  // section numbers: every page counts once, except that all Scope pages share one number, and all Process pages another
  let sec = 0
  out.forEach((e, i) => { if (!(e.grp && out[i - 1]?.grp === e.grp)) sec++; e.n = sec })
  return out
}

function Preview({ d, pageRefs }: { d: ProposalData; pageRefs: React.MutableRefObject<Record<string, HTMLDivElement | null>> }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.6)
  const [over, setOver] = useState('')
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const fit = () => setScale(Math.min(1, el.clientWidth / PAGE_W))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Custom pages whose content runs past the bottom of the page.
  useLayoutEffect(() => {
    const t = setTimeout(() => {
      const el = box.current
      if (!el) return
      const keys = Array.from(el.querySelectorAll<HTMLElement>('.pg-cbody')).filter((b) => b.scrollHeight > b.clientHeight + 2).map((b) => b.dataset.key || '')
      const v = keys.join(',')
      setOver((o) => (o === v ? o : v))
    }, 120)
    return () => clearTimeout(t)
  })
  const list = entries(d)
  const overSet = new Set(over.split(','))
  return (
    <div className="pp-prev" ref={box} style={lookVars(d)}>
      {!list.length && <p className="note">Every page is hidden. Switch one on in the side panel.</p>}
      {list.map((e, i) => (
        <div key={e.key} data-k={e.key} className="pp-slot" ref={(el) => { pageRefs.current[e.key] = el }} style={{ height: PAGE_H * scale + 22 }}>
          <span className="pp-slot-l">{i + 1} · {e.label}{overSet.has(e.key) && <b className="pp-over"> · Too much for one page: the bottom is cut off</b>}</span>
          <div className="pp-scale" style={{ transform: `scale(${scale})` }}>{e.node(e.n!)}</div>
        </div>
      ))}
    </div>
  )
}

/** The proposal as a real PDF file (for Save to Drive): each page drawn to an image, like the calendar PDF. */
async function proposalPdf(d: ProposalData): Promise<Blob> {
  const [{ default: html2canvas }, { pagesToPdf, PDF_PX }] = await Promise.all([import('html2canvas-pro'), import('../calendarPdf')])
  const host = document.createElement('div')
  host.className = 'pp-print pp-raster'
  Object.entries(lookVars(d)).forEach(([k, v]) => host.style.setProperty(k, String(v)))
  document.body.appendChild(host)
  const root = createRoot(host)
  try {
    root.render(<Doc d={d} />)
    await new Promise((r) => setTimeout(r, 400)) // let titles fit and pictures load
    await document.fonts?.ready
    const pages: string[] = []
    for (const el of Array.from(host.querySelectorAll<HTMLElement>('.pg-wrap'))) {
      const shot = await html2canvas(el, { scale: PDF_PX.w / PAGE_W, width: PAGE_W, height: PAGE_H, backgroundColor: '#ffffff', useCORS: true, logging: false,
        onclone: (doc) => { const h = doc.querySelector<HTMLElement>('.pp-raster'); if (h) { h.style.visibility = 'visible'; h.style.left = '0px' } } })
      const c = document.createElement('canvas')
      c.width = PDF_PX.w; c.height = PDF_PX.h
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height)
      g.drawImage(shot, 0, 0, c.width, c.height)
      pages.push(c.toDataURL('image/jpeg', 0.9))
    }
    if (!pages.length) throw new Error('Every page is hidden. Switch one on first.')
    return pagesToPdf(pages)
  } finally { root.unmount(); host.remove() }
}

function Doc({ d }: { d: ProposalData }) {
  return <>{entries(d).map((e) => <div key={e.key} className="pg-wrap">{e.node(e.n!)}</div>)}</>
}

/** One line of display type, shrunk until it fits the page width. */
function Fit({ max, children, className, dep, lines = 1 }: { max: number; children: ReactNode; className?: string; dep: string; lines?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const run = () => {
      el.style.fontSize = max + 'px'
      const w = el.clientWidth, sw = el.scrollWidth
      if (lines === 1) {
        // 0.97: small safety margin so the shrunk text never touches the next column
        if (w && sw > w) el.style.fontSize = Math.floor((max * w * 0.97) / sw) + 'px'
        return
      }
      // Wrapping title: keep it on one line if that stays big; otherwise shrink until it fits in `lines` lines.
      if (!w) return
      el.style.whiteSpace = 'nowrap'
      const one = Math.floor((max * w) / el.scrollWidth)
      el.style.whiteSpace = ''
      if (one >= max * 0.62) { el.style.whiteSpace = 'nowrap'; el.style.fontSize = Math.min(max, one) + 'px'; return }
      for (let f = max; f >= 36; f -= 3) {
        el.style.fontSize = f + 'px'
        const lh = parseFloat(getComputedStyle(el).lineHeight) || f
        if (el.scrollWidth <= w && el.scrollHeight <= lh * lines + f * 0.25) break
      }
    }
    run()
    document.fonts?.ready.then(run)
  }, [max, dep, lines])
  return <div ref={ref} className={'pp-fit ' + (lines > 1 ? 'wrap ' : '') + (className || '')} style={{ fontSize: max }}>{children}</div>
}

const Dot = ({ c }: { c: 'lime' | 'blue' }) => <span className={'pp-dot ' + c} />
const nn = (i: number) => String(i).padStart(2, '0')

function Head({ d, n, header }: { d: ProposalData; n: number; header?: string }) {
  return (
    <>
      <div className="pg-head"><span>{d.look.name}</span><span>{header ?? d.header}</span></div>
      <div className="pg-sec">Section {nn(n)}</div>
    </>
  )
}

/** A service's Scope page, laid out like Shaff Edits Scope Pages.pdf. */
function ScopePg({ s, d, n }: { s: ScopePage; d: ProposalData; n: number }) {
  return (
    <section className="pg white">
      <Head d={d} n={n} header={s.header} />
      <Fit max={160} dep={d.scopeTitle} className="pg-title">{d.scopeTitle}<Dot c="blue" /></Fit>
      <h2 className="pg-scope-lead">{s.lead}</h2>
      <p className="pg-scope-text">{s.text}</p>
      <div className={'pg-grid scope2' + (s.items.length > 6 ? ' many' : '')}>
        {s.items.map((x, i) => <div key={i}><h3>{x.title}</h3><p>{x.text}</p></div>)}
      </div>
    </section>
  )
}

/** A service's Process page, laid out like Shaff Edits Process Pages by Service.pdf. */
function ProcessPg({ p, d, n }: { p: ProcessPage; d: ProposalData; n: number }) {
  return (
    <section className="pg white">
      <Head d={d} n={n} header={p.header} />
      <Fit max={168} dep={d.processTitle} className="pg-title">{d.processTitle}<Dot c="blue" /></Fit>
      <p className="pg-intro blue">{p.intro}</p>
      <p className="pg-caps">{p.sub}</p>
      <Rows items={p.items} cls="steps" />
    </section>
  )
}

/** Scope page fields (per service or unified). */
function ScopeFields({ sc, onChange }: { sc: ScopePage; onChange: (sc: ScopePage) => void }) {
  const set = (patch: Partial<ScopePage>) => onChange({ ...sc, ...patch })
  return (
    <>
      <F label="Header (top right)" value={sc.header} onChange={(v) => set({ header: v })} />
      <F label="Bold line" value={sc.lead} onChange={(v) => set({ lead: v })} />
      <F label="Text" value={sc.text} area onChange={(v) => set({ text: v })} />
      <Items value={sc.items} onChange={(v) => set({ items: v })} what="Service" max={8} />
    </>
  )
}

function Page({ k, d, n }: { k: PageKey; d: ProposalData; n: number }) {
  if (k === 'cover') return <Cover d={d} />
  if (k === 'hello') return (
    <section className="pg white">
      <Head d={d} n={n} />
      <Fit max={190} dep={d.helloTitle} className="pg-hello">{d.helloTitle}<Dot c="blue" /></Fit>
      <Fit key={taglineFor(d)} max={32} dep={taglineFor(d)} className="pg-tag">{taglineFor(d)}</Fit>
      <div className="pg-for">
        <span>{d.planFor}</span>
        {d.logos.length ? d.logos.map((s, i) => <img key={i} src={s} alt="" />) : <em>{d.client || 'Client logo'}</em>}
      </div>
      <div className="pg-rule" />
    </section>
  )
  if (k === 'strategy') return (
    <section className="pg black">
      <Head d={d} n={n} />
      <Fit key={strategyTitleFor(d)} max={168} lines={2} dep={strategyTitleFor(d)} className="pg-title pg-fade">{strategyTitleFor(d)}<Dot c="lime" /></Fit>
      <p key={strategyIntroFor(d)} className="pg-intro pg-fade">{strategyIntroFor(d)}</p>
      <div className="pg-core">
        <div><small>{d.coreLabel}</small><Fit key={coreWordFor(d)} max={84} dep={coreWordFor(d)} className="pg-core-w pg-fade">{coreWordFor(d)}</Fit></div>
        <p key={coreTextFor(d)} className="pg-fade">{coreTextFor(d)}</p>
      </div>
      <Rows key={pillarsFor(d).map((p) => p.title).join('|')} items={pillarsFor(d)} cls="pillars pg-fade-rows" />
    </section>
  )
  if (k === 'scope') return (
    <section className="pg white">
      <Head d={d} n={n} />
      <div className="pg-scope-top">
        <Fit max={160} dep={d.scopeTitle} className="pg-title">{d.scopeTitle}<Dot c="blue" /></Fit>
        <p><b>{d.scopeLead}</b> {d.scopeText}</p>
      </div>
      <div className="pg-grid">
        {d.scope.map((x, i) => <div key={i}><h3>{x.title}</h3><p>{x.text}</p></div>)}
      </div>
    </section>
  )
  if (k === 'process') return (
    <section className="pg white">
      <Head d={d} n={n} header={d.processHeader || d.header} />
      <Fit max={168} dep={d.processTitle} className="pg-title">{d.processTitle}<Dot c="blue" /></Fit>
      <p className="pg-intro blue">{d.processIntro}</p>
      <p className="pg-caps">{d.processSub}</p>
      <Rows items={d.process} cls="steps" />
    </section>
  )
  if (k === 'content') return <PlansPage b={d.content} d={d} n={n} bg="lime" />
  if (k === 'smm') return <PlansPage b={d.smm} d={d} n={n} bg="white" />
  if (k === 'combo') return <PlansPage b={d.combo} d={d} n={n} bg="lime" />
  if (k === 'ads') return <PlansPage b={d.ads} d={d} n={n} bg="lime" />
  if (k === 'seo') return <PlansPage b={d.seo} d={d} n={n} bg="white" />
  if (k === 'gads') return <PlansPage b={d.gads} d={d} n={n} bg="lime" />
  if (k === 'web') return <PlansPage b={d.web} d={d} n={n} bg="white" />
  if (k === 'brand') return <BrandPage b={d.brand} d={d} n={n} />
  if (k === 'investment') return <Invest d={d} n={n} />
  return <Close d={d} n={n} />
}

function Rows({ items, cls }: { items: Item[]; cls: string }) {
  return (
    <div className={'pg-rows ' + cls}>
      {items.map((x, i) => (
        <div key={i} className="pg-row">
          <b className="pg-num">{nn(i + 1)}</b>
          <Fit max={50} dep={x.title} className="pg-row-t">{x.title}</Fit>
          <p>{x.text}</p>
        </div>
      ))}
    </div>
  )
}

function Cover({ d }: { d: ProposalData }) {
  const words = d.coverTitle.trim().split(/\s+/).filter(Boolean)
  return (
    <section className="pg black cover">
      <span className="pg-ball" />
      <Fit max={150} dep={d.coverTitle} className="pg-cover-t">
        {words.map((w, i) => <span key={i}>{w}{i === words.length - 1 && <Dot c="lime" />}{i < words.length - 1 && <br />}</span>)}
      </Fit>
      <p className="pg-cover-s">{d.coverSub}</p>
      <div className="pg-foot">
        <div><small>Prepared for</small><b>{d.client || '—'}</b>{d.ref && <small className="ref">{d.ref}</small>}</div>
        <div className="mid"><small>Prepared by</small><img src={d.look.logo || LOGO_W} alt={d.look.name} /></div>
        <div className="r"><small>Period</small><b>{d.periodFrom ? periodDate(d.periodFrom) + ' – ' + periodDate(d.periodTo) : '—'}</b></div>
      </div>
    </section>
  )
}

const COLS = ['c-white', 'c-black', 'c-blue', 'c-white']

function PlansPage({ b, d, n, bg }: { b: PlanBlock; d: ProposalData; n: number; bg: 'lime' | 'white' }) {
  return (
    <section className={'pg ' + bg}>
      <Head d={d} n={n} />
      <Fit max={132} lines={2} dep={b.heading} className="pg-title">{b.heading}<Dot c="blue" /></Fit>
      <p className="pg-intro">{b.intro}</p>
      <div className="pg-plans">
        <div className="pg-plans-h"><span>{b.label}</span><span>{b.billing === 'one-time' ? 'One-time' : 'Monthly'}</span></div>
        <div className="pg-plans-b" style={{ gridTemplateColumns: `repeat(${b.plans.length}, 1fr)` }}>
          {b.plans.map((x, i) => (
            <div key={i} className={'pg-plan ' + COLS[i]}>
              <h4>{x.name}</h4>
              <div className="pg-badge-slot">{b.recommended === i && <span className="pg-badge">Recommended</span>}</div>
              <div className="pg-price"><span className="rs">₹</span>{money(x.price)}</div>
              <small>{b.billing === 'one-time' ? 'one-time' : 'per month'}</small>
              <ul>{x.items.filter((s) => s.trim()).map((s, j) => <li key={j}>{s}</li>)}</ul>
              {x.foot && <p className="pg-plan-f">{x.foot}</p>}
            </div>
          ))}
        </div>
      </div>
      {!!b.notes.length && (
        <div className="pg-notes">
          {b.notes.map((x, i) => <div key={i}><b>{x.title}</b><span>{x.text}</span></div>)}
        </div>
      )}
    </section>
  )
}

function brandTotal(b: BrandBlock): { n: number; price: number | null } {
  const on = b.items.filter((x) => x.on && x.name.trim())
  return { n: on.length, price: on.length && on.every((x) => x.price !== null) ? on.reduce((t, x) => t + (x.price || 0), 0) : null }
}

function BrandPage({ b, d, n }: { b: BrandBlock; d: ProposalData; n: number }) {
  const on = b.items.filter((x) => x.on && x.name.trim())
  const t = brandTotal(b)
  return (
    <section className="pg white">
      <Head d={d} n={n} />
      <Fit max={150} lines={2} dep={b.heading} className="pg-title">{b.heading}<Dot c="blue" /></Fit>
      <p className="pg-intro">{b.intro}</p>
      <div className={'pg-brand' + (on.length > 9 ? ' tight' : '')}>
        <div className="pg-plans-h"><span>{b.label}</span><span>One-time</span></div>
        {on.map((x, i) => (
          <div key={i} className="pg-brand-r">
            <b className="pg-brand-n">{nn(i + 1)}</b>
            <div><h4>{x.name}</h4>{x.text && <p>{x.text}</p>}</div>
            <strong><span className="rs">₹</span>{money(x.price)}</strong>
          </div>
        ))}
        {!on.length && <div className="pg-brand-r"><span /><p>Tick the designs this client needs in the side panel.</p></div>}
        <div className="pg-inv-t"><b>Branding total</b><strong><span className="rs">₹</span>{money(t.price)}</strong></div>
      </div>
      {!!b.notes.length && (
        <div className="pg-notes">
          {b.notes.map((x, i) => <div key={i}><b>{x.title}</b><span>{x.text}</span></div>)}
        </div>
      )}
    </section>
  )
}

interface InvRow { name: string; sub: string; price: number | null }
const sum = (rows: InvRow[]) => (rows.length && rows.every((r) => r.price !== null) ? rows.reduce((t, r) => t + (r.price || 0), 0) : null)

function Invest({ d, n }: { d: ProposalData; n: number }) {
  const picked = (k: PlanKey): InvRow[] => {
    const b = d[k]
    const p = d.show[k] && b.selected >= 0 ? b.plans[b.selected] : undefined
    return p ? [{ name: b.heading, sub: p.name, price: p.price }] : []
  }
  const monthly = (['content', 'smm', 'combo', 'ads', 'seo', 'gads'] as PlanKey[]).flatMap((k) => picked(k).map((r) => ({ ...r, billing: d[k].billing })))
  const web = picked('web').map((r) => ({ ...r, billing: d.web.billing }))
  const all = [...monthly, ...web]
  const mRows = all.filter((r) => r.billing !== 'one-time')
  const oRows: InvRow[] = all.filter((r) => r.billing === 'one-time')
  if (d.show.brand) {
    const t = brandTotal(d.brand)
    if (t.n) oRows.push({ name: d.brand.heading, sub: t.n + (t.n === 1 ? ' design' : ' designs'), price: t.price })
  }
  const table = (label: string, rows: InvRow[], total: string) => (
    <div className="pg-inv">
      <div className="pg-inv-h">{label}</div>
      {rows.map((r, i) => (
        <div key={i} className="pg-inv-r"><b>{r.name}</b><span>{r.sub}</span><strong><span className="rs">₹</span>{money(r.price)}</strong></div>
      ))}
      <div className="pg-inv-t"><b>{total}</b><strong><span className="rs">₹</span>{money(sum(rows))}</strong></div>
    </div>
  )
  return (
    <section className="pg lime">
      <Head d={d} n={n} />
      <Fit max={160} dep={d.investTitle} className="pg-title">{d.investTitle}<Dot c="blue" /></Fit>
      <p className="pg-intro">{d.investIntro}</p>
      {!!mRows.length && table('Monthly', mRows, 'Monthly total')}
      {!!oRows.length && table('One-time', oRows, 'One-time total')}
      {!mRows.length && !oRows.length && (
        <div className="pg-inv"><div className="pg-inv-h">Monthly</div><div className="pg-inv-r"><span>Pick the client's option on each service in the side panel.</span></div></div>
      )}
      <p className="pg-small">{d.investNote}</p>
    </section>
  )
}

// ---------------------------------------------------------------- custom pages

const TSIZE = { big: 150, medium: 96, small: 60 }

function CustomPg({ c, d, n }: { c: CustomPage; d: ProposalData; n: number }) {
  const dark = c.bg === 'black' || c.bg === 'blue'
  return (
    <section className={'pg ' + c.bg + ' custom'}>
      {c.head ? <Head d={d} n={n} /> : <div style={{ height: 44 }} />}
      {c.title && <Fit max={TSIZE[c.titleSize] || 150} lines={2} dep={c.title + c.titleSize} className="pg-title">{c.title}{c.dot && <Dot c={dark ? 'lime' : 'blue'} />}</Fit>}
      {c.intro && <p className="pg-intro">{c.intro}</p>}
      <div className="pg-cbody" data-key={'x:' + c.id}>
        {c.blocks.map((b) => <BlockView key={b.id} b={b} dark={dark} />)}
      </div>
    </section>
  )
}

function BlockView({ b, dark }: { b: Block; dark: boolean }) {
  switch (b.type) {
    case 'heading': return <h3 className="pg-c-h">{b.text}</h3>
    case 'text': return <p className="pg-c-t">{b.text}</p>
    case 'list': return <ul className="pg-c-l">{(b.lines || []).filter((x) => x.trim()).map((x, i) => <li key={i}>{x}</li>)}</ul>
    case 'rows': return <Rows items={b.items || []} cls={dark ? 'pillars' : 'steps'} />
    case 'grid': return <div className="pg-grid">{(b.items || []).map((x, i) => <div key={i}><h3>{x.title}</h3><p>{x.text}</p></div>)}</div>
    case 'notes': return <div className="pg-notes">{(b.items || []).map((x, i) => <div key={i}><b>{x.title}</b><span>{x.text}</span></div>)}</div>
    case 'space': return <div style={{ height: b.height || 40 }} />
    case 'image': return b.src
      ? <figure className="pg-c-img"><img src={b.src} alt="" style={{ height: b.height || 340, objectFit: b.fit || 'cover' }} />{b.caption && <figcaption>{b.caption}</figcaption>}</figure>
      : <div className="pg-c-noimg" style={{ height: b.height || 340 }}>Image</div>
    case 'table': {
      const rows = (b.rows || []).filter((r) => r.name.trim())
      const tot = rows.length && rows.every((r) => r.price !== null) ? rows.reduce((t, r) => t + (r.price || 0), 0) : null
      return (
        <div className="pg-inv">
          {b.label && <div className="pg-inv-h">{b.label}</div>}
          {rows.map((r, i) => <div key={i} className="pg-inv-r"><b>{r.name}</b><span>{r.sub}</span><strong><span className="rs">₹</span>{money(r.price)}</strong></div>)}
          {b.total && <div className="pg-inv-t"><b>{b.totalLabel || 'Total'}</b><strong><span className="rs">₹</span>{money(tot)}</strong></div>}
        </div>
      )
    }
  }
  return null
}

const BLOCKS: Array<[BlockType, string]> = [
  ['heading', 'Heading'], ['text', 'Paragraph'], ['list', 'Bullet list'], ['rows', 'Numbered steps'],
  ['grid', 'Boxes'], ['table', 'Price table'], ['image', 'Image'], ['notes', 'Notes box'], ['space', 'Space'],
]
const BG: Array<[Bg, string]> = [['white', 'White'], ['black', 'Black'], ['lime', 'Lime'], ['blue', 'Blue']]

function CustomSec({ c, i, d, up, jump }: { c: CustomPage; i: number; d: ProposalData; up: Up; jump: (k: string) => void }) {
  const [delArm, setDelArm] = useState(false)
  const set = (patch: Partial<CustomPage>) => up({ custom: d.custom.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) })
  const setBlock = (id: string, patch: Partial<Block>) => set({ blocks: c.blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) })
  const key = 'x:' + c.id
  function remove() {
    if (!delArm) { setDelArm(true); setTimeout(() => setDelArm(false), 4000); return }
    up({ custom: d.custom.filter((x) => x.id !== c.id) })
  }
  function duplicate() {
    const copy: CustomPage = { ...structuredClone(c), id: uid(), title: c.title + ' (copy)' }
    copy.blocks = copy.blocks.map((b) => ({ ...b, id: uid() }))
    const list = d.custom.slice(); list.splice(i + 1, 0, copy); up({ custom: list })
  }
  return (
    <details className={'pp-sec pp-csec' + (c.show ? '' : ' off')} onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) jump(key) }}>
      <summary>
        <span>{c.title || 'Custom page'}</span>
        <label className="pp-show" onClick={(e) => e.stopPropagation()} title="Include this page in the proposal">
          <input type="checkbox" checked={c.show} onChange={(e) => set({ show: e.target.checked })} />
          <span>{c.show ? 'Shown' : 'Hidden'}</span>
        </label>
      </summary>
      <div className="pp-sec-b">
        <div className="pp-two">
          <label className="pp-f"><span>Where it goes</span>
            <select value={c.after} onChange={(e) => { set({ after: e.target.value as CustomPage['after'] }); setTimeout(() => jump(key), 80) }}>
              <option value="start">At the very start</option>
              {PAGES.map(([k, label]) => <option key={k} value={k}>After {label}{d.show[k] ? '' : ' (hidden)'}</option>)}
            </select>
          </label>
          <label className="pp-f"><span>Background</span>
            <select value={c.bg} onChange={(e) => set({ bg: e.target.value as Bg })}>{BG.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
        </div>
        <F label="Title (leave empty for none)" value={c.title} onChange={(v) => set({ title: v })} />
        <div className="pp-two">
          <label className="pp-f"><span>Title size</span>
            <select value={c.titleSize} onChange={(e) => set({ titleSize: e.target.value as CustomPage['titleSize'] })}>
              <option value="big">Big</option><option value="medium">Medium</option><option value="small">Small</option>
            </select>
          </label>
          <div className="pp-checks">
            <label className="pp-tick"><input type="checkbox" checked={c.dot} onChange={(e) => set({ dot: e.target.checked })} /><span>Dot after title</span></label>
            <label className="pp-tick"><input type="checkbox" checked={c.head} onChange={(e) => set({ head: e.target.checked })} /><span>Header & section no.</span></label>
          </div>
        </div>
        <F label="Line under the title (optional)" value={c.intro} area onChange={(v) => set({ intro: v })} />
        <p className="pp-h">Content blocks</p>
        {c.blocks.map((b, j) => (
          <div key={b.id} className="pp-item">
            <div className="pp-item-h">
              <b>{BLOCKS.find(([t]) => t === b.type)?.[1]}</b>
              <span>
                <button type="button" aria-label="Move up" disabled={j === 0} onClick={() => set({ blocks: move(c.blocks, j, j - 1) })}>↑</button>
                <button type="button" aria-label="Move down" disabled={j === c.blocks.length - 1} onClick={() => set({ blocks: move(c.blocks, j, j + 1) })}>↓</button>
                <button type="button" aria-label="Remove block" onClick={() => set({ blocks: c.blocks.filter((x) => x.id !== b.id) })}>✕</button>
              </span>
            </div>
            <BlockEdit b={b} set={(patch) => setBlock(b.id, patch)} />
          </div>
        ))}
        <div className="pp-addblocks">
          <span>Add a block</span>
          <div>{BLOCKS.map(([t, l]) => <button key={t} type="button" onClick={() => set({ blocks: [...c.blocks, newBlock(t)] })}>+ {l}</button>)}</div>
        </div>
        <div className="pp-cacts">
          <button type="button" className="btn ghost" onClick={duplicate}>Duplicate page</button>
          <button type="button" className={'btn ghost pp-del' + (delArm ? ' armed' : '')} onClick={remove}>{delArm ? 'Tap again to delete' : 'Delete page'}</button>
        </div>
      </div>
    </details>
  )
}

function BlockEdit({ b, set }: { b: Block; set: (patch: Partial<Block>) => void }) {
  const file = useRef<HTMLInputElement>(null)
  switch (b.type) {
    case 'heading': return <F label="Heading" value={b.text || ''} onChange={(v) => set({ text: v })} />
    case 'text': return <F label="Text" area value={b.text || ''} onChange={(v) => set({ text: v })} />
    case 'list': return (
      <label className="pp-f"><span>Points (one per line)</span>
        <textarea rows={Math.min(10, Math.max(3, (b.lines || []).length + 1))} value={(b.lines || []).join('\n')} onChange={(e) => set({ lines: e.target.value.split('\n') })} />
      </label>
    )
    case 'rows': return <Items value={b.items || []} onChange={(v) => set({ items: v })} what="Step" max={8} />
    case 'grid': return <Items value={b.items || []} onChange={(v) => set({ items: v })} what="Box" max={8} />
    case 'notes': return <Items value={b.items || []} onChange={(v) => set({ items: v })} what="Note" max={6} titleLabel="Label" />
    case 'space': return (
      <label className="pp-f"><span>Height</span>
        <select value={b.height || 40} onChange={(e) => set({ height: +e.target.value })}>
          {[20, 40, 80, 140, 220].map((h) => <option key={h} value={h}>{h}px</option>)}
        </select>
      </label>
    )
    case 'image': return (
      <>
        <div className="pp-logos">
          <div className="pp-logo" style={{ gridColumn: '1 / -1', height: 110 }}>
            {b.src ? <img src={b.src} alt="" style={{ maxHeight: 90 }} /> : <span style={{ position: 'static', color: 'var(--muted)', fontSize: 13 }}>No image yet</span>}
          </div>
        </div>
        <div className="pp-two">
          <button type="button" className="pp-add" onClick={() => file.current?.click()}>{b.src ? 'Change image' : '+ Upload image'}</button>
          {b.src && <button type="button" className="pp-add" onClick={() => set({ src: '' })}>Remove image</button>}
        </div>
        <input ref={file} type="file" accept="image/*" hidden onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = ''
          if (!f) return
          try { set({ src: await logoFromFile(f, 1400) }) } catch { toast(f.name + ' is not an image.') }
        }} />
        <div className="pp-two">
          <label className="pp-f"><span>Height</span>
            <select value={b.height || 340} onChange={(e) => set({ height: +e.target.value })}>
              <option value={200}>Small</option><option value={340}>Medium</option><option value={520}>Large</option><option value={760}>Most of the page</option>
            </select>
          </label>
          <label className="pp-f"><span>Fit</span>
            <select value={b.fit || 'cover'} onChange={(e) => set({ fit: e.target.value as Block['fit'] })}>
              <option value="cover">Fill the box (crop)</option><option value="contain">Show whole image</option>
            </select>
          </label>
        </div>
        <F label="Caption (optional)" value={b.caption || ''} onChange={(v) => set({ caption: v })} />
      </>
    )
    case 'table': {
      const rows = b.rows || []
      const setRow = (i: number, patch: Partial<NonNullable<Block['rows']>[number]>) => set({ rows: rows.map((r, j) => (j === i ? { ...r, ...patch } : r)) })
      return (
        <>
          <F label="Table label" value={b.label || ''} onChange={(v) => set({ label: v })} />
          {rows.map((r, i) => (
            <div key={i} className="pp-trow">
              <input aria-label="Name" placeholder="Name" value={r.name} onChange={(e) => setRow(i, { name: e.target.value })} />
              <input aria-label="Detail" placeholder="Detail" value={r.sub} onChange={(e) => setRow(i, { sub: e.target.value })} />
              <input aria-label="Price" type="number" min={0} placeholder="₹" value={r.price ?? ''} onChange={(e) => setRow(i, { price: e.target.value === '' ? null : Math.max(0, +e.target.value) })} />
              <button type="button" aria-label="Remove row" onClick={() => set({ rows: rows.filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          <button type="button" className="pp-add" onClick={() => set({ rows: [...rows, { name: '', sub: '', price: null }] })}>+ Add row</button>
          <div className="pp-two">
            <label className="pp-tick"><input type="checkbox" checked={!!b.total} onChange={(e) => set({ total: e.target.checked })} /><span>Show total</span></label>
            {b.total && <F label="Total label" value={b.totalLabel || ''} onChange={(v) => set({ totalLabel: v })} />}
          </div>
        </>
      )
    }
  }
  return null
}

// An image, not inline drawing: inline icons are left out of the Save to Drive copy.
const SHAKE = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="288" height="288" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m11 17 2 2a1 1 0 1 0 3-3"/><path d="m14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4"/><path d="m21 3 1 11h-2"/><path d="M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3"/><path d="M3 4h8"/></svg>')
const Shake = () => <img src={SHAKE} alt="" />

function Close({ d, n }: { d: ProposalData; n: number }) {
  return (
    <section className="pg blue close">
      <Head d={d} n={n} />
      <Fit max={150} dep={d.closeTitle1 + d.closeTitle2} className="pg-close-t"><span>{d.closeTitle1}</span><br /><span className="l">{d.closeTitle2}</span></Fit>
      <div className="pg-hands">
        <span className="box"><img src={d.look.logo || LOGO_W} alt={d.look.name} /></span>
        <span className="shake"><Shake /></span>
        {d.logos.map((s, i) => <span key={i} className="box"><img className="wht" src={s} alt="" /></span>)}
        {!d.logos.length && <span className="box"><em>{d.client || 'Client'}</em></span>}
      </div>
      <div className="pg-steps">
        {d.steps.map((s, i) => <div key={i}><b>{nn(i + 1)}</b><span>{s}</span></div>)}
      </div>
      <div className="pg-split-l">{d.splitsLabel}</div>
      <div className="pg-splits">
        {d.splits.map((s, i) => <div key={i}><b>{s.pct}</b><span>{s.title}</span><p>{s.text}</p></div>)}
      </div>
      <div className="pg-close-f">
        <p>{d.closeNote}</p>
        <div><span>{d.email}</span><span>{d.website}</span></div>
      </div>
    </section>
  )
}

