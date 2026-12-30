// Downloads for one month on the Salary page: PDF (Shaff Edits colours), CSV and ODS (OpenDocument spreadsheet).
// Loaded only when someone downloads.
import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib'
import { LOGO_URL } from '../docs/engine'
import regularUrl from '../docs/fonts/DMSans-Regular.ttf?url'
import boldUrl from '../docs/fonts/DMSans-Bold.ttf?url'
import { downloadCsv, inr } from './charts'
import { byCategory, history, monthLabel, split, sum, totals, type Entry } from './salaryData'

const fileName = (month: string, ext: string) => 'shaff-edits-money-' + month.slice(0, 7) + '.' + ext
const dayText = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const status = (e: Entry) => (e.paid_on ? (e.kind === 'income' ? 'Received ' : 'Paid ') + dayText(e.paid_on) : e.kind === 'income' ? 'To receive' : 'To pay')
const money = (n: number) => (n < 0 ? '-' : '') + inr(Math.abs(n))
const profitWord = (n: number) => (n < 0 ? 'Loss' : 'Profit')

function save(name: string, data: Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type }))
  const a = document.createElement('a')
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// ---------------------------------------------------------------- CSV

export function toCsv(entries: Entry[], month: string) {
  const { income, pay, other } = split(entries, month), t = totals(entries, month), m = monthLabel(month)
  const rows = (type: string, list: Entry[]) => list.map((e) => [m, type, e.category, e.label, e.amount, status(e), e.notes])
  downloadCsv(fileName(month, 'csv'), ['Month', 'Type', 'Category', 'Name', 'Amount (INR)', 'Status', 'Notes'], [
    ...rows('Income', income), ...rows('Team pay', pay), ...rows('Other expense', other),
    [m, 'Total', '', 'Total income', t.income, '', ''], [m, 'Total', '', 'Total expenses', t.expense, '', ''],
    [m, 'Total', '', profitWord(t.profit), Math.abs(t.profit), '', ''],
  ])
}

// ---------------------------------------------------------------- PDF

const C = { black: rgb(0, 0, 0), white: rgb(1, 1, 1), lime: rgb(174 / 255, 1, 0), blue: rgb(38 / 255, 65 / 255, 1), soft: rgb(242 / 255, 243 / 255, 247 / 255), muted: rgb(91 / 255, 96 / 255, 112 / 255), dim: rgb(158 / 255, 164 / 255, 178 / 255) }
interface Col { t: string; w: number; right?: boolean }

export async function toPdf(entries: Entry[], month: string) {
  const bytes = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error('A file for the PDF could not be loaded.'); return r.arrayBuffer() }
  const [rb, bb, lb] = await Promise.all([bytes(regularUrl), bytes(boldUrl), bytes(LOGO_URL)])
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  doc.setTitle('Income and expenses, ' + monthLabel(month)); doc.setAuthor('Shaff Edits')
  const font = await doc.embedFont(rb, { subset: true }), bold = await doc.embedFont(bb, { subset: true }), logo = await doc.embedPng(lb)
  const W = 595, H = 842, M = 40, IN = W - 2 * M, ROW = 21
  let page: PDFPage = doc.addPage([W, H])
  let y = 0
  const cut = (s: string, f: PDFFont, size: number, w: number) => {
    let t = s.replace(/\s+/g, ' ')
    if (f.widthOfTextAtSize(t, size) <= w) return t
    while (t.length > 1 && f.widthOfTextAtSize(t + '…', size) > w) t = t.slice(0, -1)
    return t + '…'
  }
  const text = (s: string, x: number, at: number, size: number, f = font, color = C.black, w = IN, right = false) => {
    const t = cut(s, f, size, w)
    page.drawText(t, { x: right ? x + w - f.widthOfTextAtSize(t, size) : x, y: at, size, font: f, color })
  }
  const next = () => { page = doc.addPage([W, H]); page.drawRectangle({ x: 0, y: H - 8, width: W, height: 8, color: C.lime }); y = H - 44 }
  const room = (h: number) => { if (y - h < 56) next() }

  // Title band
  page.drawRectangle({ x: 0, y: H - 176, width: W, height: 176, color: C.black })
  page.drawImage(logo, { x: M, y: H - 72, width: 110, height: 110 * logo.height / logo.width })
  text('Confidential', M, H - 58, 9, font, C.dim, IN, true)
  text('Income and expenses', M, H - 112, 25, bold, C.white)
  text(monthLabel(month), M, H - 134, 14, bold, C.lime)
  const t = totals(entries, month)
  const bw = (IN - 20) / 3
  ;[['Income', t.income, C.blue, C.white, t.toReceive ? money(t.toReceive) + ' to receive' : 'All received'],
    ['Expenses', t.expense, C.white, C.black, t.toPay ? money(t.toPay) + ' to pay' : 'All paid'],
    [profitWord(t.profit), Math.abs(t.profit), C.lime, C.black, t.income ? Math.round(Math.abs(t.profit) / t.income * 100) + '% of income' : '']].forEach((b, i) => {
    const [k, n, bg, fg, s] = b as [string, number, typeof C.blue, typeof C.blue, string]
    const x = M + i * (bw + 10), top = H - 152
    page.drawRectangle({ x, y: top - 78, width: bw, height: 78, color: bg, borderColor: C.black, borderWidth: bg === C.white ? 1 : 0 })
    text(k, x + 13, top - 20, 10, font, fg, bw - 26)
    text(money(n), x + 13, top - 45, 20, bold, fg, bw - 26)
    text(n || t.income ? s : '', x + 13, top - 64, 9, font, fg, bw - 26)
  })
  y = H - 262

  const table = (title: string, cols: Col[], rows: string[][], total?: string[]) => {
    // Long names shrink a little before they are cut.
    const size = (c: string, f: PDFFont, w: number) => Math.max(7.5, Math.min(9.5, 9.5 * w / Math.max(1, f.widthOfTextAtSize(c, 9.5))))
    const line = (cells: string[], f: PDFFont, fg: typeof C.black, bg?: typeof C.black) => {
      if (bg) page.drawRectangle({ x: M, y: y - ROW, width: IN, height: ROW, color: bg })
      let x = M
      cells.forEach((c, i) => { const w = cols[i].w * IN - 16; text(c, x + 8, y - 14, size(c, f, w - 0.1), f, fg, w, cols[i].right); x += cols[i].w * IN })
      y -= ROW
    }
    const head = () => line(cols.map((c) => c.t), bold, C.white, C.black)
    room(34 + ROW * 3)
    text(title, M, y - 13, 13.5, bold); y -= 24
    head()
    if (!rows.length) line(['Nothing in this month', ...cols.slice(1).map(() => '')], font, C.muted)
    rows.forEach((r, i) => { if (y - ROW < 56) { next(); head() } line(r, font, C.black, i % 2 ? C.soft : undefined) })
    if (total) { if (y - ROW < 56) next(); line(total, bold, C.black, C.lime) }
    y -= 22
  }
  const cats = byCategory(entries, month)
  table('Where the money went', [{ t: 'Category', w: 0.6 }, { t: 'Share', w: 0.15, right: true }, { t: 'Amount', w: 0.25, right: true }],
    cats.map((c) => [c.k, Math.round(c.v / t.expense * 100) + '%', money(c.v)]), ['Total expenses', '', money(t.expense)])
  const cols: Col[] = [{ t: 'Name', w: 0.36 }, { t: 'Category', w: 0.265 }, { t: 'Status', w: 0.225 }, { t: 'Amount', w: 0.15, right: true }]
  const s = split(entries, month)
  const rows = (l: Entry[]) => l.map((e) => [e.label, e.category, status(e), money(e.amount)])
  table('Income', cols, rows(s.income), ['Total income', '', '', money(t.income)])
  table('Team pay', cols, rows(s.pay), ['Total team pay', '', '', money(sum(s.pay))])
  table('Other expenses', cols, rows(s.other), ['Total other expenses', '', '', money(sum(s.other))])
  table('Month by month', [{ t: 'Month', w: 0.34 }, { t: 'Income', w: 0.22, right: true }, { t: 'Expenses', w: 0.22, right: true }, { t: 'Profit', w: 0.22, right: true }],
    history(entries, month).map((h) => [monthLabel(h.month), money(h.income), money(h.expense), money(h.profit)]))

  const pages = doc.getPages()
  pages.forEach((p, i) => {
    page = p
    p.drawRectangle({ x: M, y: 38, width: IN, height: 0.7, color: C.dim })
    text('Shaff Edits · ' + monthLabel(month), M, 24, 8.5, font, C.muted)
    text('Page ' + (i + 1) + ' of ' + pages.length, M, 24, 8.5, font, C.muted, IN, true)
  })
  save(fileName(month, 'pdf'), await doc.save(), 'application/pdf')
}

// ---------------------------------------------------------------- ODS

const xml = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') // eslint-disable-line no-control-regex

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 })
/** A zip without compression: all an .ods needs. */
function zip(files: Array<[string, string]>): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], dir: Uint8Array[] = []
  let at = 0
  const pack = (f: Array<[number, 2 | 4]>) => { const b = new Uint8Array(f.reduce((n, x) => n + x[1], 0)), v = new DataView(b.buffer); let o = 0; f.forEach(([n, w]) => { if (w === 2) v.setUint16(o, n, true); else v.setUint32(o, n, true); o += w }); return b }
  for (const [name, body] of files) {
    const n = enc.encode(name), d = enc.encode(body)
    let crc = 0xffffffff
    for (const x of d) crc = CRC[(crc ^ x) & 255] ^ (crc >>> 8)
    crc = (crc ^ 0xffffffff) >>> 0
    // version, UTF-8 names, stored, time 0, 1 Jan 1980, checksum, sizes, name length, no extra
    const meta: Array<[number, 2 | 4]> = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [crc, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]]
    parts.push(pack([[0x04034b50, 4], ...meta]), n, d)
    dir.push(pack([[0x02014b50, 4], [20, 2], ...meta, [0, 2], [0, 2], [0, 2], [0, 4], [at, 4]]), n)
    at += 30 + n.length + d.length
  }
  const size = dir.reduce((n, b) => n + b.length, 0)
  const all = [...parts, ...dir, pack([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2]])]
  const out = new Uint8Array(all.reduce((n, b) => n + b.length, 0))
  let o = 0
  all.forEach((b) => { out.set(b, o); o += b.length })
  return out
}

type Cell = string | number
export function odsBytes(entries: Entry[], month: string): Uint8Array {
  const t = totals(entries, month), s = split(entries, month)
  const cell = (c: Cell, st: string) => typeof c === 'number'
    ? `<table:table-cell table:style-name="${st}n" office:value-type="currency" office:currency="INR" office:value="${c}"><text:p>${xml(money(c))}</text:p></table:table-cell>`
    : `<table:table-cell table:style-name="${st}" office:value-type="string"><text:p>${xml(c)}</text:p></table:table-cell>`
  const row = (cells: Cell[], st = 'b') => `<table:table-row>${cells.map((c) => cell(c, st)).join('')}</table:table-row>`
  const sheet = (name: string, widths: string[], rows: string[]) => `<table:table table:name="${name}">${widths.map((w) => `<table:table-column table:style-name="${w}"/>`).join('')}${rows.join('')}</table:table>`
  const list = (name: string, l: Entry[], total: string) => sheet(name, ['cw', 'cw', 'cw', 'cn', 'cw'],
    [row(['Name', 'Category', 'Status', 'Amount', 'Notes'], 'h'), ...l.map((e) => row([e.label, e.category, status(e), e.amount, e.notes])), row([total, '', '', sum(l), ''], 't')])
  const body = [
    sheet('Summary', ['cw', 'cn', 'cn', 'cn'], [
      row(['Shaff Edits: income and expenses', '', '', ''], 'h'), row([monthLabel(month), '', '', ''], 'h'), row(['', '', '', '']),
      row(['Income', t.income]), row(['Expenses', t.expense]), row([profitWord(t.profit), Math.abs(t.profit)], 't'), row(['Still to receive', t.toReceive]), row(['Still to pay', t.toPay]), row(['', '']),
      row(['Expenses by category', 'Amount'], 'h'), ...byCategory(entries, month).map((c) => row([c.k, c.v])), row(['Total expenses', t.expense], 't'), row(['', '']),
      row(['Month by month', 'Income', 'Expenses', 'Profit'], 'h'), ...history(entries, month).map((h) => row([monthLabel(h.month), h.income, h.expense, h.profit])),
    ]),
    list('Income', s.income, 'Total income'), list('Team pay', s.pay, 'Total team pay'), list('Other expenses', s.other, 'Total other expenses'),
  ].join('')
  const style = (n: string, bg: string, fg: string, b: boolean) => ['', 'n'].map((x) => `<style:style style:name="${n + x}" style:family="table-cell"${x ? ' style:data-style-name="inr"' : ''}><style:table-cell-properties${bg ? ` fo:background-color="${bg}"` : ''} fo:padding="0.08cm"/><style:text-properties fo:color="${fg}" style:font-name="DM Sans"${b ? ' fo:font-weight="bold"' : ''}/></style:style>`).join('')
  const col = (n: string, w: string) => `<style:style style:name="${n}" style:family="table-column"><style:table-column-properties style:column-width="${w}"/></style:style>`
  const ns = 'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:number="urn:oasis:names:tc:opendocument:xmlns:datastyle:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"'
  const content = `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${ns} office:version="1.2"><office:font-face-decls><style:font-face style:name="DM Sans" svg:font-family="'DM Sans'"/></office:font-face-decls><office:automatic-styles><number:currency-style style:name="inr"><number:currency-symbol>₹</number:currency-symbol><number:number number:decimal-places="0" number:min-integer-digits="1" number:grouping="true"/></number:currency-style>${col('cw', '6cm')}${col('cn', '3.6cm')}${style('h', '#000000', '#aeff00', true)}${style('b', '', '#0a0a0a', false)}${style('t', '#aeff00', '#000000', true)}</office:automatic-styles><office:body><office:spreadsheet>${body}</office:spreadsheet></office:body></office:document-content>`
  const type = 'application/vnd.oasis.opendocument.spreadsheet'
  return zip([['mimetype', type], ['content.xml', content],
    ['META-INF/manifest.xml', `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="${type}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`]])
}
export const toOds = (entries: Entry[], month: string) => save(fileName(month, 'ods'), odsBytes(entries, month), 'application/vnd.oasis.opendocument.spreadsheet')
