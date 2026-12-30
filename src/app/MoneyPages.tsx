// Business for hi@shaffedits.com: Summary, Income and Expenses from the Salary page, for a month, the last
// 3 to 12 months or a financial year. Everyone else gets Business without any of this.
import { motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { Empty } from './bits'
import { HBars, inr, inrShort, Seg } from './charts'
import { now } from './lib'
import { addMonths, history, jump, listEntries, monthLabel, monthOf, NotSetUp, totals, type Entry } from './salaryData'
import { useStore } from './store'

type Sub = 'home' | 'income' | 'expense'
type Kind = 'month' | '3' | '6' | '9' | '12' | 'year'
const SUBS: Array<[Sub, string]> = [['home', 'Summary'], ['income', 'Income'], ['expense', 'Expenses']]
const KINDS: Array<[Kind, string]> = [['month', 'Month'], ['3', '3M'], ['6', '6M'], ['9', '9M'], ['12', '12M'], ['year', 'Year']]
const NOW = monthOf(now)
/** April of the financial year a month is in. */
const april = (m: string) => { const y = +m.slice(0, 4) - (m.slice(5, 7) >= '04' ? 0 : 1); return y + '-04-01' }

export default function MoneyPages({ children }: { children: ReactNode }) {
  const { set } = useStore()
  const [entries, setEntries] = useState<Entry[] | null>(null)
  const [err, setErr] = useState('')
  const [sub, setSub] = useState<Sub>('home')
  const [kind, setKind] = useState<Kind>('month')
  const [at, setAt] = useState(NOW)
  useEffect(() => {
    listEntries().then(setEntries).catch((e) => setErr(e instanceof NotSetUp ? 'Run supabase/41_salary.sql to see income and expenses here.' : 'Could not load income and expenses. Reload to try again.'))
  }, [])

  const year = april(at)
  const months = (kind === 'month' ? [at] : kind === 'year' ? Array.from({ length: 12 }, (_, i) => addMonths(year, i)) : Array.from({ length: +kind }, (_, i) => addMonths(NOW, i + 1 - +kind))).filter((m) => m <= NOW)
  const name = kind === 'month' ? monthLabel(at) : kind === 'year' ? 'April ' + year.slice(0, 4) + ' to March ' + (+year.slice(0, 4) + 1) : monthLabel(months[0], true) + ' to ' + monthLabel(NOW, true)
  const size = kind === 'year' ? 12 : 1
  const later = kind === 'year' ? addMonths(year, 12) : addMonths(at, 1)
  const toSalary = () => { jump.month = kind === 'month' ? at : NOW; set({ tab: 'salary' }, true); window.scrollTo(0, 0) }

  const list = (entries || []).filter((e) => months.includes(e.month))
  const t = months.map((m) => totals(list, m)).reduce((a, b) => ({ income: a.income + b.income, expense: a.expense + b.expense, toPay: a.toPay + b.toPay, toReceive: a.toReceive + b.toReceive }), { income: 0, expense: 0, toPay: 0, toReceive: 0 })
  const profit = t.income - t.expense
  const group = (k: Entry['kind'], by: (e: Entry) => [string, string]) => {
    const m = new Map<string, { k: string; sub: string; v: number }>()
    list.filter((e) => e.kind === k && e.amount > 0).forEach((e) => { const [a, s] = by(e), id = a.trim().toLowerCase() + '|' + s, x = m.get(id); if (x) x.v += e.amount; else m.set(id, { k: a, sub: s, v: e.amount }) })
    return [...m.values()].sort((a, b) => b.v - a.v)
  }
  const signed = (n: number) => (n < 0 ? '−' : '') + inrShort(Math.abs(n))
  const past = history(entries || [], NOW)

  const total = (label: string, n: number, waiting: string) => (
    <section className="panel sal-total"><small>{label}</small><div className="num">{inr(n)}</div><p className="sub">{waiting}</p>
      <button type="button" className="btn ghost sal-add" onClick={toSalary}>Add or change in Salary →</button></section>
  )
  const items = (k: Entry['kind']) => {
    const rows = group(k, (e) => [e.label, e.category])
    return (
      <section className="panel sal-list"><h2>{k === 'income' ? 'Who it came from' : 'Every expense'}</h2>
        {rows.map((r) => <div key={r.k + r.sub} className="sal-row"><div className="sal-main still"><span><b>{r.k}</b><small>{r.sub}</small></span><span className="num">{inr(r.v)}</span></div></div>)}
        {!rows.length && <Empty>Nothing in this period yet.</Empty>}
      </section>
    )
  }

  return (
    <>
      <div className="subnav sal-nav" role="tablist" aria-label="Business pages">
        {SUBS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={sub === k} onClick={() => setSub(k)}>
            {sub === k && <motion.span layoutId="biz-pill" className="sub-pill" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
            <span className="sub-l">{label}</span>
          </button>
        ))}
      </div>
      {err ? <p className="sub" role="alert" style={{ marginBottom: 14 }}>{err}</p> : !entries ? <p className="note">Loading…</p> : <>
        <div className="sal-seg"><Seg label="Period" value={kind} options={KINDS} onChange={(k) => { setKind(k); setAt(NOW) }} /></div>
        <div className="sal-month">
          {(kind === 'month' || kind === 'year') && <button type="button" className="icon-btn" aria-label="Earlier" onClick={() => setAt(addMonths(at, -size))}>‹</button>}
          <h3 aria-live="polite">{name}</h3>
          {(kind === 'month' || kind === 'year') && <button type="button" className="icon-btn" aria-label="Later" disabled={later > NOW} onClick={() => setAt(later > NOW ? NOW : addMonths(at, size) > NOW ? NOW : addMonths(at, size))}>›</button>}
        </div>
        {sub === 'home' && <>
          <section className="panel sal-total">
            <small>{profit < 0 ? 'Loss' : 'Profit'}</small><div className={'num' + (profit < 0 ? ' late' : '')}>{inr(Math.abs(profit))}</div>
            <div className="sal-two">
              <button type="button" onClick={() => setSub('income')}><small>Income</small><b className="num">{inr(t.income)}</b></button>
              <button type="button" onClick={() => setSub('expense')}><small>Expenses</small><b className="num">{inr(t.expense)}</b></button>
            </div>
            <p className="sub">{list.length ? [t.toReceive ? inr(t.toReceive) + ' still to receive' : '', t.toPay ? inr(t.toPay) + ' still to pay' : ''].filter(Boolean).join(' · ') || 'Everything is received and paid.' : 'Nothing recorded for this period yet.'}</p>
            <button type="button" className="btn ghost sal-add" onClick={toSalary}>Open Salary →</button>
          </section>
          {past.length > 0 && <section className="panel sal-past"><h2>Month by month</h2>
            <table><thead><tr><th>Month</th><th>Income</th><th>Expenses</th><th>Profit</th></tr></thead>
              <tbody>{past.map((h) => <tr key={h.month}><td><button type="button" onClick={() => { setKind('month'); setAt(h.month); window.scrollTo(0, 0) }}>{monthLabel(h.month, true)}</button></td><td>{signed(h.income)}</td><td>{signed(h.expense)}</td><td className={h.profit < 0 ? 'late' : ''}>{signed(h.profit)}</td></tr>)}</tbody></table></section>}
        </>}
        {sub === 'income' && <div className="sal-grid">{total('Income', t.income, t.toReceive ? inr(t.toReceive) + ' still to receive' : list.length ? 'All received' : 'Nothing recorded yet')}{items('income')}</div>}
        {sub === 'expense' && <div className="sal-grid">{total('Expenses', t.expense, t.toPay ? inr(t.toPay) + ' still to pay' : list.length ? 'All paid' : 'Nothing recorded yet')}
          <section className="panel"><h2>Where it went</h2><HBars rows={group('expense', (e) => [e.category, '']).map((r) => ({ k: r.k, v: r.v }))} fmt={inr} empty={<Empty>Nothing in this period yet.</Empty>} /></section>{items('expense')}</div>}
      </>}
      {sub === 'home' && children}
    </>
  )
}
