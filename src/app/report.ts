// Simple PDF report (tables of text) for Overview > Planner > Export. pdf-lib loads only when someone exports.

export interface ReportSection { head: string; cols: string[]; rows: Array<Array<string | number>> }

/** The standard PDF fonts only know Latin-1: swap the few other characters we use, drop the rest. */
const latin = (s: string) => s.replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/→/g, '>').replace(/₹/g, 'Rs ').replace(/…/g, '...').replace(/[^\x20-\x7E\xA0-\xFF]/g, '')

export async function downloadPdf(file: string, title: string, subtitle: string, sections: ReportSection[]) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib')
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const W = 595, H = 842, M = 40, LINE = 15
  let page = doc.addPage([W, H])
  let y = H - M
  const room = (h: number) => { if (y - h < M) { page = doc.addPage([W, H]); y = H - M } }
  const fit = (s: string, f: typeof font, size: number, w: number) => {
    let t = latin(s)
    if (f.widthOfTextAtSize(t, size) <= w) return t
    while (t.length > 1 && f.widthOfTextAtSize(t + '...', size) > w) t = t.slice(0, -1)
    return t + '...'
  }
  page.drawText(fit(title, bold, 18, W - 2 * M), { x: M, y: y - 18, size: 18, font: bold })
  y -= 26
  page.drawText(fit(subtitle, font, 10, W - 2 * M), { x: M, y: y - 10, size: 10, font, color: rgb(0.35, 0.35, 0.4) })
  y -= 28
  for (const s of sections) {
    room(LINE * 3)
    page.drawText(fit(s.head, bold, 13, W - 2 * M), { x: M, y: y - 13, size: 13, font: bold })
    y -= 22
    const cw = (W - 2 * M) / Math.max(1, s.cols.length)
    const row = (cells: Array<string | number>, f: typeof font, shade: boolean) => {
      room(LINE)
      if (shade) page.drawRectangle({ x: M - 4, y: y - LINE + 3, width: W - 2 * M + 8, height: LINE, color: rgb(0.94, 0.95, 0.97) })
      cells.forEach((c, i) => page.drawText(fit(String(c ?? ''), f, 9, cw - 6), { x: M + i * cw, y: y - 9, size: 9, font: f }))
      y -= LINE
    }
    row(s.cols, bold, true)
    if (!s.rows.length) row(['Nothing here.'], font, false)
    s.rows.forEach((r) => row(r, font, false))
    y -= 12
  }
  const bytes = await doc.save()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  a.download = file
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 60000)
}
