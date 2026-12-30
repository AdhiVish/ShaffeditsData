// Leads (Founder and Developer): possible clients, from first contact to won or lost,
// with the next follow-up date. "Make client" turns a won lead into a client.
import { useEffect, useState } from 'react'
import '../styles/clients.css'
import { addClient, blankClient, clientKey, listClients, saveClient, type ClientFields } from './clientData'
import { addLead, blankLead, deleteLead, leadsHaveWebsite, leadsMode, leadsStuck, listLeads, OPEN_STAGES, saveLead, SOURCES, STAGES, type Lead, type LeadFields } from './leadData'
import { fmtD, iso, SERV, toast } from './lib'
import { useStore } from './store'

const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 0 })
const STAGE_TAG: Record<string, string> = { New: 'st2', Contacted: 'st1', Meeting: 'st1', 'Proposal sent': 'st4', Negotiating: 'st4', Won: 'st3', Lost: 'st0' }
const isOpen = (l: LeadFields) => OPEN_STAGES.includes(l.stage)

/** "Today", "Tomorrow", "12 Dec (3 days late)" for a follow-up date. */
function followText(d: string | null): { text: string; late: boolean } {
  if (!d) return { text: 'No follow-up set', late: false }
  const today = iso(0)
  if (d === today) return { text: 'Follow up today', late: false }
  if (d === iso(1)) return { text: 'Follow up tomorrow', late: false }
  if (d < today) {
    const days = Math.round((Date.parse(today) - Date.parse(d)) / 864e5)
    return { text: 'Follow up ' + fmtD(d) + ' · ' + days + 'd late', late: true }
  }
  return { text: 'Follow up ' + fmtD(d), late: false }
}

export default function Leads() {
  const { ui, set } = useStore()
  const [list, setList] = useState<Lead[] | null>(null)
  const [err, setErr] = useState('')
  const [draft, setDraft] = useState<LeadFields | null>(null)
  const [q, setQ] = useState('')
  const [stage, setStage] = useState('')

  useEffect(() => {
    listLeads().then(setList).catch((e) => { setErr(e?.message || 'Could not load leads.'); setList([]) })
  }, [])

  const open = (id: number | null) => { setDraft(null); set({ leadId: id, delArm: false }, true); window.scrollTo(0, 0) }

  async function remove(l: Lead) {
    if (!confirm('Delete the lead ' + l.name + '?\n\nThis cannot be undone.')) return
    try {
      await deleteLead(l.id)
      setList((x) => (x || []).filter((y) => y.id !== l.id))
      if (ui.leadId === l.id) open(null)
      toast('Lead deleted.')
    } catch { toast('Could not delete it. Check your connection and try again.') }
  }

  /** Copy a lead into Clients (or open the client if one has that name), and mark the lead Won. */
  async function makeClient(l: Lead, f: LeadFields) {
    try {
      const fields: ClientFields = {
        ...blankClient(f.name.trim()), contact_person: f.contact_person, phone: f.phone, email: f.email, instagram: f.instagram, website: f.website,
        location: f.location, services: f.services, monthly_fee: f.budget, start_date: iso(0), status: 'Onboarding', notes: f.notes,
      }
      const existing = (await listClients()).find((c) => clientKey(c.name) === clientKey(f.name))
      const c = existing && !existing.hidden ? existing : existing ? await saveClient(existing.id, fields) : await addClient(fields)
      const won = await saveLead(l.id, { ...f, stage: 'Won' })
      setList((x) => (x || []).map((y) => (y.id === won.id ? won : y)))
      toast(existing && !existing.hidden ? c.name + ' is already a client. Lead marked Won.' : c.name + ' is now a client.')
      set({ tab: 'clientList', cliId: c.id, leadId: null }, true)
      window.scrollTo(0, 0)
    } catch (e) { toast('Could not make the client: ' + ((e as Error)?.message || 'try again.')) }
  }

  if (!list) return <p className="note">Loading leads…</p>

  if (draft) return (
    <Editor key="new" isNew start={draft} onBack={() => setDraft(null)}
      onSave={async (f) => { const l = await addLead(f); setList((x) => [l, ...(x || [])]); open(l.id); toast(l.name + ' added to leads.') }} />
  )

  if (ui.leadId !== null) {
    const l = list.find((x) => x.id === ui.leadId)
    if (!l) return (
      <div className="acts"><p className="note">This lead was not found. It may have been deleted.</p>
        <button className="btn ghost" onClick={() => open(null)}>← All leads</button></div>
    )
    return (
      <Editor key={l.id} start={l} onBack={() => open(null)}
        onSave={async (f) => { const n = await saveLead(l.id, f); setList((x) => (x || []).map((y) => (y.id === n.id ? n : y))); toast('Saved.') }}
        onMakeClient={(f) => makeClient(l, f)}
        onDelete={() => remove(l)} />
    )
  }

  const today = iso(0)
  const openLeads = list.filter(isOpen)
  const due = openLeads.filter((l) => l.follow_up && l.follow_up <= today).length
  const pipeline = openLeads.reduce((s, l) => s + (l.budget || 0), 0)
  const qq = q.trim().toLowerCase()
  const shown = list
    .filter((l) => (!stage || (stage === 'Open' ? isOpen(l) : l.stage === stage)) &&
      (!qq || [l.name, l.contact_person, l.phone, l.email, l.instagram, l.website, l.location, l.notes].join(' ').toLowerCase().includes(qq)))
    .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || (a.follow_up || '9999') .localeCompare(b.follow_up || '9999') || (a.created_at < b.created_at ? 1 : -1))

  return (
    <div className="cl-list">
      <div className="pp-list-head">
        <div>
          <h2>Leads</h2>
          <p>Possible clients, from first message to won. Set a follow-up date so no lead goes cold.</p>
        </div>
        <button className="btn" onClick={() => setDraft(blankLead())}>+ New lead</button>
      </div>
      {err && <p className="note" role="alert" style={{ color: 'var(--bad)' }}>{err}</p>}
      {leadsMode() === 'local' && <p className="note">Saved in this browser only until supabase/42_leads.sql is run.</p>}
      {leadsStuck() > 0 && <p className="note" role="alert">{leadsStuck()} lead{leadsStuck() === 1 ? ' is' : 's are'} still only in this browser and could not be copied to the database. Reload to try again. Nothing was deleted.</p>}

      <div className="tiles cl-tiles">
        <div className="tile t-lime"><div className="k">Open leads</div><div className="v num">{openLeads.length}</div><div className="s">{list.filter((l) => l.stage === 'Won').length} won · {list.filter((l) => l.stage === 'Lost').length} lost</div></div>
        <div className={'tile t-white' + (due ? ' bad' : '')}><div className="k">Follow-ups due</div><div className="v num">{due}</div><div className="s">Today or late</div></div>
        <div className="tile t-blue"><div className="k">Pipeline</div><div className="v num">{inr(pipeline)}</div><div className="s">Open leads' monthly budgets</div></div>
      </div>

      <div className="ld-stages" role="group" aria-label="Stage">
        {['', 'Open', ...STAGES].map((s) => {
          const n = !s ? list.length : s === 'Open' ? openLeads.length : list.filter((l) => l.stage === s).length
          return <button key={s || 'all'} aria-pressed={stage === s} onClick={() => setStage(s)}>{s || 'All'} <b>{n}</b></button>
        })}
      </div>
      <div className="filters">
        <input type="search" placeholder="Search name, contact, phone, notes…" aria-label="Search leads" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      <div className="cl-cards">
        {shown.length ? shown.map((l) => {
          const fu = followText(l.follow_up)
          return (
            <div key={l.id} className={'card cl-card' + (isOpen(l) ? '' : ' ld-closed')} role="button" tabIndex={0} aria-label={'Open ' + l.name}
              onClick={() => open(l.id)} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(l.id) }}>
              <div className="top">
                <span className="cl-av" aria-hidden="true">{l.name.charAt(0).toUpperCase()}</span>
                <span className="cl-top-r">
                  <span className={'tag ' + (STAGE_TAG[l.stage] || 'st0')}>{l.stage}</span>
                  <button className="cl-del" aria-label={'Delete ' + l.name} title="Delete lead" onClick={(e) => { e.stopPropagation(); remove(l) }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" /></svg>
                  </button>
                </span>
              </div>
              <h3>{l.name}</h3>
              <div className="sub">{[l.contact_person, l.phone].filter(Boolean).join(' · ') || 'No contact details yet'}</div>
              {!!l.services.length && <div className="cl-svc">{l.services.map((s) => <span key={s} className="tag st0">{s}</span>)}</div>}
              <div className="cl-counts">
                <span>{l.source}</span>
                {l.budget ? <span><b className="num">{inr(l.budget)}</b>/mo</span> : null}
                {isOpen(l) && <span className={fu.late ? 'late' : ''}>{fu.text}</span>}
              </div>
            </div>
          )
        }) : <p className="empty" style={{ color: 'var(--mute-inv)' }}>{list.length ? 'No leads match these filters.' : 'No leads yet. Tap + New lead to add one.'}</p>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- one lead

function Editor({ isNew = false, start, onBack, onSave, onMakeClient, onDelete }: {
  isNew?: boolean; start: LeadFields; onBack: () => void; onSave: (f: LeadFields) => Promise<void>
  onMakeClient?: (f: LeadFields) => Promise<void>; onDelete?: () => Promise<void>
}) {
  const [f, setF] = useState<LeadFields>(() => ({ ...blankLead(), ...start }))
  const [busy, setBusy] = useState(false)
  const up = <K extends keyof LeadFields>(k: K, v: LeadFields[K]) => setF((x) => ({ ...x, [k]: v }))
  const clean = (x: LeadFields) => JSON.stringify({ ...blankLead(), ...x, ...{ id: 0, created_at: '', updated_at: '' } })
  const dirty = clean(f) !== clean(start)

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    try { await fn() } finally { setBusy(false) }
  }
  async function save() {
    if (!f.name.trim()) { toast('Give the lead a name first.'); return }
    await run(async () => { try { await onSave(f) } catch (e) { toast('Could not save: ' + ((e as Error)?.message || 'try again.')) } })
  }
  function back() {
    if (dirty && !confirm('Leave without saving your changes?')) return
    onBack()
  }

  const tel = f.phone.replace(/[^0-9+]/g, '')
  const wa = tel.replace(/^\+/, '').replace(/^(\d{10})$/, '91$1')
  const ig = f.instagram.trim().replace(/^@/, '')
  const igUrl = !ig ? '' : /^https?:\/\//.test(ig) ? ig : 'https://instagram.com/' + ig
  const site = f.website.trim()
  const web = !site ? '' : /^https?:\/\//i.test(site) ? site : 'https://' + site
  const fu = followText(f.follow_up)

  return (
    <>
      <div className="acts" style={{ marginBottom: 10 }}>
        <button className="btn ghost" onClick={back}>← All leads</button>
      </div>
      <div className="editor ld-editor">
        <label>Business or person<input className="ttl" value={f.name} placeholder="e.g. Brew & Co Café" onChange={(e) => up('name', e.target.value)} /></label>
        <div className="fields">
          <label>Stage<select value={f.stage} onChange={(e) => up('stage', e.target.value)}>{STAGES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Source<select value={f.source} onChange={(e) => up('source', e.target.value)}>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Next follow-up<input type="date" value={f.follow_up || ''} onChange={(e) => up('follow_up', e.target.value || null)} />
            {isOpen(f) && f.follow_up && <span className={'sub' + (fu.late ? ' late' : '')}>{fu.text}</span>}</label>
          <label>Contact person<input value={f.contact_person} placeholder="Name" onChange={(e) => up('contact_person', e.target.value)} /></label>
          <label>Phone<input type="tel" value={f.phone} placeholder="+91 98765 43210" onChange={(e) => up('phone', e.target.value)} /></label>
          <label>Email<input type="email" value={f.email} placeholder="name@company.com" onChange={(e) => up('email', e.target.value)} /></label>
          <label>Instagram<input value={f.instagram} placeholder="@handle" onChange={(e) => up('instagram', e.target.value)} /></label>
          <label>Website<input type="text" inputMode="url" autoCapitalize="none" value={f.website} maxLength={300} disabled={!leadsHaveWebsite()} placeholder="Add website if you have one" onChange={(e) => up('website', e.target.value)} />
            {!leadsHaveWebsite() && <span className="sub">Run supabase/42_leads.sql to use this.</span>}</label>
          <label>Location<input value={f.location} placeholder="e.g. Anna Nagar, Chennai" onChange={(e) => up('location', e.target.value)} /></label>
          <label>Budget per month (₹)<input type="number" min={0} step={500} inputMode="numeric" value={f.budget ?? ''} placeholder="0"
            onChange={(e) => up('budget', e.target.value === '' ? null : Math.max(0, Number(e.target.value)))} /></label>
        </div>
        <div className="cl-svc-pick" role="group" aria-label="Services they want">
          <span>Services they want</span>
          <div>{SERV.map((s) => {
            const on = f.services.includes(s)
            return <button key={s} type="button" aria-pressed={on} className={'cl-chip' + (on ? ' on' : '')}
              onClick={() => up('services', on ? f.services.filter((x) => x !== s) : [...f.services, s])}>{s}</button>
          })}</div>
        </div>
        <label>Notes<textarea className="cl-notes" value={f.notes} placeholder="What they asked for, what was said on the call, objections, next step." onChange={(e) => up('notes', e.target.value)} /></label>
        {(tel || f.email || igUrl || web) && (
          <div className="acts cl-links">
            {tel && <a className="btn ghost" href={'tel:' + tel}>Call</a>}
            {wa && <a className="btn ghost" href={'https://wa.me/' + wa} target="_blank" rel="noopener">WhatsApp</a>}
            {f.email && <a className="btn ghost" href={'mailto:' + f.email.trim()}>Email</a>}
            {igUrl && <a className="btn ghost" href={igUrl} target="_blank" rel="noopener noreferrer">Instagram</a>}
            {web && <a className="btn ghost" href={web} target="_blank" rel="noopener noreferrer">Website</a>}
          </div>
        )}
        {onMakeClient && f.stage !== 'Lost' && (
          <div className="callout"><div><b>{f.stage === 'Won' ? 'Won this one?' : 'Closing the deal?'}</b>
            <div className="sub">Make it a client: their details move to Clients and this lead is marked Won.</div></div>
            <button className="btn" disabled={busy || !f.name.trim()} onClick={() => run(() => onMakeClient(f))}>Make client →</button></div>
        )}
      </div>

      <div className="confirm-bar on-dark">
        {isNew ? <button className="btn ghost" disabled={busy} onClick={onBack}>Cancel</button> : <span className="sub cb-hint">{dirty ? 'You have unsaved changes.' : 'All changes saved.'}</span>}
        <button className="btn cb-go" disabled={busy || (!isNew && !dirty)} onClick={save}>{isNew ? 'Add lead' : 'Save changes'}</button>
      </div>
      {onDelete && (
        <div className="acts" style={{ marginTop: 12 }}>
          <button className="btn ghost danger" disabled={busy} onClick={() => run(onDelete)}>Delete lead</button>
        </div>
      )}
    </>
  )
}
