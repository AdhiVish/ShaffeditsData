// Business: retainer revenue from clients, lead pipeline and how leads come in.
// Founder and Developer only (same access as Clients and Leads).
import { motion, MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import '../styles/insights.css'
import '../styles/salary.css'
import { canSeeSalary } from '../supa'
import { Empty } from './bits'
import { AreaChart, buckets, Delta, downloadCsv, HBars, inPeriod, inr, inrShort, Num, PERIODS, Progress, rise, Seg, series, Spark, Words, type Period } from './charts'
import { listClients, type Client } from './clientData'
import { iso, isoToOff, tsToOff } from './lib'
import { listLeads, OPEN_STAGES, SOURCES, STAGES, type Lead } from './leadData'
import MoneyPages from './MoneyPages'
import { useStore } from './store'

const PKEY = 'shaff-biz-period'
const readPeriod = (): Period => { const v = +(localStorage.getItem(PKEY) || 30); return v === 7 || v === 90 ? v : 30 }

function Card({ k, n, fmt, delta, s, spark, c, extra }: { k: string; n: number; fmt?: (v: number) => string; delta?: React.ReactNode; s: React.ReactNode; spark?: number[]; c: string; extra?: React.ReactNode }) {
  return (
    <motion.div {...rise.item} className="kpi-w">
      <div className={'tile kpi ' + c}>
        <div className="kpi-top"><span className="k">{k}</span>{delta}</div>
        <div className="kpi-mid">
          <div className="v num"><Num n={n} fmt={fmt} /></div>
          {spark && <Spark v={spark} label={k} />}
        </div>
        {extra}
        <div className="s">{s}</div>
      </div>
    </motion.div>
  )
}

function Panel({ title, wide, children }: { title: string; wide?: boolean; children: React.ReactNode }) {
  return <motion.section {...rise.item} className={'panel' + (wide ? ' wide' : '')}><h2>{title}</h2>{children}</motion.section>
}

/** hi@ also gets income, expenses and profit; Adhi sees clients and leads only. */
export default function Business() {
  const { me } = useStore()
  return canSeeSalary(me) ? <MoneyPages><Pipeline /></MoneyPages> : <Pipeline />
}

function Pipeline() {
  const { set, ui } = useStore()
  const [clients, setClients] = useState<Client[] | null>(null)
  const [leads, setLeads] = useState<Lead[] | null>(null)
  const [err, setErr] = useState('')
  const [period, setP] = useState<Period>(readPeriod)
  const setPeriod = (p: Period) => { setP(p); try { localStorage.setItem(PKEY, String(p)) } catch { /* private mode */ } }

  useEffect(() => {
    listClients().then(setClients).catch((e) => { setErr(e?.message || 'Could not load clients.'); setClients([]) })
    listLeads().then(setLeads).catch((e) => { setErr(e?.message || 'Could not load leads.'); setLeads([]) })
  }, [])

  const openLead = (id: number) => { set({ tab: 'leads', leadId: id, delArm: false }, true); window.scrollTo(0, 0) }
  const toLeads = () => { set({ tab: 'leads', leadId: null }, true); window.scrollTo(0, 0) }
  const toClients = () => { set({ tab: 'clientList', cliId: null }, true); window.scrollTo(0, 0) }

  if (!clients || !leads) return <p className="sub" style={{ padding: 20 }}>Loading…</p>

  const shown = clients.filter((c) => !c.hidden)
  const active = shown.filter((c) => c.status === 'Active')
  const fee = (c: Client) => c.monthly_fee || 0
  const revenue = active.reduce((a, c) => a + fee(c), 0)
  const onboarding = shown.filter((c) => c.status === 'Onboarding').reduce((a, c) => a + fee(c), 0)
  const open = leads.filter((l) => OPEN_STAGES.includes(l.stage))
  const pipe = open.reduce((a, l) => a + (l.budget || 0), 0)
  const won = leads.filter((l) => l.stage === 'Won').length
  const lost = leads.filter((l) => l.stage === 'Lost').length
  const winRate = won + lost ? Math.round(won / (won + lost) * 100) : null
  const created = leads.map((l) => tsToOff(l.created_at))
  const b = buckets(period), bp = buckets(period, period)
  const newN = created.filter((o) => inPeriod(o, period)).length
  const newB = created.filter((o) => inPeriod(o, period, period)).length

  // Services: a client's fee is counted once under each service it takes, so this shows reach, not a split.
  const svc = new Map<string, number>()
  active.forEach((c) => c.services.forEach((s) => svc.set(s, (svc.get(s) || 0) + 1)))
  const follow = open.filter((l) => l.follow_up && isoToOff(l.follow_up) <= 3).sort((a, z) => (a.follow_up! < z.follow_up! ? -1 : 1)).slice(0, 6)

  const exp = () => downloadCsv('shaff-business-' + iso(0) + '.csv',
    ['Type', 'Name', 'Contact', 'Status / stage', 'Services', 'Monthly fee / budget', 'Start / follow-up', 'Source'],
    [
      ...shown.map((c) => ['Client', c.name, c.contact_person, c.status, c.services.join('; '), c.monthly_fee ?? '', c.start_date ?? '', '']),
      ...leads.map((l) => ['Lead', l.name, l.contact_person, l.stage, l.services.join('; '), l.budget ?? '', l.follow_up ?? '', l.source]),
    ])

  return (
    <MotionConfig reducedMotion="user">
      <section className="ovh">
        <div className="ovh-l">
          <h2><Words text="How the business" /> <span><Words text="is doing" /></span></h2>
          <p className="ovh-d">Retainer revenue from clients, and how leads are moving. Numbers come from the Clients and Leads pages.</p>
        </div>
        <div className="ovh-r">
          <Seg label="Period" value={period} options={PERIODS} onChange={setPeriod} />
          <button type="button" className="exp" onClick={exp} title="Download clients and leads as a spreadsheet (CSV)">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 20h14" /></svg>
            Export
          </button>
        </div>
      </section>
      {err && <p className="sub" role="alert">{err}</p>}
      <motion.div {...rise.wrap} key={ui.anim}>
        <div className="kpis biz-kpis">
          <Card k="Monthly retainers" n={revenue} fmt={inrShort} c="t-lime" s={<>{active.length} active client{active.length === 1 ? '' : 's'}{onboarding ? ' · ' + inrShort(onboarding) + ' onboarding' : ''}</>} />
          <Card k="Open pipeline" n={pipe} fmt={inrShort} c="t-blue" s={<>{open.length} open lead{open.length === 1 ? '' : 's'} · their stated budgets</>} />
          <Card k="New leads" n={newN} c="t-white" delta={<Delta cur={newN} prev={newB} />} spark={series(created, b)} s={'In the last ' + period + ' days'} />
          <Card k="Win rate" n={winRate ?? 0} fmt={(v) => (winRate === null ? '–' : Math.round(v) + '%')} c="t-white"
            extra={<Progress v={(winRate ?? 0) / 100} label="Leads won out of leads closed" />}
            s={winRate === null ? 'No leads won or lost yet' : won + ' won · ' + lost + ' lost'} />
        </div>
        <motion.div className="biz-grid" variants={rise.wrap.variants}>
          <motion.section {...rise.item} className="panel wide ov-chart">
            <div className="ovc-h">
              <div>
                <h2>New leads</h2>
                <div className="ovc-big"><span className="num"><Num n={newN} /></span> <small>leads added</small> <Delta cur={newN} prev={newB} /></div>
              </div>
            </div>
            <div className="ovc-leg" aria-hidden="true"><span><i className="k-cur" />Last {period} days</span><span><i className="k-prev" />The {period} days before</span></div>
            <AreaChart b={b} cur={series(created, b)} prev={series(created, bp)} unit="new leads" label={'New leads per ' + (period === 90 ? 'week' : 'day') + ', last ' + period + ' days'} />
          </motion.section>
          <Panel title="Retainer by client">
            <HBars rows={active.filter((c) => fee(c) > 0).sort((a, z) => fee(z) - fee(a)).slice(0, 8).map((c) => ({ k: c.name, v: fee(c) }))} fmt={inr} onPick={toClients}
              empty={<Empty>Add a monthly fee to active clients to see this.</Empty>} />
          </Panel>
          <Panel title="Leads by stage">
            <HBars rows={STAGES.map((s) => ({ k: s, v: leads.filter((l) => l.stage === s).length, dim: s === 'Lost' })).filter((r) => r.v)} onPick={toLeads}
              empty={<Empty>No leads yet.</Empty>} />
          </Panel>
          <Panel title="Where leads come from">
            <HBars rows={SOURCES.map((s) => ({ k: s, v: leads.filter((l) => l.source === s).length, sub: leads.filter((l) => l.source === s && l.stage === 'Won').length ? leads.filter((l) => l.source === s && l.stage === 'Won').length + ' won' : '' })).filter((r) => r.v).sort((a, z) => z.v - a.v)} onPick={toLeads}
              empty={<Empty>No leads yet.</Empty>} />
          </Panel>
          <Panel title="Services active clients take">
            <HBars rows={[...svc].sort((a, z) => z[1] - a[1]).map(([k, v]) => ({ k, v }))} fmt={(v) => Math.round(v) + ' client' + (Math.round(v) === 1 ? '' : 's')} onPick={toClients}
              empty={<Empty>No active clients with services yet.</Empty>} />
          </Panel>
          <Panel title="Clients by status">
            <HBars rows={['Active', 'Onboarding', 'Paused', 'Lead', 'Ended'].map((s) => ({ k: s, v: shown.filter((c) => c.status === s).length, dim: s === 'Ended' || s === 'Paused' })).filter((r) => r.v)} onPick={toClients}
              empty={<Empty>No clients yet.</Empty>} />
          </Panel>
          <Panel title="Lead follow-ups">
            {follow.length ? follow.map((l) => {
              const o = isoToOff(l.follow_up!)
              return (
                <button key={l.id} type="button" className="item" onClick={() => openLead(l.id)}>
                  <div><div className="t">{l.name}</div><div className="sub">{l.stage}{l.budget ? ' · ' + inr(l.budget) : ''}</div></div>
                  <div style={{ textAlign: 'right' }}>{o < 0 ? <span className="late">{-o}d overdue</span> : <span className="sub">{o === 0 ? 'Today' : 'In ' + o + 'd'}</span>}</div>
                </button>
              )
            }) : <Empty>No follow-ups due in the next 3 days.</Empty>}
          </Panel>
        </motion.div>
        <p className="biz-note">Monthly retainers add up the fee of every Active client today. The tracker keeps no history of fees yet, so this is a snapshot rather than a trend.</p>
      </motion.div>
    </MotionConfig>
  )
}
