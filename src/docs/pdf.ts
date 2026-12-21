// Writes laid-out pages as a real (vector) PDF: embedded DM Sans / Lora fonts, selectable and searchable text,
// A4 pages exactly as the preview shows them.
import fontkit from '@pdf-lib/fontkit'
import {
  beginText, endText, PDFArray, PDFDocument, PDFNumber, PDFOperator, PDFOperatorNames, popGraphicsState, pushGraphicsState, rgb,
  setCharacterSpacing, setFillingRgbColor, setFontAndSize, setTextMatrix, type PDFFont, type PDFImage,
} from 'pdf-lib'
import { kerning, LOGO_URL, PH, PW, type FontKey, type Fonts, type Page } from './engine'

const rgbOf = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace('#', ''), 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}
const color = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

async function imageBytes(src: string): Promise<{ bytes: Uint8Array; png: boolean }> {
  if (src.startsWith('data:')) {
    const [head, b64] = src.split(',')
    const bin = atob(b64)
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return { bytes, png: head.includes('png') }
  }
  const r = await fetch(src)
  return { bytes: new Uint8Array(await r.arrayBuffer()), png: !/\.jpe?g(\?|$)/i.test(src) }
}

export async function toPdf(fonts: Fonts, pages: Page[], meta: { title: string; subject: string }): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  doc.setTitle(meta.title)
  doc.setSubject(meta.subject)
  doc.setAuthor('Shaff Edits')
  doc.setCreator('Shaff Edits Work Tracker · Documents')
  doc.setProducer('Shaff Edits Work Tracker')

  const used = new Map<FontKey, PDFFont>()
  const font = async (k: FontKey) => {
    let f = used.get(k)
    if (!f) { f = await doc.embedFont(fonts.bytes[k], { subset: true }); used.set(k, f) }
    return f
  }
  const images = new Map<string, PDFImage>()
  const image = async (src: string) => {
    let im = images.get(src)
    if (!im) {
      const { bytes, png } = await imageBytes(src === 'logo' ? LOGO_URL : src)
      im = png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
      images.set(src, im)
    }
    return im
  }

  for (const pg of pages) {
    const page = doc.addPage([PW, PH])
    for (const o of pg.ops) {
      if (o.k === 'r') {
        if (o.round) {
          page.drawEllipse({ x: o.x + o.w / 2, y: PH - o.y - o.h / 2, xScale: o.w / 2, yScale: o.h / 2, color: o.fill ? color(o.fill) : undefined })
        } else {
          page.drawRectangle({
            x: o.x, y: PH - o.y - o.h, width: o.w, height: o.h,
            color: o.fill ? color(o.fill) : undefined,
            borderColor: o.stroke ? color(o.stroke) : undefined, borderWidth: o.stroke ? o.lw || 0.75 : 0,
          })
        }
      } else if (o.k === 'i') {
        const im = await image(o.src)
        const s = Math.min(o.w / im.width, o.h / im.height)
        // left-aligned, sitting on the bottom of its box (signatures sit on the signature line)
        page.drawImage(im, { x: o.x, y: PH - o.y - o.h, width: im.width * s, height: im.height * s })
      } else {
        const f = await font(o.f)
        const name = page.node.newFontDictionary(f.name, f.ref)
        // TJ with the font's kerning, so the text sits exactly where the layout measured it
        const tj = PDFArray.withContext(doc.context)
        const chars = [...o.s]
        const adj = kerning(fonts, o.f, o.s)
        const upm = fonts.fk[o.f].unitsPerEm
        let chunk = ''
        chars.forEach((ch, i) => {
          chunk += ch
          const a = adj ? adj[i] : 0
          if (a && i < chars.length - 1) { tj.push(f.encodeText(chunk)); tj.push(PDFNumber.of(-a * 1000 / upm)); chunk = '' }
        })
        if (chunk) tj.push(f.encodeText(chunk))
        page.pushOperators(
          pushGraphicsState(), beginText(), setFillingRgbColor(...rgbOf(o.c)), setFontAndSize(name, o.z),
          ...(o.ls ? [setCharacterSpacing(o.ls)] : []),
          setTextMatrix(1, 0, 0, 1, o.x, PH - o.y),
          PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [tj]),
          endText(), popGraphicsState(),
        )
      }
    }
  }
  return doc.save()
}

/** Saves bytes as a file download. */
export function saveFile(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}
