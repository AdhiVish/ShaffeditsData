// Team (Founder and Developer only): approvals, roles, added work emails, and each person's work.
import { useState, type FormEvent } from 'react'
import * as api from '../supa'
import type { Profile } from '../types'
import { DueText, Go } from './bits'
import { isDone, stats, toast } from './lib'
import { useStore } from './store'
import { ArmedButton } from './Tasks'

function AddMember() {
  const { members, invites, refreshMembers } = useStore()
  const blank = { email: '', name: '', role: '', phone: '', services: [] as string[] }
  const [f, setF] = useState(blank)
  const [err, setErr] = useState('')
  const [bad, setBad] = useState('')
  const [busy, setBusy] = useState(false)
  const upd = (k: keyof typeof blank, v: string | string[]) => { setF((s) => ({ ...s, [k]: v })); if (bad === k) setBad('') }

  async function submit(e: FormEvent) {
    e.preventDefault()
    const email = f.email.trim().toLowerCase()
    const name = f.name.trim()
    const fail = (k: string, msg: string) => { setBad(k); setErr(msg); document.getElementById('am-' + k)?.focus() }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('email', 'Enter a valid work email.')
    if (members.some((m) => m.email === email && m.is_owner)) return fail('email', 'That is an owner email.')
    if (invites.some((v) => v.email === email)) return fail('email', 'This email is already added.')
    if (!name) return fail('name', 'Enter their full name.')
    if (!f.role) return fail('role', 'Choose their role.')
    setBusy(true); setErr('')
    try {
      await api.addInvite({ email, full_name: name, role_title: f.role, phone: f.phone.trim(), services: f.services })
      const list = await refreshMembers()
      setF(blank)
      toast(list?.some((m) => m.email === email) ? name + ' already had an account and is now approved.' : name + ' can now create an account with ' + email + '.')
    } catch (e2) {
      setErr((e2 as { code?: string }).code === '23505' ? 'This email is already added.' : 'Could not add this member. Check the details and try again.')
    } finally { setBusy(false) }
  }

  const inv = (k: string) => (bad === k ? true : undefined)
  return (
    <section className="panel members">
      <h2>Add a team member</h2>
      <p className="sub" style={{ margin: '-4px 0 12px' }}>Enter their work email. They then tap "Create account" on the sign-in page with that email and choose their own password. They get in straight away, no approval needed.</p>
      <form className="addm" id="addm" noValidate onSubmit={submit}>
        <div className="fields">
          <label htmlFor="am-email">Work email<input id="am-email" type="email" autoComplete="off" required placeholder="name@shaffedits.com" value={f.email} onChange={(e) => upd('email', e.target.value)} aria-invalid={inv('email')} /></label>
          <label htmlFor="am-name">Full name<input id="am-name" autoComplete="off" required maxLength={80} placeholder="Their full name" value={f.name} onChange={(e) => upd('name', e.target.value)} aria-invalid={inv('name')} /></label>
          <label htmlFor="am-role">Role<select id="am-role" required value={f.role} onChange={(e) => upd('role', e.target.value)} aria-invalid={inv('role')}>
            <option value="">Choose a role</option>{api.ROLES.map((r) => <option key={r}>{r}</option>)}
          </select></label>
          <label htmlFor="am-phone">Phone / WhatsApp (optional)<input id="am-phone" type="tel" autoComplete="off" maxLength={30} placeholder="+91 98765 43210" value={f.phone} onChange={(e) => upd('phone', e.target.value)} /></label>
        </div>
        <fieldset><legend>Services they work on (optional)</legend><div className="svcs">
          {api.SERVICES.map((s) => <label key={s}><input type="checkbox" className="am-svc" value={s} checked={f.services.includes(s)} onChange={(e) => upd('services', e.target.checked ? [...f.services, s] : f.services.filter((x) => x !== s))} />{s}</label>)}
        </div></fieldset>
        <p className="err" role="alert">{err}</p>
        <div className="acts"><button className="btn" type="submit" disabled={busy}>Add member</button></div>
      </form>
    </section>
  )
}

function MemberCard({ m }: { m: Profile }) {
  const { refreshMembers } = useStore()
  const [busy, setBusy] = useState(false)
  const when = new Date(m.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  const tel = (m.phone || '').replace(/[^0-9+]/g, '')
  const wa = tel.replace(/^\+/, '')

  async function setStatus(approve: boolean) {
    setBusy(true)
    try {
      await api.setMemberStatus(m.id, approve ? 'approved' : 'rejected')
      toast(approve ? m.full_name + ' can now sign in.' : m.full_name + ' no longer has access.')
    } catch { toast('Could not update ' + m.full_name + '. Try again.') }
    await refreshMembers()
    setBusy(false)
  }

  async function setRole(role: string) {
    setBusy(true)
    try {
      await api.setMemberRole(m.id, role)
      toast(m.full_name + ' is now ' + role + '.')
    } catch { toast('Could not change the role. Try again.') }
    await refreshMembers()
    setBusy(false)
  }

  return (
    <div className="mem">
      <div className="mi">
        <div className="t">{m.full_name}{m.is_owner && <> <span className="tag st4">Owner</span></>}</div>
        {m.is_owner ? <div className="sub">{m.role_title} · {m.email}</div> : <>
          <div className="sub">{m.email}</div>
          <label className="mrole">Role <select value={m.role_title} disabled={busy} aria-label={'Role of ' + m.full_name} onChange={(e) => setRole(e.target.value)}>
            {!api.ROLES.includes(m.role_title) && <option>{m.role_title}</option>}
            {api.ROLES.map((r) => <option key={r}>{r}</option>)}
          </select></label>
        </>}
        {m.phone && <div className="sub"><a href={'tel:' + tel}>{m.phone}</a>{wa && <> · <a href={'https://wa.me/' + wa} target="_blank" rel="noopener">WhatsApp</a></>}</div>}
        {!!m.services?.length && <div className="msvc">{m.services.map((s) => <span key={s} className="tag st0">{s}</span>)}</div>}
        <div className="sub">Signed up {when}</div>
      </div>
      <div className="ma">
        {!m.is_owner && (m.status === 'pending' ? <>
          <button className="btn" disabled={busy} onClick={() => setStatus(true)}>Approve</button>
          <button className="btn ghost" disabled={busy} onClick={() => setStatus(false)}>Reject</button>
        </> : <>
          <span className={'tag ' + (m.status === 'approved' ? 'st3' : 'st0')}>{m.status === 'approved' ? 'Approved' : 'Rejected'}</span>
          <button className="btn ghost" disabled={busy} onClick={() => setStatus(m.status !== 'approved')}>{m.status === 'approved' ? 'Remove access' : 'Approve'}</button>
        </>)}
      </div>
    </div>
  )
}

function Invites() {
  const { invites, members, refreshMembers } = useStore()
  if (!invites.length) return null
  const signedUp = new Set(members.map((m) => m.email))
  return (
    <section className="panel members">
      <h2>Added work emails <span className="tag st0">{invites.length}</span></h2>
      {invites.map((v) => (
        <div className="mem" key={v.email}>
          <div className="mi">
            <div className="t">{v.full_name}</div>
            <div className="sub">{v.role_title} · {v.email}</div>
            {!!v.services?.length && <div className="msvc">{v.services.map((s) => <span key={s} className="tag st0">{s}</span>)}</div>}
          </div>
          <div className="ma">
            {signedUp.has(v.email) ? <span className="tag st3">Signed up</span> : <span className="tag st1">Not signed up yet</span>}
            <ArmedButton className="btn ghost" label="Remove" armedLabel="Tap again to remove" onConfirm={async () => {
              try { await api.removeInvite(v.email); await refreshMembers(); toast('Email removed.') } catch (e) { toast('Could not remove the email. Try again.'); throw e }
            }} />
          </div>
        </div>
      ))}
      <p className="sub" style={{ marginTop: 8 }}>Removing an email stops new sign-ups with it. To block someone who already signed up, use Remove access under All accounts.</p>
    </section>
  )
}

function Members() {
  const { members, membersErr, refreshMembers } = useStore()
  if (membersErr) return (
    <section className="panel members"><h2>Members</h2><p className="empty">{membersErr}</p>
      <button className="btn ghost" onClick={() => refreshMembers()}>Try again</button></section>
  )
  const pending = members.filter((m) => m.status === 'pending')
  const others = members.filter((m) => m.status !== 'pending')
  return (
    <>
      <AddMember />
      <section className="panel members">
        <h2>Waiting for approval{pending.length > 0 && <> <span className="tag st1">{pending.length}</span></>}</h2>
        {pending.length ? pending.map((m) => <MemberCard key={m.id} m={m} />) : <p className="empty">No new accounts waiting. People sign up from the sign-in page.</p>}
      </section>
      {others.length > 0 && <section className="panel members"><h2>All accounts</h2>{others.map((m) => <MemberCard key={m.id} m={m} />)}</section>}
      <Invites />
    </>
  )
}

/** Team > Approvals: add members, approve sign-ups, roles, added emails. */
export function Approvals() {
  return <Members />
}

/** Team > People: each approved member's open work. */
export function People() {
  const { PEOPLE, allTasks: tasks, set } = useStore()
  const people = Object.keys(PEOPLE)
  if (!people.length) return (
    <section className="panel"><h2>Team</h2><p className="empty">No approved team members yet. Approve sign-ups under Approvals and they will appear here.</p>
      <button className="btn" style={{ marginTop: 10 }} onClick={() => set({ teamSub: 'approvals' }, true)}>Go to Approvals</button></section>
  )
  return (
    <div className="people">{people.map((p) => {
      const l = tasks.filter((t) => t.owners.includes(p))
      const q = stats(l)
      const open = l.filter((t) => !isDone(t)).sort((a, b) => a.due - b.due)
      return (
        <section className="panel pc" key={p}>
          <h3><Go tab="tasks" p={{ fPerson: p }}>{p}</Go></h3>
          <div className="sub">{PEOPLE[p]}</div>
          <div className="stats">
            <Go tab="tasks" p={{ fPerson: p, fStatus: 'Open' }} className="go stat"><b className="num">{q.open}</b>Open</Go>
            <Go tab="tasks" p={{ fPerson: p, fStatus: 'Overdue' }} className="go stat"><b className="num" style={q.late ? { color: 'var(--bad)' } : undefined}>{q.late}</b>Overdue</Go>
            <Go tab="tasks" p={{ fPerson: p, fStatus: 'Shared with client' }} className="go stat"><b className="num">{q.done}</b>Shared</Go>
            <div><b className="num">{q.ontime === null ? '–' : q.ontime + '%'}</b>On time</div>
          </div>
          <ul>{open.length ? open.map((t) => (
            <li key={t.id}><Go tab="tasks" p={{ open: t.id }}>{t.title || 'Untitled task'} <span className="sub">· {t.client}</span></Go><span className="num" style={{ whiteSpace: 'nowrap' }}><DueText t={t} /></span></li>
          )) : <li className="sub">Nothing open</li>}</ul>
        </section>
      )
    })}</div>
  )
}
