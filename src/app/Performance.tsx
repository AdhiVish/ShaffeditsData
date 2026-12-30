// Tasks > Team load and Tasks > Performance (full access): per person, from the same work items as the boards.
// "Finished" is the end of the line for each kind: task Shared with client, idea Finalized, copy Sent to client.
import { useMemo, useState } from 'react'
import { dur, useItems, type Item } from './items'
import { fmt, iso, isoToOff, labelText, now, toast } from './lib'
import { useStore } from './store'

/** Everyone approved, plus anyone credited on work (e.g. the Founder on ideas). */
function useTeam(items: Item[]): Array<{ name: string; role: string }> {
  const { PEOPLE, members } = useStore()
  return useMemo(() => {
    const names = [...new Set([...Object.keys(PEOPLE), ...items.flatMap((x) => x.people).filter((n) => n && n !== 'Former member')])]
    return names.map((name) => ({ name, role: PEOPLE[name] || members.find((m) => m.full_name === name)?.role_title || '' }))
  }, [PEOPLE, members, items])
}

export function WorkLoad() {
  const { go } = useStore()
  const items = useItems(false, true)
  const team = useTeam(items)
  const rows = team.map((p) => {
    const m = items.filter((x) => x.people.includes(p.name) && !x.dropped), timed = m.filter((x) => x.done && x.end)
    return { ...p, open: m.filter((x) => x.open).length, done: m.filter((x) => x.done).length, late: m.filter((x) => x.late).length, avg: timed.length ? timed.reduce((a, x) => a + x.total, 0) / timed.length : null }
  }).sort((a, b) => b.open - a.open || a.name.localeCompare(b.name))
  return (
    <div className="tb tb-people">
      {rows.map((p) => (
        <button key={p.name} type="button" className="tb-p" onClick={() => go('tasks', { fPerson: p.name }, false)}>
          <b>{p.name}</b><small>{p.role && p.role !== p.name ? p.role : p.role ? '' : 'Role not set'}</small>
          <span className="tb-two"><span><strong>{p.open}</strong>open</span><span><strong>{p.done}</strong>done</span></span>
          <small>Average time to finish: <b>{p.avg === null ? '–' : dur(p.avg)}</b></small>
          {p.late > 0 && <small className="tb-late">{p.late} overdue</small>}
        </button>
      ))}
      {!rows.length && <p className="tb-none">No team members yet.</p>}
    </div>
  )
}

type Mode = 'week' | 'month'
interface Range { a: number; b: number; name: string }
function rangeOf(mode: Mode, off: number): Range {
  const n = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let a: Date, b: Date
  if (mode === 'week') { a = new Date(n); a.setDate(a.getDate() - ((a.getDay() + 6) % 7) + 7 * off); b = new Date(a); b.setDate(b.getDate() + 7) }
  else { a = new Date(n.getFullYear(), n.getMonth() + off, 1); b = new Date(a.getFullYear(), a.getMonth() + 1, 1) }
  const d = (x: Date) => x.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  const last = new Date(b.getTime() - 1)
  return { a: +a, b: +b, name: mode === 'week' ? d(a) + ' - ' + d(last) + ' ' + last.getFullYear() : a.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) }
}
/** Day offset from today of a moment. */
const dayOf = (ms: number) => isoToOff(new Date(ms).toLocaleDateString('en-CA'))
const count = (n: number, w: string) => n + ' ' + w + (n === 1 ? '' : 's')

function statsOf(items: Item[], person: string, R: Range) {
  const done: Array<{ x: Item; ok: boolean }> = [], open: Array<{ x: Item; age: number; late: boolean }> = []
  for (const x of items) {
    if (!x.people.includes(person) || x.dropped || x.from >= R.b || (x.done && !x.end) || (x.end && x.end < R.a)) continue
    if (x.end && x.end < R.b) done.push({ x, ok: x.due === null || dayOf(x.end) <= x.due })
    else { const cut = Math.min(Date.now(), R.b - 1); open.push({ x, age: Math.min(cut, x.end ?? cut) - x.from, late: x.due !== null && x.due < dayOf(cut) }) }
  }
  open.sort((p, q) => Number(q.late) - Number(p.late) || q.age - p.age)
  const ok = done.filter((d) => d.ok).length, late = done.length - ok, over = open.filter((o) => o.late).length
  const judged = done.length + over, rate = judged ? Math.round(ok / judged * 100) : null
  const avg = done.length ? done.reduce((s, d) => s + d.x.total, 0) / done.length : null
  const none = !done.length && !open.length
  const verdict = none ? 'No tasks' : rate === null ? 'In progress' : rate >= 80 ? 'On track' : rate >= 50 ? 'Needs follow-up' : 'At risk'
  const text = none ? 'No tasks in this period.' : 'Finished ' + count(done.length, 'task') + (done.length ? ', ' + ok + ' on time' + (late ? ' and ' + late + ' late' : '') : '') + '. '
    + count(open.length, 'task') + ' still open' + (over ? ', ' + over + ' past the due date' : '') + '.' + (avg !== null ? ' Average time to finish: ' + dur(avg) + '.' : '')
  return { done, open, ok, over, rate, avg, verdict, text }
}
type Stats = ReturnType<typeof statsOf>
const why = (o: Stats['open'][number]) => [o.x.due === null ? 'no due date' : (o.late ? 'past due ' : 'due ') + fmt(o.x.due), labelText(o.x.label) || o.x.status, o.x.comment ? 'note: "' + o.x.comment.replace(/\s+/g, ' ').slice(0, 140) + '"' : 'no reason noted'].join(', ')

type Line = ['h' | 'h2' | 'p' | 'li', string]
interface Report { name: string; s: Stats; lines: Line[] }
function reportOf(p: { name: string; role: string }, s: Stats, R: Range): Report {
  const cl = (x: Item) => x.title + ' (' + (x.client || 'No client') + ')'
  return { name: p.name, s, lines: [
    ['h', p.name + (p.role && p.role !== p.name ? ' - ' + p.role : '')], ['p', R.name + ' | ' + s.verdict], ['p', s.text], ['p', 'On-time score: ' + (s.rate === null ? '-' : s.rate + '%')],
    ['h2', 'Finished'], ...(s.done.length ? s.done.map((d): Line => ['li', cl(d.x) + ': ' + (d.ok ? 'on time' : 'late') + ', took ' + dur(d.x.total)]) : [['li', 'Nothing finished'] as Line]),
    ['h2', 'Still open and why'], ...(s.open.length ? s.open.map((o): Line => ['li', cl(o.x) + ': open ' + dur(o.age) + ', ' + why(o)]) : [['li', 'Nothing open'] as Line]),
  ] }
}

/** The standard PDF fonts only know Latin-1: swap the few other characters we use, drop the rest. */
const latin = (s: string) => s.replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/₹/g, 'Rs ').replace(/…/g, '...').replace(/\s+/g, ' ').replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
async function makePdf(list: Report[], file: string) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  const F = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold)
  const W = 595, H = 842, M = 40
  let page = doc.addPage([W, H]), y = 0
  const head = () => {
    page.drawRectangle({ x: 0, y: H - 52, width: W, height: 52, color: rgb(0, 0, 0) })
    page.drawText('SHAFFEDITS  |  Performance report', { x: M, y: H - 32, size: 13, font: B, color: rgb(0.68, 1, 0) })
    y = H - 84
  }
  list.forEach((r, n) => {
    if (n) page = doc.addPage([W, H])
    head()
    for (const [k, v] of r.lines) {
      const f = k === 'h' || k === 'h2' ? B : F, z = k === 'h' ? 16 : k === 'h2' ? 12 : 10, lh = z * 1.45, x = k === 'li' ? M + 12 : M
      if (k === 'h2') y -= 8
      const rows: string[] = []
      let l = ''
      for (let w of latin(v).split(' ')) {
        while (f.widthOfTextAtSize(w, z) > W - M - x) { let i = w.length; while (i > 1 && f.widthOfTextAtSize(w.slice(0, i), z) > W - M - x) i--; if (l) { rows.push(l); l = '' } rows.push(w.slice(0, i)); w = w.slice(i) }
        const t = l ? l + ' ' + w : w
        if (f.widthOfTextAtSize(t, z) > W - M - x) { rows.push(l); l = w } else l = t
      }
      rows.push(l)
      rows.forEach((t, i) => {
        if (y < 48) { page = doc.addPage([W, H]); head() }
        if (k === 'li' && !i) page.drawText('-', { x: M, y, size: z, font: f })
        page.drawText(t, { x, y, size: z, font: f, color: rgb(0.07, 0.07, 0.07) })
        y -= lh
      })
    }
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([await doc.save() as BlobPart], { type: 'application/pdf' }))
  a.download = file
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}

export default function Performance() {
  const items = useItems(false, true)
  const team = useTeam(items)
  const [mode, setMode] = useState<Mode>('week')
  const [off, setOff] = useState(0)
  const [who, setWho] = useState('')
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const R = rangeOf(mode, off)
  const rows = team.map((p) => ({ p, s: statsOf(items, p.name, R) })).sort((x, y) => y.s.ok - x.s.ok || (y.s.rate ?? -1) - (x.s.rate ?? -1) || x.p.name.localeCompare(y.p.name))
  const at = rows.findIndex((r) => r.p.name === who)
  const cur = at >= 0 ? rows[at] : null
  const picked = (cur ? [cur] : rows).map((r) => reportOf(r.p, r.s, R))
  const look = (name: string) => { setWho(name); setPreview(false); window.scrollTo(0, 0) }
  const step = (d: number) => look(rows[(at + d + rows.length) % rows.length].p.name)

  async function pdf() {
    setBusy(true)
    try { await makePdf(picked, 'Performance ' + (cur ? cur.p.name.replace(/[^\w -]/g, '') : 'Team') + ' ' + iso(dayOf(R.a)) + '.pdf'); toast('PDF saved. Attach it in WhatsApp or email to share.') }
    catch { toast('The PDF was not saved. Please try again.') } finally { setBusy(false) }
  }
  async function share() {
    const t = picked.map((r) => r.name + ' (' + R.name + '): ' + r.s.verdict + '. ' + r.s.text).join('\n\n')
    try { await navigator.clipboard.writeText(t); toast('Summary copied. Paste it into any chat.') } catch { toast('Copying is not allowed here. Download the PDF instead.') }
  }

  return (
    <div className="tb tb-perf">
      <div className="tb-row">
        <div className="tb-modes" role="group" aria-label="Period">
          {(['week', 'month'] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setOff(0); setPreview(false) }}>{m === 'week' ? 'Weekly' : 'Monthly'}</button>)}
        </div>
        <div className="tb-nav"><button type="button" aria-label="Previous period" onClick={() => setOff(off - 1)}>‹</button><b>{R.name}</b><button type="button" aria-label="Next period" disabled={off >= 0} onClick={() => setOff(off + 1)}>›</button></div>
      </div>
      {cur ? <>
        <div className="tb-nav wide"><button type="button" aria-label="Previous person" onClick={() => step(-1)}>‹</button><button type="button" onClick={() => look('')}>All members</button><button type="button" aria-label="Next person" onClick={() => step(1)}>›</button></div>
        <section className="tb-p one">
          <span className="tb-ph"><span><b>{cur.p.name}</b><small>{cur.p.role || 'Role not set'}</small></span><span className="tb-time">{cur.s.verdict}</span></span>
          <span className="tb-stats"><span><b>{cur.s.done.length}</b>Finished</span><span><b>{cur.s.rate === null ? '–' : cur.s.rate + '%'}</b>On time</span><span><b>{cur.s.avg === null ? '–' : dur(cur.s.avg)}</b>Avg. time</span></span>
          <p>{cur.s.text}</p>
          <h3>Still open and why</h3>
          {cur.s.open.map((o) => <div className="tb-why" key={o.x.key}><b>{o.x.title}</b>{o.x.client || 'No client'} · open {dur(o.age)}<br />{why(o)}</div>)}
          {!cur.s.open.length && <div className="tb-why">Nothing open.</div>}
        </section>
      </> : <div className="tb-people">
        {rows.map(({ p, s }) => (
          <button key={p.name} type="button" className="tb-p" onClick={() => look(p.name)}>
            <span className="tb-ph"><span><b>{p.name}</b><small>{p.role && p.role !== p.name ? p.role : p.role ? '' : 'Role not set'}</small></span><span className="tb-time">{s.verdict}</span></span>
            <small>{s.done.length} finished · {s.ok} on time · {s.open.length} open · {s.over} overdue ›</small>
          </button>
        ))}
      </div>}
      <div className="tb-row"><button type="button" className="btn" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? 'Hide preview' : cur ? 'Preview PDF' : 'Preview team report'}</button></div>
      {preview && <>
        <div className="tb-paper"><div className="tb-brand">SHAFFEDITS · Performance report</div>
          {picked.map((r) => <article key={r.name}>{r.lines.map(([k, v], i) => <div key={i} className={'r-' + k}>{k === 'li' ? '• ' : ''}{v}</div>)}</article>)}</div>
        <div className="tb-row"><button type="button" className="btn" disabled={busy} onClick={pdf}>{busy ? 'Making the PDF…' : 'Download PDF'}</button><button type="button" className="btn ghost" onClick={share}>Copy summary to share</button></div>
      </>}
    </div>
  )
}
