// "Download Calendar PDF": draws the saved calendar onto A4 pages and wraps them in a PDF file.
// Pages are drawn on a canvas so any language, symbol or emoji comes out as it does on screen.
import { dayLabel, monthName, monthNos, isPlanned, type CalItem, type SharedCalendar } from './calendar'

const W = 595, H = 842 // A4 in PDF points
const SCALE = 2.5 // 180 dpi
/** Pixel size each page image must have for pagesToPdf. */
export const PDF_PX = { w: Math.round(W * SCALE), h: Math.round(H * SCALE) }
const M = 36 // page margin
const COL = (W - M * 2) / 4
const PAD = 8
const BOTTOM = H - M
const LIME = '#aeff00', LINE = '#2c2c2c', MUTED = '#9a9a9a'
const DISPLAY = 'Sora, system-ui, sans-serif'
const BODY = '"DM Sans", system-ui, sans-serif'

interface Line { text: string; font: string; color: string; h: number }

function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, font: string, color: string) {
  g.font = font
  g.fillStyle = color
  g.fillText(text, x, y)
}

function rule(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  g.strokeStyle = LINE
  g.lineWidth = 0.7
  g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke()
}

/** Break text to the column width; words longer than a line are cut. */
function wrap(g: CanvasRenderingContext2D, text: string, font: string, color: string, h: number): Line[] {
  g.font = font
  const max = COL - PAD * 2
  const out: Line[] = []
  for (const para of text.split('\n')) {
    let line = ''
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? line + ' ' + word : word
      if (g.measureText(next).width <= max) { line = next; continue }
      if (line) out.push({ text: line, font, color, h })
      line = ''
      for (const ch of Array.from(word)) {
        if (g.measureText(line + ch).width > max) { out.push({ text: line, font, color, h }); line = '' }
        line += ch
      }
    }
    if (line) out.push({ text: line, font, color, h })
  }
  return out
}

function cellLines(g: CanvasRenderingContext2D, it: CalItem): Line[] {
  const out = wrap(g, it.content_type.toUpperCase(), `500 7.5px ${BODY}`, MUTED, 11)
  if (it.title) out.push(...wrap(g, it.title, `700 10px ${BODY}`, '#fff', 13))
  if (it.post_date) out.push(...wrap(g, dayLabel(it.post_date), `500 9px ${BODY}`, LIME, 12))
  if (it.caption) out.push(...wrap(g, it.caption, `400 8.5px ${BODY}`, '#e6e6e6', 11))
  if (it.notes) out.push(...wrap(g, it.notes, `400 8.5px ${BODY}`, '#c4c4c4', 11))
  out.push(...wrap(g, it.status, `500 7.5px ${BODY}`, MUTED, 11))
  return out
}

function newPage(client: string) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(W * SCALE)
  canvas.height = Math.round(H * SCALE)
  const g = canvas.getContext('2d')!
  g.scale(SCALE, SCALE)
  g.textBaseline = 'top'
  g.fillStyle = '#000'
  g.fillRect(0, 0, W, H)
  write(g, 'SHAFF EDITS', M, M - 8, `500 8px ${BODY}`, MUTED)
  g.textAlign = 'right'
  write(g, client.toUpperCase().slice(0, 60), W - M, M - 8, `500 8px ${BODY}`, MUTED)
  g.textAlign = 'left'
  return { canvas, g }
}

/** The big heading from the proposal; returns where the table can start. */
function heading(g: CanvasRenderingContext2D, months: number) {
  write(g, 'Calendar', M - 3, 52, `700 78px ${DISPLAY}`, '#fff')
  write(g, '.', M - 3 + g.measureText('Calendar').width, 52, `700 78px ${DISPLAY}`, LIME)
  write(g, 'A steady schedule that keeps your brand in sight.', M, 142, `400 13px ${BODY}`, '#fff')
  // The text sits after the big number, which is wider for x12 than for x3.
  g.font = `700 36px ${DISPLAY}`
  const tx = M + 14 + Math.max(52, g.measureText('x' + months).width) + 14
  g.fillStyle = LIME
  g.fillRect(M, 170, tx - M + 190, 58)
  write(g, 'x' + months, M + 14, 178, `700 36px ${DISPLAY}`, '#000')
  write(g, 'SAME WEEKLY PLAN REPEATS', tx, 187, `500 9.5px ${BODY}`, '#000')
  write(g, months === 1 ? 'EVERY WEEK, FOR THE MONTH' : `EVERY WEEK, FOR ALL ${months} MONTHS`, tx, 200, `500 9.5px ${BODY}`, '#000')
  return 252
}

/** Month name and the W1 to W4 header; returns the y of the first post row. */
function tableHead(g: CanvasRenderingContext2D, label: string, y: number) {
  write(g, label.toUpperCase(), M, y, `700 9px ${BODY}`, MUTED)
  y += 18
  rule(g, M, y, W - M, y)
  for (let w = 0; w < 4; w++) write(g, 'W' + (w + 1), M + w * COL + PAD, y + 8, `700 24px ${DISPLAY}`, LIME)
  for (let w = 1; w < 4; w++) rule(g, M + w * COL, y, M + w * COL, y + 42)
  rule(g, M, y + 42, W - M, y + 42)
  return y + 42
}

/** One or more A4 pages per month (long descriptions carry over to the next page). */
export async function drawCalendarPages(data: SharedCalendar): Promise<string[]> {
  await Promise.all(['400 10px "DM Sans"', '500 10px "DM Sans"', '700 10px "DM Sans"', '700 20px Sora']
    .map((f) => document.fonts.load(f).catch(() => [])))
  const pages: string[] = []
  // Each finished page is kept as a JPEG and its canvas freed, so phones don't run out of memory.
  const finish = (c: HTMLCanvasElement) => { pages.push(c.toDataURL('image/jpeg', 0.93)); c.width = c.height = 0 }
  for (const month of monthNos(data.months)) {
    const label = monthName(data.start_month, month)
    let { canvas, g } = newPage(data.client_name)
    let top = tableHead(g, label, heading(g, data.months || 3))
    let y = top
    const nextPage = () => {
      finish(canvas)
      ;({ canvas, g } = newPage(data.client_name))
      top = y = tableHead(g, label + ' (continued)', M + 14)
    }
    // Row n holds the n-th post of each week (weeks can have 1 to 10 posts).
    const weeks = [1, 2, 3, 4].map((w) => data.items.filter((i) => i.month_no === month && i.week_no === w && isPlanned(i)).sort((a, b) => a.slot - b.slot))
    const rowCount = Math.max(0, ...weeks.map((w) => w.length))
    if (!rowCount) write(g, 'To be planned', M + PAD, y + PAD, `400 9px ${BODY}`, MUTED)
    for (let row = 0; row < rowCount; row++) {
      let cells = weeks.map((week) => (week[row] ? cellLines(g, week[row]) : []))
      const tall = (c: Line[]) => c.reduce((s, l) => s + l.h, PAD * 2)
      // Keep a row whole when it fits on a page of its own.
      const need = Math.max(54, ...cells.map(tall))
      if (y + need > BOTTOM && y > top && need <= BOTTOM - M - 74) nextPage()
      do {
        if (BOTTOM - y < 54) nextPage()
        const room = BOTTOM - y - PAD * 2
        let used = 0
        const rest = cells.map((lines, w) => {
          let h = 0, n = 0
          while (n < lines.length && h + lines[n].h <= room) h += lines[n++].h
          let ty = y + PAD
          for (const l of lines.slice(0, n)) { write(g, l.text, M + w * COL + PAD, ty, l.font, l.color); ty += l.h }
          used = Math.max(used, h)
          return lines.slice(n)
        })
        const height = Math.min(BOTTOM - y, Math.max(54, used + PAD * 2))
        for (let w = 1; w < 4; w++) rule(g, M + w * COL, y, M + w * COL, y + height)
        rule(g, M, y + height, W - M, y + height)
        y += height
        cells = rest
        if (cells.some((c) => c.length)) nextPage()
      } while (cells.some((c) => c.length))
    }
    finish(canvas)
  }
  return pages
}

/** A minimal PDF: each page is one full-size JPEG. */
export function pagesToPdf(pages: string[]): Blob {
  const enc = new TextEncoder()
  const parts: Uint8Array<ArrayBuffer>[] = []
  const offsets: number[] = []
  let size = 0
  const push = (x: string | Uint8Array<ArrayBuffer>) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length }
  const obj = (n: number, body: string, stream?: Uint8Array<ArrayBuffer>) => {
    offsets[n] = size
    push(`${n} 0 obj\n${body}\n`)
    if (stream) { push('stream\n'); push(stream); push('\nendstream\n') }
    push('endobj\n')
  }
  push('%PDF-1.4\n')
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`)
  pages.forEach((url, i) => {
    const page = 3 + i * 3
    const draw = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`)
    const jpg = Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0))
    obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${page + 2} 0 R >> >> /Contents ${page + 1} 0 R >>`)
    obj(page + 1, `<< /Length ${draw.length} >>`, draw)
    obj(page + 2, `<< /Type /XObject /Subtype /Image /Width ${Math.round(W * SCALE)} /Height ${Math.round(H * SCALE)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg)
  })
  const xref = size
  const count = 3 + pages.length * 3
  push(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let n = 1; n < count; n++) push(String(offsets[n]).padStart(10, '0') + ' 00000 n \n')
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)
  return new Blob(parts, { type: 'application/pdf' })
}

export function savePdf(blob: Blob, client: string) {
  const name = client.replace(/[^\p{L}\p{M}\p{N} _-]+/gu, '').trim() || 'Client'
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name + ' Content Calendar.pdf'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
