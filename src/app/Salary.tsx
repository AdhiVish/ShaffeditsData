// Salary (hi@shaffedits.com only): each month's income and expenses, and what everyone on the team is paid.
import { useEffect, useMemo, useState } from 'react'
import '../styles/insights.css'
import '../styles/clients.css'
import '../styles/salary.css'
import type { Profile } from '../types'
import { Empty } from './bits'
import { HBars, inr, inrShort, Seg } from './charts'
import { listClients, type Client } from './clientData'
import { iso, now, toast } from './lib'
import {
  addEntries, addMonths, blankEntry, blankPerson, byCategory, EXPENSE_CATS, history, INCOME_CATS, jump, listEntries, listPeople, missing, monthLabel, monthOf,
  NotSetUp, OTHER_CATS, PERSON_KINDS, removeRow, saveEntry, savePerson, split, sum, totals, type Entry, type EntryFields, type Person, type PersonFields,
} from './salaryData'
import { useStore } from './store'

type View = 'month' | 'team'
type Open = { t: 'entry'; id: number | null; start: EntryFields } | { t: 'person'; id: number | null; start: PersonFields } | null
const why = (e: unknown) => (e as Error)?.message || 'try again.'
const guess = (role: string) => (/intern/i.test(role) ? 'Full-time intern' : 'Full-time')

export default function Salary() {
  const { members } = useStore()
  const [people, setPeople] = useState<Person[] | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [err, setErr] = useState('')
  const [setup, setSetup] = useState(false)
  const [month, setMonth] = useState(() => jump.month || monthOf(now))
  const [view, setView] = useState<View>('month')
  const [open, setOpen] = useState<Open>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    jump.month = ''
    Promise.all([listPeople(), listEntries(), listClients()])
      .then(([p, e, c]) => { setPeople(p); setEntries(e); setClients(c) })
      .catch((e) => { if (e instanceof NotSetUp) setSetup(true); else setErr('Could not load Salary: ' + why(e)) })
  }, [])

  const add = useMemo(() => missing(month, entries, people || [], clients), [month, entries, people, clients])

  if (setup) return <div className="panel"><h2>One step left</h2><p>Run <b>supabase/41_salary.sql</b> in the Supabase SQL Editor, then reload this page. Nothing can be saved here before that.</p></div>
  if (err) return <p className="note" role="alert" style={{ color: 'var(--bad)' }}>{err}</p>
  if (!people) return <p className="note">Loading salary…</p>

  const show = (o: Open) => { setOpen(o); window.scrollTo(0, 0) }
  async function act(fn: () => Promise<void>) {
    setBusy(true)
    try { await fn() } catch (e) { toast('Could not save: ' + why(e)) } finally { setBusy(false) }
  }

  if (open?.t === 'entry') return (
    <EntryEditor key={'e' + open.id} isNew={open.id === null} start={open.start} people={people} clients={clients} onBack={() => show(null)}
      onSave={async (f) => { const e = await saveEntry(open.id, f); setEntries((x) => [...x.filter((y) => y.id !== e.id), e]); show(null); toast('Saved.') }}
      onDelete={open.id === null ? undefined : async () => { await removeRow('money_entries', open.id!); setEntries((x) => x.filter((y) => y.id !== open.id)); show(null); toast('Deleted.') }} />
  )
  if (open?.t === 'person') return (
    <PersonEditor key={'p' + open.id} isNew={open.id === null} start={open.start} onBack={() => show(null)}
      onSave={async (f) => { const p = await savePerson(open.id, f); setPeople((x) => [...(x || []).filter((y) => y.id !== p.id), p]); show(null); toast(p.name + ' saved.') }}
      onDelete={open.id === null ? undefined : async () => {
        await removeRow('salary_people', open.id!)
        setPeople((x) => (x || []).filter((y) => y.id !== open.id)); setEntries((x) => x.map((y) => (y.person_id === open.id ? { ...y, person_id: null } : y)))
        show(null); toast('Removed. Past months are unchanged.')
      }} />
  )

  const t = totals(entries, month)
  const s = split(entries, month)
  const any = s.income.length + s.pay.length + s.other.length > 0
  const past = history(entries, month)

  const fillIn = () => act(async () => {
    try { await addEntries(add) } finally { setEntries(await listEntries()) }
    toast(add.length + ' added to ' + monthLabel(month) + '.')
  })
  const flip = (e: Entry) => act(async () => {
    const n = await saveEntry(e.id, { ...e, paid_on: e.paid_on ? null : iso(0) })
    setEntries((x) => x.map((y) => (y.id === n.id ? n : y)))
  })
  async function download(kind: 'pdf' | 'csv' | 'ods') {
    setBusy(true)
    try {
      const x = await import('./salaryExport')
      if (kind === 'pdf') await x.toPdf(entries, month); else if (kind === 'csv') x.toCsv(entries, month); else x.toOds(entries, month)
    } catch (e) { toast('Could not make the file: ' + why(e)) } finally { setBusy(false) }
  }

  const line = (e: Entry) => (
    <div key={e.id} className="sal-row">
      <button type="button" className="sal-main" onClick={() => show({ t: 'entry', id: e.id, start: e })}>
        <span><b>{e.label}</b><small>{e.category}{e.repeats ? ' · every month' : ''}</small></span>
        <span className="num">{inr(e.amount)}</span>
      </button>
      <button type="button" className="sal-paid" aria-pressed={!!e.paid_on} disabled={busy} onClick={() => flip(e)}
        aria-label={e.label + ': ' + (e.kind === 'income' ? 'received' : 'paid')}>{e.kind === 'income' ? (e.paid_on ? '✓ Received' : 'To receive') : e.paid_on ? '✓ Paid' : 'To pay'}</button>
    </div>
  )
  const rows = (title: string, list: Entry[], kind: Entry['kind'], none: string, start?: Partial<EntryFields>) => (
    <section className="panel sal-list">
      <div className="sal-h"><h2>{title}</h2><b className="num">{inr(sum(list))}</b></div>
      {list.map(line)}
      {!list.length && <Empty>{none}</Empty>}
      <button type="button" className="btn ghost sal-add" onClick={() => show({ t: 'entry', id: null, start: { ...blankEntry(month, kind), ...start } })}>+ Add {kind === 'income' ? 'income' : 'pay'}</button>
    </section>
  )

  return (
    <>
      <section className="ovh">
        <div className="ovh-l">
          <h2>Salary <span>&amp; expenses</span></h2>
          <p className="ovh-d">Everything that comes in and goes out each month. Only you can see this page.</p>
          <Seg label="View" value={view} options={[['month', 'Month'], ['team', 'Team pay']] as Array<[View, string]>} onChange={setView} />
        </div>
        {view === 'month' && <div className="ovh-r">
          {(['pdf', 'csv', 'ods'] as const).map((k) => <button key={k} type="button" className="exp" disabled={busy || !any} onClick={() => download(k)} title={'Download ' + monthLabel(month) + ' as ' + k.toUpperCase()}>{k.toUpperCase()} ↓</button>)}
        </div>}
      </section>

      {view === 'team' ? <Team people={people} members={members} onOpen={(id, start) => show({ t: 'person', id, start })} /> : <>
        <div className="sal-month">
          <button type="button" className="icon-btn" aria-label="Month before" onClick={() => setMonth(addMonths(month, -1))}>‹</button>
          <h3 aria-live="polite">{monthLabel(month)}</h3>
          <button type="button" className="icon-btn" aria-label="Month after" disabled={month >= addMonths(monthOf(now), 1)} onClick={() => setMonth(addMonths(month, 1))}>›</button>
        </div>

        <div className="kpis biz-kpis">
          <Tile c="t-blue" k="Income" n={t.income} s={t.toReceive ? inr(t.toReceive) + ' to receive' : any ? 'All received' : 'Nothing yet'} />
          <Tile c="t-white" k="Expenses" n={t.expense} s={any ? inr(t.pay) + ' is team pay' : 'Nothing yet'} />
          <Tile c="t-lime" k={t.profit < 0 ? 'Loss' : 'Profit'} n={Math.abs(t.profit)} s="Income minus expenses" />
          <Tile c="t-white" k="Still to pay" n={t.toPay} s={t.toPay ? 'Tap an item when it is paid' : 'Nothing waiting'} />
        </div>

        {add.length > 0 && (
          <div className="callout sal-fill">
            <div><b>{add.length} {add.length === 1 ? 'item' : 'items'} can be filled in for {monthLabel(month)}</b>
              <div className="sub">Monthly pay from Team pay, retainers of active clients, and expenses that repeat. Uses today's pay and fees; you can change any of them after.</div></div>
            <button type="button" className="btn" disabled={busy} onClick={fillIn}>Fill in</button>
          </div>
        )}

        <div className="sal-grid">
          {rows('Income', s.income, 'income', 'No income in this month yet.')}
          {rows('Team pay', s.pay, 'expense', 'No pay in this month yet. Set monthly pay in Team pay, then tap Fill in.', { category: 'Freelancers' })}
          <section className="panel sal-list">
            <div className="sal-h"><h2>Shoots, office and other expenses</h2><b className="num">{inr(sum(s.other))}</b></div>
            {OTHER_CATS.map(([k, hint]) => {
              const list = s.other.filter((e) => e.category === k)
              return (
                <div key={k} className="sal-cat">
                  <div className="sal-cat-h"><span><b>{k}</b><small>{hint}</small></span><span className={'num' + (list.length ? '' : ' zero')}>{inr(sum(list))}</span>
                    <button type="button" aria-label={'Add to ' + k} onClick={() => show({ t: 'entry', id: null, start: { ...blankEntry(month, 'expense'), category: k, label: k } })}>+ Add</button></div>
                  {list.map(line)}
                </div>
              )
            })}
          </section>
          <section className="panel"><h2>Where the money went</h2>
            <HBars rows={byCategory(entries, month)} fmt={inr} empty={<Empty>No expenses in this month yet.</Empty>} /></section>
        </div>

        {past.length > 0 && (
          <section className="panel sal-past"><h2>Month by month</h2>
            <table><thead><tr><th>Month</th><th>Income</th><th>Expenses</th><th>Profit</th></tr></thead>
              <tbody>{past.map((h) => (
                <tr key={h.month}><td><button type="button" onClick={() => { setMonth(h.month); window.scrollTo(0, 0) }}>{monthLabel(h.month, true)}</button></td>
                  <td>{inrShort(h.income)}</td><td>{inrShort(h.expense)}</td><td className={h.profit < 0 ? 'late' : ''}>{(h.profit < 0 ? '−' : '') + inrShort(Math.abs(h.profit))}</td></tr>
              ))}</tbody></table>
          </section>
        )}
      </>}
    </>
  )
}

function Tile({ c, k, n, s }: { c: string; k: string; n: number; s: string }) {
  return <div className={'tile kpi ' + c}><div className="kpi-top"><span className="k">{k}</span></div><div className="kpi-mid"><div className="v num">{inrShort(n)}</div></div><div className="s">{s}</div></div>
}

/** Every approved team member, plus people added by hand (freelancers, models). */
function Team({ people, members, onOpen }: { people: Person[]; members: Profile[]; onOpen: (id: number | null, start: PersonFields) => void }) {
  const linked = new Map(people.filter((p) => p.profile_id).map((p) => [p.profile_id, p]))
  const list = [
    ...members.filter((m) => m.status === 'approved' && !linked.has(m.id)).map((m) => ({ key: m.id, id: null as number | null, role: m.role_title, set: false, f: { ...blankPerson(), profile_id: m.id, name: m.full_name || m.email, kind: guess(m.role_title) } })),
    ...people.map((p) => ({ key: 'p' + p.id, id: p.id as number | null, role: members.find((m) => m.id === p.profile_id)?.role_title || '', set: true, f: p as PersonFields })),
  ].sort((a, b) => Number(b.f.active) - Number(a.f.active) || a.f.name.localeCompare(b.f.name))
  const monthly = people.filter((p) => p.active).reduce((n, p) => n + (p.monthly_pay || 0), 0)
  return (
    <section className="panel sal-list">
      <div className="sal-h"><h2>Team pay</h2><b className="num">{inr(monthly)} a month</b></div>
      <p className="sub">Your team appears here by itself. Add freelancers and anyone else without an account.</p>
      {list.map((r) => (
        <div key={r.key} className={'sal-row' + (r.f.active ? '' : ' off')}>
          <button type="button" className="sal-main" onClick={() => onOpen(r.id, r.f)}>
            <span><b>{r.f.name}</b><small>{[r.set ? r.f.kind : '', r.role, r.f.active ? '' : 'Not paid now'].filter(Boolean).join(' · ')}</small></span>
            {r.f.monthly_pay ? <span className="num">{inr(r.f.monthly_pay)}</span> : <span className="sal-none">{r.set && r.f.kind === 'Freelancer' ? 'Per job' : 'Set pay'}</span>}
          </button>
        </div>
      ))}
      <button type="button" className="btn ghost sal-add" onClick={() => onOpen(null, blankPerson())}>+ Add person</button>
    </section>
  )
}

const amount = (v: string) => (v === '' ? null : Math.max(0, Number(v) || 0))

function Shell({ isNew, dirty, busy, back, children, onSave, onBack, onDelete, del, add }: {
  isNew: boolean; dirty: boolean; busy: boolean; back: string; children: React.ReactNode; onSave: () => void; onBack: () => void; onDelete?: () => void; del: string; add: string
}) {
  const leave = () => { if (!dirty || confirm('Leave without saving your changes?')) onBack() }
  return (
    <>
      <div className="acts" style={{ marginBottom: 10 }}><button className="btn ghost" onClick={leave}>← {back}</button></div>
      <div className="editor">{children}</div>
      <div className="confirm-bar on-dark">
        {isNew ? <button className="btn ghost" disabled={busy} onClick={leave}>Cancel</button> : <span className="sub cb-hint">{dirty ? 'You have unsaved changes.' : 'All changes saved.'}</span>}
        <button className="btn cb-go" disabled={busy || (!isNew && !dirty)} onClick={onSave}>{isNew ? add : 'Save changes'}</button>
      </div>
      {onDelete && <div className="acts" style={{ marginTop: 12 }}><button className="btn ghost danger" disabled={busy} onClick={onDelete}>{del}</button></div>}
    </>
  )
}
function useForm<T extends object>(start: T) {
  const [f, setF] = useState<T>(start)
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn() } catch (e) { toast('Could not save: ' + why(e)); setBusy(false) } }
  return { f, up: (p: Partial<T>) => setF((x) => ({ ...x, ...p })), busy, run, dirty: JSON.stringify(f) !== JSON.stringify(start) }
}

function EntryEditor({ isNew, start, people, clients, onBack, onSave, onDelete }: {
  isNew: boolean; start: EntryFields; people: Person[]; clients: Client[]; onBack: () => void; onSave: (f: EntryFields) => Promise<void>; onDelete?: () => Promise<void>
}) {
  const { f, up, busy, run, dirty } = useForm(start)
  const income = f.kind === 'income'
  const save = () => {
    if (!f.label.trim()) { toast('Say what it is for first.'); return }
    if (!f.amount) { toast('Enter the amount first.'); return }
    run(() => onSave(f))
  }
  return (
    <Shell isNew={isNew} dirty={dirty} busy={busy} back={monthLabel(start.month)} add={income ? 'Add income' : 'Add expense'} del="Delete" onBack={onBack} onSave={save}
      onDelete={onDelete && (() => { if (confirm('Delete "' + start.label + '" from ' + monthLabel(start.month) + '?')) run(onDelete) })}>
      <label>{income ? 'Income from' : 'Paid for'}<input className="ttl" value={f.label} maxLength={200} placeholder={income ? 'e.g. Brand film, Client A' : 'e.g. Model for Saturday shoot'} onChange={(e) => up({ label: e.target.value })} /></label>
      <div className="fields">
        <label>Amount (₹)<input type="number" min={0} step="any" inputMode="decimal" value={f.amount || ''} placeholder="0" onChange={(e) => up({ amount: amount(e.target.value) || 0 })} /></label>
        <label>Category<select value={f.category} onChange={(e) => up({ category: e.target.value })}>{(income ? INCOME_CATS : EXPENSE_CATS).map((c) => <option key={c}>{c}</option>)}</select></label>
        <label>Month<input type="month" value={f.month.slice(0, 7)} disabled={!!f.source_key} onChange={(e) => { if (e.target.value) up({ month: e.target.value + '-01' }) }} /></label>
        <label>{income ? 'Received on' : 'Paid on'}<input type="date" value={f.paid_on || ''} onChange={(e) => up({ paid_on: e.target.value || null })} /><span className="sub">Leave empty if not {income ? 'received' : 'paid'} yet.</span></label>
        {income
          ? <label>Client<select value={f.client_id ?? ''} onChange={(e) => { const c = clients.find((x) => x.id === +e.target.value); up({ client_id: c?.id ?? null, ...(c && !f.label.trim() ? { label: c.name } : {}) }) }}><option value="">None</option>{clients.filter((c) => !c.hidden || c.id === f.client_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          : <label>Person<select value={f.person_id ?? ''} onChange={(e) => { const p = people.find((x) => x.id === +e.target.value); up({ person_id: p?.id ?? null, ...(p && !f.label.trim() ? { label: p.name } : {}) }) }}><option value="">None</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      </div>
      {!/^(pay|client):/.test(f.source_key || '') && <label className="sal-check"><input type="checkbox" checked={f.repeats} onChange={(e) => up({ repeats: e.target.checked })} /> Repeats every month (rent, subscriptions)</label>}
      <label>Notes<textarea value={f.notes} maxLength={2000} onChange={(e) => up({ notes: e.target.value })} /></label>
    </Shell>
  )
}

function PersonEditor({ isNew, start, onBack, onSave, onDelete }: { isNew: boolean; start: PersonFields; onBack: () => void; onSave: (f: PersonFields) => Promise<void>; onDelete?: () => Promise<void> }) {
  const { f, up, busy, run, dirty } = useForm(start)
  const pay = f.kind === 'Freelancer' ? 'Monthly charge (₹)' : /intern/.test(f.kind) ? 'Monthly stipend (₹)' : 'Monthly salary (₹)'
  return (
    <Shell isNew={isNew} dirty={dirty} busy={busy} back="Team pay" add="Save pay" del="Remove from Team pay" onBack={onBack}
      onSave={() => { if (!f.name.trim()) { toast('Enter a name first.'); return } run(() => onSave(f)) }}
      onDelete={onDelete && (() => { if (confirm('Remove ' + start.name + ' from Team pay? Past months stay as they are.')) run(onDelete) })}>
      <label>Name<input className="ttl" value={f.name} maxLength={160} placeholder="Full name" onChange={(e) => up({ name: e.target.value })} /></label>
      <div className="fields">
        <label>Works as<select value={f.kind} onChange={(e) => up({ kind: e.target.value })}>{PERSON_KINDS.map((k) => <option key={k}>{k}</option>)}</select></label>
        <label>{pay}<input type="number" min={0} step="any" inputMode="decimal" value={f.monthly_pay ?? ''} placeholder="0" onChange={(e) => up({ monthly_pay: amount(e.target.value) })} />
          {f.kind === 'Freelancer' && <span className="sub">Leave empty if paid per job, and add each charge to its month.</span>}</label>
        <label>Paid from<input type="month" value={f.start_month?.slice(0, 7) || ''} onChange={(e) => up({ start_month: e.target.value ? e.target.value + '-01' : null })} /></label>
      </div>
      <label className="sal-check"><input type="checkbox" checked={f.active} onChange={(e) => up({ active: e.target.checked })} /> Paid every month (untick when they leave)</label>
      <label>Notes<textarea value={f.notes} maxLength={2000} onChange={(e) => up({ notes: e.target.value })} /></label>
      <p className="sub">A new amount is used from the next month you fill in. Months already filled in do not change.</p>
    </Shell>
  )
}
