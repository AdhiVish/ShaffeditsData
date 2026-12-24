// Small pieces used on several screens.
import { useEffect, useState, type ReactNode } from 'react'
import type { Task } from '../types'
import { CSTAT, fmt, ISTAT, isDone, joinNames, RM, STAT } from './lib'
import { useStore, type GoParams, type Tab } from './store'

export function Pill({ s }: { s: string }) {
  return <span className={'tag st' + STAT.indexOf(s)}>{s}</span>
}

/** Status tag for content (ideation or copywriting). */
export function CPill({ s }: { s: string }) {
  let i = ISTAT.indexOf(s)
  if (i < 0) i = CSTAT.indexOf(s)
  return <span className={'tag st' + Math.max(i, 0)}>{s}</span>
}

export function DueText({ t }: { t: Task }) {
  if (isDone(t)) {
    const d = t.done ?? 0
    return <>{fmt(d)}{d > t.due && <> <span className="late">(late)</span></>}</>
  }
  if (t.due < 0) return <span className="late">{fmt(t.due)} · {-t.due}d overdue</span>
  if (t.due === 0) return <>Today</>
  if (t.due === 1) return <>Tomorrow</>
  return <>{fmt(t.due)}</>
}

/** Who a task is with: a person, everyone in a role, or both. */
export function AssignedText({ t }: { t: Task }) {
  if (t.owners.length) return <>{joinNames(t.owners)}{t.roles.length > 0 && <div className="sub">{t.roles.join(', ')}</div>}</>
  if (t.roles.length) return <>Anyone · {joinNames(t.roles)}</>
  return <span className="sub">Unassigned</span>
}

/** <option>s with an "all" choice first. */
export function Opts({ list, all }: { list: string[]; all: string }) {
  return <><option value="">{all}</option>{list.map((x) => <option key={x}>{x}</option>)}</>
}

/** A button that drills down to a filtered list, task or entry. */
export function Go({ tab, p, className = 'go', children, ...rest }: { tab: Tab; p?: GoParams; className?: string; children: ReactNode; style?: React.CSSProperties; title?: string; 'aria-label'?: string }) {
  const { go } = useStore()
  return <button className={className} onClick={() => go(tab, p)} {...rest}>{children}</button>
}

/** Number that counts up when the screen opens. */
export function CountUp({ n, suf = '' }: { n: number; suf?: string }) {
  const { ui } = useStore()
  const [v, setV] = useState(n)
  useEffect(() => {
    if (RM) { setV(n); return }
    const t0 = performance.now()
    let id = 0
    const f = (t: number) => {
      const k = Math.min(1, (t - t0) / 700)
      setV(Math.round(n * (1 - Math.pow(1 - k, 3))))
      if (k < 1) id = requestAnimationFrame(f)
    }
    id = requestAnimationFrame(f)
    return () => cancelAnimationFrame(id)
    // Replays on each screen change, not on every number change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.anim])
  useEffect(() => { setV(n) }, [n])
  return <>{v}{suf}</>
}

/** Client box with suggestions from clients already used. */
export function ClientInput({ value, onChange, disabled, clients }: { value: string; onChange: (v: string) => void; disabled?: boolean; clients: string[] }) {
  return (
    <>
      <input list="clientlist" value={value} placeholder="Client name" autoComplete="off" disabled={disabled} onChange={(e) => onChange(e.target.value)} />
      <datalist id="clientlist">{clients.map((c) => <option key={c} value={c} />)}</datalist>
    </>
  )
}

/** "Saved" flash next to Back while editing. */
export function SavedFlash() {
  const { saved } = useStore()
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!saved) return
    setOn(true)
    const t = setTimeout(() => setOn(false), 1400)
    return () => clearTimeout(t)
  }, [saved])
  return <span id="sv" className={'sv' + (on ? ' on' : '')}>Saved</span>
}

/** Back to overview/team, and Clear filters, above a list. */
export function TopBar({ on, count }: { on: boolean; count?: number }) {
  const { ui, go, resetFilters } = useStore()
  if (!ui.from && !on) return null
  return (
    <div className="acts" style={{ marginBottom: 12 }}>
      {ui.from && <button className="btn ghost" onClick={() => go(ui.from!, {}, false)}>← Back to {ui.from === 'team' ? 'team' : 'overview'}</button>}
      {on && <button className="btn ghost" onClick={resetFilters}>Clear filters</button>}
      {on && count !== undefined && <span className="sub" style={{ color: 'var(--mute-inv)' }}>{count} task{count === 1 ? '' : 's'} shown</span>}
    </div>
  )
}

export function Empty({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return <p className="empty" style={style}>{children}</p>
}
