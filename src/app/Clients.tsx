// Clients (Founder and Developer): one card per client with their details, and everything
// the tracker holds for them: tasks, content, proposals and the client calendar.
// Work is matched to a client by name, so clients typed into tasks or content show up here
// even before their details are saved.
import { useEffect, useMemo, useState } from 'react'
import { listCalendars, type ClientCalendar } from '../calendar'
import '../styles/clients.css'
import type { ContentEntry, Task } from '../types'
import { CPill, DueText, Pill } from './bits'
import { addClient, blankClient, CLIENT_STATUS, clientKey, clientsMode, deleteClient, hiddenColumnMissing, hiddenHere, hideClient, listClients, saveClient, type Client, type ClientFields } from './clientData'
import { isCleared, whoText, isDone, SERV, toast } from './lib'
import { listProposals, periodDate, type Proposal } from './proposalData'
import { ClientDrive } from './Drive'
import { LogoButton } from './ClientLogo'
import { saveClientLogo, useLogos } from './items'
import LogoCropper from './LogoCropper'
import { useStore } from './store'

const inr = (n: number) => '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: 0 })
const STATUS_TAG: Record<string, string> = { Lead: 'st2', Onboarding: 'st1', Active: 'st3', Paused: 'st0', Ended: 'st0' }

/** Everything the tracker holds for one client. */
interface Work { tasks: Task[]; content: ContentEntry[]; proposals: Proposal[]; calendars: ClientCalendar[] }
const noWork = (): Work => ({ tasks: [], content: [], proposals: [], calendars: [] })

/** A row in the list: a saved client, or a name found in the work that has no details yet. */
interface Row { key: string; name: string; client: Client | null; work: Work }

export default function Clients() {
  const { ui, set, tasks, content, calOwner } = useStore()
  const [list, setList] = useState<Client[] | null>(null)
  const [err, setErr] = useState('')
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [calendars, setCalendars] = useState<ClientCalendar[]>([])
  /** A new client being filled in, not saved yet. */
  const [draft, setDraft] = useState<ClientFields | null>(null)
  const [q, setQ] = useState('')
  /** The client whose logo is being chosen from its card. */
  const [logoFor, setLogoFor] = useState('')
  const { logoOf } = useLogos()
  const [fStatus, setFStatus] = useState('')
  /** Names deleted in this browser only (until 14_clients_hidden.sql is run). */
  const [hid, setHid] = useState(hiddenHere)

  useEffect(() => {
    listClients().then(setList).catch((e) => { setErr(e?.message || 'Could not load clients.'); setList([]) })
    listProposals().then(setProposals).catch(() => {})
    if (calOwner) listCalendars().then(setCalendars).catch(() => {})
  }, [calOwner])

  // Saved clients first, then every other name found in tasks, content, proposals and calendars.
  const rows = useMemo(() => {
    const m = new Map<string, Row>()
    const row = (name: string) => {
      const k = clientKey(name)
      if (!k) return null
      if (!m.has(k)) m.set(k, { key: k, name: name.trim(), client: null, work: noWork() })
      return m.get(k)!
    }
    const gone = new Set(hid)
    for (const c of list || []) {
      if (c.hidden) { gone.add(clientKey(c.name)); continue }
      const r = row(c.name); if (r) { r.client = c; r.name = c.name }
    }
    for (const t of tasks) row(t.client)?.work.tasks.push(t)
    for (const c of content) row(c.client)?.work.content.push(c)
    for (const p of proposals) row(p.client)?.work.proposals.push(p)
    for (const c of calendars) row(c.client_name)?.work.calendars.push(c)
    return [...m.values()].filter((r) => !gone.has(r.key)).sort((a, b) => (a.client ? 0 : 1) - (b.client ? 0 : 1) || a.name.localeCompare(b.name))
  }, [list, hid, tasks, content, proposals, calendars])

  const open = (id: number | null) => { setDraft(null); set({ cliId: id, delArm: false }, true); window.scrollTo(0, 0) }

  /** Delete a client from Clients. Tasks, content and proposals that use the name are not touched:
   *  if there are any, the name is hidden so it does not come back as "Not saved". */
  async function remove(r: Row) {
    const c = r.client
    const n = r.work.tasks.length + r.work.content.length + r.work.proposals.length
    const items = n + ' task, content or proposal item' + (n === 1 ? '' : 's')
    if (!confirm('Delete ' + r.name + '?\n\n' + (c ? 'Its saved details (contact, fee, services, notes) will be deleted. ' : '') +
      (n ? 'Its ' + items + ' stay in Tasks, Content and Proposals; only the client is removed from this list.' : ''))) return
    try {
      if (c && !n) {
        await deleteClient(c.id)
        setList((l) => (l || []).filter((x) => x.id !== c.id))
      } else {
        const kept = await hideClient(r.name, c)
        setList((l) => {
          const rest = (l || []).filter((x) => x.id !== c?.id && x.id !== kept?.id)
          return kept ? [...rest, kept] : rest
        })
        setHid(hiddenHere())
      }
      setDraft(null)
      if (c && ui.cliId === c.id) open(null)
      toast(r.name + ' deleted.')
    } catch { toast('Could not delete it. Check your connection and try again.') }
  }

  if (!list) return <p className="note">Loading clients…</p>

  if (draft) {
    const found = rows.find((r) => r.key === clientKey(draft.name) && !r.client) || null
    return (
      <Editor key="new" isNew start={draft} row={found} onBack={() => setDraft(null)}
        onSave={async (f) => {
          // A deleted client added again: bring its row back instead of making a second one.
          const old = (list || []).find((x) => x.hidden && clientKey(x.name) === clientKey(f.name))
          const c = old ? await saveClient(old.id, f) : await addClient(f)
          setList((l) => [...(l || []).filter((x) => x.id !== c.id), c]); setHid(hiddenHere()); open(c.id); toast(c.name + ' added.')
        }}
        onDelete={found && draft.name ? () => remove(found) : undefined} />
    )
  }

  if (ui.cliId !== null) {
    const r = rows.find((x) => x.client?.id === ui.cliId)
    if (!r || !r.client) return (
      <div className="acts"><p className="note">This client was not found. It may have been deleted.</p>
        <button className="btn ghost" onClick={() => open(null)}>← All clients</button></div>
    )
    const c = r.client
    return (
      <Editor key={c.id} start={c} row={r} onBack={() => open(null)}
        onSave={async (f) => { const n = await saveClient(c.id, f); setList((l) => (l || []).map((x) => (x.id === n.id ? n : x))); toast('Saved.') }}
        onDelete={() => remove(r)} />
    )
  }

  const qq = q.trim().toLowerCase()
  const shown = rows.filter((r) =>
    (!fStatus || (fStatus === 'Not saved' ? !r.client : r.client?.status === fStatus)) &&
    (!qq || [r.name, r.client?.contact_person, r.client?.phone, r.client?.email, r.client?.location, r.client?.instagram].join(' ').toLowerCase().includes(qq)))
  const active = rows.filter((r) => r.client?.status === 'Active')
  const retainer = active.reduce((s, r) => s + (r.client?.monthly_fee || 0), 0)
  const openTasks = rows.reduce((s, r) => s + r.work.tasks.filter((t) => !isDone(t)).length, 0)

  return (
    <div className="cl-list">
      {logoFor && <LogoCropper name={logoFor} onClose={() => setLogoFor('')} onSave={async (d) => { await saveClientLogo(logoFor, d); setLogoFor(''); toast('Logo saved for the whole team.') }} />}
      <div className="pp-list-head">
        <div>
          <h2>Clients</h2>
          <p>Every client in one place: contact details, services and fee, with their tasks, content, proposals and calendar.</p>
        </div>
        <button className="btn" onClick={() => setDraft(blankClient())}>+ New client</button>
      </div>
      {err && <p className="note" role="alert" style={{ color: 'var(--bad)' }}>{err}</p>}
      {clientsMode() === 'local' && <p className="note">Saved in this browser only until supabase/13_clients.sql is run.</p>}
      {hiddenColumnMissing() && hid.size > 0 && <p className="note">Deleted names are hidden in this browser only until supabase/14_clients_hidden.sql is run.</p>}

      <div className="tiles cl-tiles">
        <div className="tile t-lime"><div className="k">Active clients</div><div className="v num">{active.length}</div><div className="s">{rows.length} in all</div></div>
        <div className="tile t-blue"><div className="k">Monthly retainers</div><div className="v num">{inr(retainer)}</div><div className="s">Active clients' fees</div></div>
        <div className="tile t-white"><div className="k">Open tasks</div><div className="v num">{openTasks}</div><div className="s">Across all clients</div></div>
      </div>

      <div className="filters">
        <input type="search" placeholder="Search name, contact, phone…" aria-label="Search clients" value={q} onChange={(e) => setQ(e.target.value)} />
        <select aria-label="Status" value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
          <option value="">Any status</option>{CLIENT_STATUS.map((s) => <option key={s}>{s}</option>)}<option>Not saved</option>
        </select>
      </div>

      <div className="cl-cards">
        {shown.length ? shown.map((r) => {
          const c = r.client
          const nOpen = r.work.tasks.filter((t) => !isDone(t)).length
          const late = r.work.tasks.filter((t) => !isDone(t) && t.due < 0).length
          return (
            <div key={r.key} className="card cl-card" role="button" tabIndex={0} aria-label={'Open ' + r.name}
              onClick={() => (c ? open(c.id) : setDraft(blankClient(r.name)))}
              onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) (c ? open(c.id) : setDraft(blankClient(r.name))) }}>
              <div className="top">
                <LogoButton name={r.name} size={56} has={!!logoOf(r.name)} onClick={() => setLogoFor(r.name)} />
                <span className="cl-top-r">
                  {c ? <span className={'tag ' + (STATUS_TAG[c.status] || 'st0')}>{c.status}</span> : <span className="tag cl-new">Not saved</span>}
                  <button className="cl-del" aria-label={'Delete ' + r.name} title="Delete client" onClick={(e) => { e.stopPropagation(); remove(r) }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" /></svg>
                  </button>
                </span>
              </div>
              <h3>{r.name}</h3>
              {c ? <div className="sub">{[c.contact_person, c.phone, c.location].filter(Boolean).join(' · ') || 'No contact details yet'}</div>
                : <div className="sub">Found in the tracker. Tap to add details.</div>}
              {!!c?.services.length && <div className="cl-svc">{c.services.map((s) => <span key={s} className="tag st0">{s}</span>)}</div>}
              <div className="cl-counts">
                <span><b className="num">{nOpen}</b> open task{nOpen === 1 ? '' : 's'}{late > 0 && <em className="late"> · {late} late</em>}</span>
                <span><b className="num">{r.work.content.length}</b> content</span>
                <span><b className="num">{r.work.proposals.length}</b> proposal{r.work.proposals.length === 1 ? '' : 's'}</span>
                {c?.monthly_fee ? <span><b className="num">{inr(c.monthly_fee)}</b>/mo</span> : null}
              </div>
            </div>
          )
        }) : <p className="empty" style={{ color: 'var(--mute-inv)' }}>{rows.length ? 'No clients match these filters.' : 'No clients yet. Tap + New client to add one.'}</p>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- one client

function Editor({ isNew = false, start, row, onBack, onSave, onDelete }: {
  isNew?: boolean; start: ClientFields; row: Row | null; onBack: () => void; onSave: (f: ClientFields) => Promise<void>; onDelete?: () => Promise<void>
}) {
  const { go, set } = useStore()
  const [f, setF] = useState<ClientFields>(() => ({ ...blankClient(), ...start }))
  const [busy, setBusy] = useState(false)
  const [cropping, setCropping] = useState(false)
  /** A new client's logo, saved together with the client. */
  const [newLogo, setNewLogo] = useState('')
  const { logoOf, savedLogo } = useLogos()
  const logoName = isNew ? f.name : start.name
  const up = <K extends keyof ClientFields>(k: K, v: ClientFields[K]) => setF((x) => ({ ...x, [k]: v }))
  const dirty = JSON.stringify(f) !== JSON.stringify({ ...blankClient(), ...start }) || !!newLogo
  const work = row?.work || noWork()
  const renamed = !isNew && clientKey(f.name) !== clientKey(start.name)

  async function save() {
    if (!f.name.trim()) { toast('Give the client a name first.'); return }
    setBusy(true)
    try {
      await onSave(f)
      // Logos go by name: a renamed client keeps its logo, and older tasks under the old name keep theirs.
      const logo = newLogo || (renamed && !savedLogo(f.name) ? savedLogo(start.name) : '')
      if (logo) await saveClientLogo(f.name, logo).catch(() => toast('The client is saved, but the logo is not. Add it again from its card.'))
    } catch (e) { toast('Could not save: ' + ((e as Error)?.message || 'try again.')) } finally { setBusy(false) }
  }
  async function del() {
    setBusy(true)
    try { await onDelete!() } finally { setBusy(false) }
  }
  function back() {
    if (dirty && !confirm('Leave without saving your changes?')) return
    onBack()
  }

  const tel = f.phone.replace(/[^0-9+]/g, '')
  const wa = tel.replace(/^\+/, '').replace(/^(\d{10})$/, '91$1')
  const ig = f.instagram.trim().replace(/^@/, '')
  const igUrl = !ig ? '' : /^https?:\/\//.test(ig) ? ig : 'https://instagram.com/' + ig
  const web = !f.website.trim() ? '' : /^https?:\/\//.test(f.website.trim()) ? f.website.trim() : 'https://' + f.website.trim()
  const tasks = work.tasks.filter((t) => !isCleared(t)).sort((a, b) => Number(isDone(a)) - Number(isDone(b)) || a.due - b.due)

  return (
    <>
      <div className="acts" style={{ marginBottom: 10 }}>
        <button className="btn ghost" onClick={back}>← All clients</button>
      </div>
      <div className="cl-detail">
        <div className="editor">
          <div className="lg-head">
            <LogoButton name={logoName} size={104} src={newLogo} has={!!(newLogo || logoOf(logoName))} onClick={() => setCropping(true)} />
            <button type="button" className="lg-link" onClick={() => setCropping(true)}>{newLogo || logoOf(logoName) ? 'Change logo' : 'Add logo'}</button>
          </div>
          <label>Client name<input className="ttl" value={f.name} placeholder="e.g. Brew & Co Café" onChange={(e) => up('name', e.target.value)} /></label>
          {renamed && !!(work.tasks.length || work.content.length) && <p className="sub" style={{ margin: '-6px 0 0' }}>Tasks and content are matched by name: after renaming, they stay under the old name until they are edited to the new one.</p>}
          <div className="fields">
            <label>Status<select value={f.status} onChange={(e) => up('status', e.target.value)}>{CLIENT_STATUS.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label>Contact person<input value={f.contact_person} placeholder="Name" onChange={(e) => up('contact_person', e.target.value)} /></label>
            <label>Phone<input type="tel" value={f.phone} placeholder="+91 98765 43210" onChange={(e) => up('phone', e.target.value)} /></label>
            <label>Email<input type="email" value={f.email} placeholder="name@company.com" onChange={(e) => up('email', e.target.value)} /></label>
            <label>Instagram<input value={f.instagram} placeholder="@handle" onChange={(e) => up('instagram', e.target.value)} /></label>
            <label>Website<input value={f.website} placeholder="company.com" onChange={(e) => up('website', e.target.value)} /></label>
            <label>Location<input value={f.location} placeholder="e.g. Anna Nagar, Chennai" onChange={(e) => up('location', e.target.value)} /></label>
            <label>Client since<input type="date" value={f.start_date || ''} onChange={(e) => up('start_date', e.target.value || null)} /></label>
            <label>Monthly fee (₹)<input type="number" min={0} step={500} inputMode="numeric" value={f.monthly_fee ?? ''} placeholder="0"
              onChange={(e) => up('monthly_fee', e.target.value === '' ? null : Math.max(0, Number(e.target.value)))} /></label>
          </div>
          <div className="cl-svc-pick" role="group" aria-label="Services">
            <span>Services</span>
            <div>{SERV.map((s) => {
              const on = f.services.includes(s)
              return <button key={s} type="button" aria-pressed={on} className={'cl-chip' + (on ? ' on' : '')}
                onClick={() => up('services', on ? f.services.filter((x) => x !== s) : [...f.services, s])}>{s}</button>
            })}</div>
          </div>
          <label>Notes<textarea className="cl-notes" value={f.notes} placeholder="Brand tone, login details location, preferences, anything the team should know." onChange={(e) => up('notes', e.target.value)} /></label>
          {(tel || f.email || igUrl || web) && (
            <div className="acts cl-links">
              {tel && <a className="btn ghost" href={'tel:' + tel}>Call</a>}
              {wa && <a className="btn ghost" href={'https://wa.me/' + wa} target="_blank" rel="noopener">WhatsApp</a>}
              {f.email && <a className="btn ghost" href={'mailto:' + f.email.trim()}>Email</a>}
              {igUrl && <a className="btn ghost" href={igUrl} target="_blank" rel="noopener noreferrer">Instagram</a>}
              {web && <a className="btn ghost" href={web} target="_blank" rel="noopener noreferrer">Website</a>}
            </div>
          )}
        </div>

        <div className="cl-work">
          {!isNew && start.name && <ClientDrive clientKey={clientKey(start.name)} clientName={start.name} canEdit />}
          <section className="panel">
            <h2>Tasks <span className="sub">{tasks.filter((t) => !isDone(t)).length} open</span></h2>
            {tasks.length ? <div className="cl-rows">{tasks.slice(0, 30).map((t) => (
              <button key={t.id} className="cl-row" onClick={() => go('tasks', { open: t.id }, false)}>
                <span className="cl-row-t"><b>{t.title || 'Untitled task'}</b><span className="sub">{t.service} · {whoText(t) || 'Unassigned'} · <DueText t={t} /></span></span>
                <Pill s={t.status} />
              </button>
            ))}</div> : <p className="empty">No open tasks for this client.</p>}
          </section>

          <section className="panel">
            <h2>Content <span className="sub">{work.content.length}</span></h2>
            {work.content.length ? <div className="cl-rows">{work.content.slice(0, 30).map((c) => (
              <button key={c.id} className="cl-row" onClick={() => go('content', { edit: c.id, cDiv: c.kind }, false)}>
                <span className="cl-row-t"><b>{c.title || 'Untitled entry'}</b><span className="sub">{c.kind === 'ideation' ? 'Ideation' : 'Copy'} · {c.format} · {c.platform}</span></span>
                <CPill s={c.status} />
              </button>
            ))}</div> : <p className="empty">No ideas or copy for this client yet.</p>}
          </section>

          <section className="panel">
            <h2>Proposals <span className="sub">{work.proposals.length}</span></h2>
            {work.proposals.length ? <div className="cl-rows">{work.proposals.map((p) => (
              <button key={p.id} className="cl-row" onClick={() => { set({ tab: 'proposals', propId: p.id, cliId: null }, true); window.scrollTo(0, 0) }}>
                <span className="cl-row-t"><b>{p.client}</b><span className="sub">{p.data.periodFrom ? periodDate(p.data.periodFrom) + ' – ' + periodDate(p.data.periodTo) : 'No period set'}</span></span>
                <span className="sub">Open →</span>
              </button>
            ))}</div> : <p className="empty">No proposals for this client yet.</p>}
          </section>

          {!!work.calendars.length && (
            <section className="panel">
              <h2>Client calendar</h2>
              <div className="cl-rows">{work.calendars.map((c) => (
                <button key={c.id} className="cl-row" onClick={() => { set({ tab: 'clients', cliId: null }, true); window.scrollTo(0, 0) }}>
                  <span className="cl-row-t"><b>{c.client_name}</b><span className="sub">{c.months === 1 ? '1 month' : c.months + ' months'}{c.share_enabled ? ' · shared with client' : ''}</span></span>
                  <span className="sub">Open →</span>
                </button>
              ))}</div>
            </section>
          )}
        </div>
      </div>

      {cropping && <LogoCropper name={logoName} onClose={() => setCropping(false)} onSave={async (d) => {
        if (isNew) setNewLogo(d)
        else { await saveClientLogo(start.name, d); toast('Logo saved for the whole team.') }
        setCropping(false)
      }} />}
      <div className="confirm-bar on-dark">
        {isNew ? <button className="btn ghost" disabled={busy} onClick={onBack}>Cancel</button> : <span className="sub cb-hint">{dirty ? 'You have unsaved changes.' : 'All changes saved.'}</span>}
        <button className="btn cb-go" disabled={busy || (!isNew && !dirty)} onClick={save}>{isNew ? 'Add client' : 'Save changes'}</button>
      </div>
      {onDelete && (
        <div className="acts" style={{ marginTop: 12 }}>
          <button className="btn ghost danger" disabled={busy} onClick={del}>Delete client</button>
          <span className="sub" style={{ color: 'var(--mute-inv)' }}>Removes the client from this list. Tasks, content and proposals stay.</span>
        </div>
      )}
    </>
  )
}
