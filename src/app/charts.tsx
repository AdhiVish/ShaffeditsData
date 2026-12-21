// Small SVG charts for Overview and Business: sparkline, area chart with hover, bars,
// period switch, change-vs-before chip and an animated number. No chart library.
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { now, RM } from './lib'

export type Period = 7 | 30 | 90
export const PERIODS: Array<[Period, string]> = [[7, '7 days'], [30, '30 days'], [90, '90 days']]

export interface Bucket { from: number; to: number; label: string }

/** Day-offset buckets for a period ending today: one per day, or one per week for 90 days. */
export function buckets(p: Period, shift = 0): Bucket[] {
  const step = p === 90 ? 7 : 1
  const n = Math.ceil(p / step)
  const out: Bucket[] = []
  for (let i = n - 1; i >= 0; i--) {
    const to = -i * step - shift
    const from = to - step + 1
    out.push({ from, to, label: dayLabel(step === 1 ? to : from) + (step === 1 ? '' : ' – ' + dayLabel(to)) })
  }
  return out
}

export function dayLabel(o: number): string {
  return new Date(now.getTime() + o * 864e5).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
}

/** Counts per bucket of the day offsets given. */
export function series(offs: number[], b: Bucket[]): number[] {
  return b.map((x) => offs.filter((o) => o >= x.from && o <= x.to).length)
}

/** Items whose day offset falls in this period (shift = 0) or the one before (shift = p). */
export function inPeriod(o: number | null | undefined, p: Period, shift = 0): boolean {
  return o !== null && o !== undefined && o <= -shift && o > -shift - p
}

/** Number that counts up from 0 (or from where it was) on change. */
export function Num({ n, fmt = (v: number) => String(Math.round(v)) }: { n: number; fmt?: (v: number) => string }) {
  const [v, setV] = useState(RM ? n : 0)
  const from = useRef(RM ? n : 0)
  useEffect(() => {
    if (RM) { setV(n); return }
    const a = from.current, t0 = performance.now()
    let id = 0
    const f = (t: number) => {
      const k = Math.min(1, (t - t0) / 900)
      const e = 1 - Math.pow(1 - k, 4)
      const x = a + (n - a) * e
      setV(x); from.current = x
      if (k < 1) id = requestAnimationFrame(f)
    }
    id = requestAnimationFrame(f)
    return () => cancelAnimationFrame(id)
  }, [n])
  return <>{fmt(v)}</>
}

export const inr = (v: number) => '₹' + Math.round(v).toLocaleString('en-IN')
export const inrShort = (v: number) => v >= 1e7 ? '₹' + (v / 1e7).toFixed(1).replace(/\.0$/, '') + 'Cr' : v >= 1e5 ? '₹' + (v / 1e5).toFixed(1).replace(/\.0$/, '') + 'L' : v >= 1e3 ? '₹' + (v / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : inr(v)

/** "▲ 12%" against the period before. Up is good unless bad says otherwise. */
export function Delta({ cur, prev, pts, invert }: { cur: number; prev: number; pts?: boolean; invert?: boolean }) {
  if (!pts && prev === 0) return cur > 0 ? <span className="dl dl-new">New</span> : null
  const d = pts ? Math.round(cur - prev) : Math.round((cur - prev) / prev * 100)
  if (d === 0) return <span className="dl dl-flat" title="Same as the period before">± 0{pts ? ' pt' : '%'}</span>
  const up = d > 0
  const good = invert ? !up : up
  return (
    <motion.span className={'dl ' + (good ? 'dl-up' : 'dl-down')} initial={RM ? false : { scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 22, delay: 0.35 }} title="Compared with the period before">
      <svg width="8" height="8" viewBox="0 0 8 8" aria-hidden="true"><path d={up ? 'M4 1l3.5 5h-7z' : 'M4 7L.5 2h7z'} fill="currentColor" /></svg>
      {Math.abs(d)}{pts ? ' pt' : '%'}
    </motion.span>
  )
}

/** Tiny trend line for a number card. */
export function Spark({ v, w = 96, h = 30, label }: { v: number[]; w?: number; h?: number; label: string }) {
  const id = useId()
  if (v.length < 2) return null
  const max = Math.max(1, ...v)
  const pts = v.map((y, i) => [i / (v.length - 1) * w, h - 3 - y / max * (h - 6)] as const)
  const d = 'M' + pts.map((p) => p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' L')
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label + ': ' + v.join(', ')}>
      <defs><linearGradient id={id} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity=".28" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs>
      <motion.path d={d + ` L${w} ${h} L0 ${h} Z`} fill={`url(#${id})`} initial={RM ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.5 }} />
      <motion.path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" initial={RM ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: [0.2, 0.8, 0.2, 1], delay: 0.15 }} />
      <motion.circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r="3" fill="currentColor" initial={RM ? false : { scale: 0 }} animate={{ scale: 1 }} transition={{ delay: 1.1, type: 'spring', stiffness: 400 }} />
    </svg>
  )
}

/** Sliding pill switch (period, chart mode). */
export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: Array<[T, string]>; onChange: (v: T) => void; label: string }) {
  const id = useId()
  return (
    <div className="sw" role="group" aria-label={label}>
      {options.map(([v, t]) => (
        <button key={String(v)} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>
          {v === value && <motion.i layoutId={id} className="sw-pill" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
          <span>{t}</span>
        </button>
      ))}
    </div>
  )
}

/** Smooth line through points that never overshoots (monotone cubic). */
function smooth(p: Array<[number, number]>): string {
  if (p.length < 3) return p.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join(' ')
  const n = p.length, dx: number[] = [], m: number[] = [], t: number[] = []
  for (let i = 0; i < n - 1; i++) { dx[i] = p[i + 1][0] - p[i][0]; m[i] = (p[i + 1][1] - p[i][1]) / dx[i] }
  t[0] = m[0]; t[n - 1] = m[n - 2]
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i])
  let d = 'M' + p[0][0].toFixed(1) + ' ' + p[0][1].toFixed(1)
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3
    d += ` C${(p[i][0] + h).toFixed(1)} ${(p[i][1] + t[i] * h).toFixed(1)} ${(p[i + 1][0] - h).toFixed(1)} ${(p[i + 1][1] - t[i + 1] * h).toFixed(1)} ${p[i + 1][0].toFixed(1)} ${p[i + 1][1].toFixed(1)}`
  }
  return d
}

const niceMax = (m: number) => {
  if (m <= 4) return 4
  const p = Math.pow(10, Math.floor(Math.log10(m)))
  for (const k of [1, 2, 2.5, 5, 10]) if (k * p >= m) return k * p
  return 10 * p
}

/**
 * Area chart with one main series and an optional dashed "period before" line.
 * Hover (or touch) shows a crosshair and the values for that day or week.
 */
export function AreaChart({ b, cur, prev, unit, fmt = (v: number) => String(v), label }: { b: Bucket[]; cur: number[]; prev?: number[]; unit: string; fmt?: (v: number) => string; label: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [W, setW] = useState(640)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const H = 230, L = 34, R = 8, T = 10, B = 26
  const gid = useId()
  const reduce = useReducedMotion() || RM
  const [hov, setHov] = useState<number | null>(null)
  const max = niceMax(Math.max(1, ...cur, ...(prev || [])))
  const x = (i: number) => L + (cur.length < 2 ? 0 : i / (cur.length - 1) * (W - L - R))
  const y = (v: number) => T + (1 - v / max) * (H - T - B)
  const line = (v: number[]) => smooth(v.map((p, i) => [x(i), y(p)]))
  const d = line(cur)
  const ticks = [0, max / 2, max]
  const every = Math.max(1, Math.ceil(b.length / 6))
  const svg = useRef<SVGSVGElement>(null)
  const key = b.length + ':' + cur.join(',') + ':' + (prev || []).join(',')
  const move = (cx: number) => {
    const r = svg.current?.getBoundingClientRect()
    if (!r) return
    const px = (cx - r.left) / r.width * W
    setHov(Math.max(0, Math.min(cur.length - 1, Math.round((px - L) / (W - L - R) * (cur.length - 1)))))
  }
  const tipLeft = hov === null ? 0 : x(hov) / W * 100
  return (
    <div className="ac" ref={box} onMouseLeave={() => setHov(null)}>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}
        onMouseMove={(e) => move(e.clientX)} onTouchStart={(e) => move(e.touches[0].clientX)} onTouchMove={(e) => move(e.touches[0].clientX)}>
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="var(--blue)" stopOpacity=".32" /><stop offset="1" stopColor="var(--blue)" stopOpacity="0" /></linearGradient>
        </defs>
        {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="ac-grid" /><text x={L - 8} y={y(t) + 4} className="ac-ax" textAnchor="end">{fmt(t)}</text></g>)}
        {b.map((q, i) => i % every === (b.length - 1) % every && <text key={i} x={x(i)} y={H - 6} className="ac-ax" textAnchor={i === 0 ? 'start' : i === b.length - 1 ? 'end' : 'middle'}>{q.label.split(' – ')[0]}</text>)}
        {prev && <motion.path key={'p' + key} d={line(prev)} fill="none" className="ac-prev" initial={reduce ? false : { pathLength: 0, opacity: 0 }} animate={{ pathLength: 1, opacity: 1 }} transition={{ duration: 1, delay: 0.25 }} />}
        <motion.path key={'a' + key} d={d + ` L${x(cur.length - 1)} ${y(0)} L${x(0)} ${y(0)} Z`} fill={`url(#${gid})`} initial={reduce ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9, delay: 0.45 }} />
        <motion.path key={'l' + key} d={d} fill="none" className="ac-line" initial={reduce ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, ease: [0.25, 0.8, 0.25, 1] }} />
        {hov !== null && <g>
          <line x1={x(hov)} x2={x(hov)} y1={T} y2={H - B} className="ac-cross" />
          {prev && <circle cx={x(hov)} cy={y(prev[hov])} r="4" className="ac-dot-p" />}
          <circle cx={x(hov)} cy={y(cur[hov])} r="5" className="ac-dot" />
        </g>}
        <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="transparent" />
      </svg>
      {hov !== null && (
        <motion.div className="ac-tip" style={{ left: tipLeft + '%' }} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} data-edge={tipLeft > 70 ? 'r' : tipLeft < 22 ? 'l' : ''}>
          <div className="ac-tip-d">{b[hov].label}</div>
          <div><i className="k-cur" />{fmt(cur[hov])} {unit}</div>
          {prev && <div className="ac-tip-p"><i className="k-prev" />{fmt(prev[hov])} the period before</div>}
        </motion.div>
      )}
      <table className="sr-only">
        <caption>{label}</caption>
        <thead><tr><th>Period</th><th>{unit}</th>{prev && <th>Period before</th>}</tr></thead>
        <tbody>{b.map((q, i) => <tr key={i}><td>{q.label}</td><td>{cur[i]}</td>{prev && <td>{prev[i]}</td>}</tr>)}</tbody>
      </table>
    </div>
  )
}

/** Horizontal bars: label, bar growing in, value. */
export function HBars({ rows, fmt = (v: number) => String(v), onPick, empty }: { rows: Array<{ k: string; v: number; sub?: string; dim?: boolean }>; fmt?: (v: number) => string; onPick?: (k: string) => void; empty?: ReactNode }) {
  const max = Math.max(1, ...rows.map((r) => r.v))
  if (!rows.length) return <>{empty}</>
  return (
    <div className="hb">
      {rows.map((r, i) => {
        const inner = <>
          <span className="hb-k">{r.k}{r.sub && <small>{r.sub}</small>}</span>
          <span className="hb-v num"><Num n={r.v} fmt={fmt} /></span>
          <span className="hb-t"><motion.b className={r.dim ? 'dim' : ''} initial={RM ? false : { scaleX: 0 }} animate={{ scaleX: r.v / max }} transition={{ duration: 0.9, delay: 0.1 + i * 0.06, ease: [0.2, 0.8, 0.2, 1] }} /></span>
        </>
        return onPick ? <button key={r.k} type="button" className="hb-r" onClick={() => onPick(r.k)} title={r.k + ': ' + fmt(r.v)}>{inner}</button> : <div key={r.k} className="hb-r" title={r.k + ': ' + fmt(r.v)}>{inner}</div>
      })}
    </div>
  )
}

/** Thin progress line that fills in. */
export function Progress({ v, label }: { v: number; label: string }) {
  const k = Math.max(0, Math.min(1, v))
  return <div className="pr" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(k * 100)}><motion.b initial={RM ? false : { scaleX: 0 }} animate={{ scaleX: k }} transition={{ duration: 1.1, delay: 0.3, ease: [0.2, 0.8, 0.2, 1] }} /></div>
}

/** Cards rise in one after another. */
export const rise = {
  wrap: { initial: 'h', animate: 's', variants: { h: {}, s: { transition: { staggerChildren: RM ? 0 : 0.06 } } } },
  item: { variants: { h: RM ? { opacity: 1 } : { opacity: 0, y: 18, filter: 'blur(6px)' }, s: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.55, ease: [0.2, 0.8, 0.2, 1] } } } },
} as const

/** Download rows as a CSV file (opens fine in Excel / Sheets). */
export function downloadCsv(name: string, head: string[], rows: Array<Array<string | number | null | undefined>>) {
  const q = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v)
    // Cells starting with = + - @ are read as formulas by spreadsheets.
    const safe = /^[=+\-@]/.test(s) ? "'" + s : s
    return /[",\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe
  }
  const csv = '\ufeff' + [head, ...rows].map((r) => r.map(q).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Greeting that rises in word by word. */
export function Words({ text }: { text: string }) {
  const w = useMemo(() => text.split(' '), [text])
  return <>{w.map((x, i) => <motion.span key={i + x} className="wd" initial={RM ? false : { opacity: 0, y: '0.5em' }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.07, duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}>{x}{i < w.length - 1 ? '\u00a0' : ''}</motion.span>)}</>
}
