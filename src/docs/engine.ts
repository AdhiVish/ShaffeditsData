// Layout engine for HR documents. Turns a document (blocks + values) into A4 pages of simple drawing
// operations (text runs, rectangles, images) measured with the real DM Sans / Lora font files.
// The live preview draws these operations as SVG and the download draws the very same operations with
// pdf-lib, so what you see is exactly what you get. All units are PDF points; y grows downwards.
import fontkit from '@pdf-lib/fontkit'
import regular from './fonts/DMSans-Regular.ttf?url'
import medium from './fonts/DMSans-Medium.ttf?url'
import semibold from './fonts/DMSans-SemiBold.ttf?url'
import bold from './fonts/DMSans-Bold.ttf?url'
import serif from './fonts/Lora-SemiBold.ttf?url'
import logoUrl from './assets/logo-white.png?url'
import { FULL_ROWS, type SalRow } from './money'
import { TOKEN, type Block, type Item, type Resolved, type Sig } from './model'

export const LOGO_URL = logoUrl
export type FontKey = 'r' | 'm' | 'sb' | 'b' | 'serif'
export const FONT_URLS: Record<FontKey, string> = { r: regular, m: medium, sb: semibold, b: bold, serif }
/** CSS font-family names the preview registers for each font file. */
export const FONT_FAMILY: Record<FontKey, string> = { r: 'SEDoc R', m: 'SEDoc M', sb: 'SEDoc SB', b: 'SEDoc B', serif: 'SEDoc Serif' }

// ---------------------------------------------------------------- page geometry (from the original PDFs)

export const PW = 595.28
export const PH = 841.89
const L = 62.2
const R = 538.5
const W = R - L
const IND = 86.6
const TOP = 127
const BOTTOM = 772
export const COL = {
  ink: '#111111', black: '#000000', grey: '#6b6b76', label: '#8a8a94', lime: '#aeff00', rule: '#dcdce2',
  row: '#e6e6eb', sec: '#f2f2f2', secText: '#55555f', white: '#ffffff',
}

// ---------------------------------------------------------------- fonts

interface FkRun { glyphs: Array<{ advanceWidth: number }>; positions: Array<{ xAdvance: number }> }
interface FkFont { unitsPerEm: number; layout(s: string, features?: Record<string, boolean>): FkRun }
/** Kerning on, ligatures off: one glyph per character, so the PDF can carry the same spacing as the preview. */
const FEATURES = { kern: true, liga: false, clig: false, dlig: false, rlig: false, calt: false }
const kernCache = new Map<string, number[] | null>()
/** Per-character kerning adjustments (font units) for a run, or null when there is none. */
export function kerning(fonts: Fonts, f: FontKey, s: string): number[] | null {
  const key = f + '\u0000' + s
  if (kernCache.has(key)) return kernCache.get(key)!
  const r = fonts.fk[f].layout(s, FEATURES)
  let out: number[] | null = null
  if (r.glyphs.length === [...s].length) {
    const adj = r.positions.map((p, i) => p.xAdvance - r.glyphs[i].advanceWidth)
    if (adj.some((a) => a !== 0)) out = adj
  }
  if (kernCache.size > 20000) kernCache.clear()
  kernCache.set(key, out)
  return out
}
export interface Fonts { bytes: Record<FontKey, ArrayBuffer>; fk: Record<FontKey, FkFont> }

let loading: Promise<Fonts> | null = null
export function loadFonts(): Promise<Fonts> {
  if (!loading) {
    loading = (async () => {
      const keys = Object.keys(FONT_URLS) as FontKey[]
      const bufs = await Promise.all(keys.map((k) => fetch(FONT_URLS[k]).then((r) => { if (!r.ok) throw new Error('Font did not load'); return r.arrayBuffer() })))
      const bytes = {} as Record<FontKey, ArrayBuffer>
      const fk = {} as Record<FontKey, FkFont>
      keys.forEach((k, i) => { bytes[k] = bufs[i]; fk[k] = (fontkit as unknown as { create(b: Uint8Array): FkFont }).create(new Uint8Array(bufs[i])) })
      return { bytes, fk }
    })()
    loading.catch(() => { loading = null })
  }
  return loading
}

/** Width of a run in points; letter spacing is added after every glyph, as the PDF's Tc operator does. */
function makeMeasure(fonts: Fonts) {
  const cache = new Map<string, [number, number]>()
  return (f: FontKey, s: string, z: number, ls = 0) => {
    const key = f + '\u0000' + s
    let v = cache.get(key)
    if (!v) {
      const font = fonts.fk[f]
      const r = font.layout(s, FEATURES)
      v = [r.positions.reduce((a, x) => a + x.xAdvance, 0) / font.unitsPerEm, r.glyphs.length]
      cache.set(key, v)
    }
    return v[0] * z + ls * v[1]
  }
}
type Measure = ReturnType<typeof makeMeasure>

// ---------------------------------------------------------------- operations

export type Op =
  | { k: 't'; x: number; y: number; s: string; f: FontKey; z: number; c: string; ls?: number; w: number; field?: string; hl?: boolean }
  | { k: 'r'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; lw?: number; round?: boolean }
  | { k: 'i'; x: number; y: number; w: number; h: number; src: string }

export interface Page { ops: Op[] }

export interface Company {
  email: string; website: string; phone: string; addr1: string; addr2: string
  regOffice: string; gstin: string
  /** Company name in the footer and the small line under the logo. */
  name: string; tagline: string
  /** Logo picture (data URL); '' = the white Shaff Edits logo. logoSize: percent of the usual size. */
  logo: string; logoSize: number
  /** Colours, as #rrggbb. */
  headBg: string; headText: string; headLabel: string; headTag: string; bar1: string; bar2: string
  footBg: string; footLine: string; footName: string; footText: string; footPage: string; mark1: string; mark2: string
  title: string; accent: string; tableHead: string; tableTotal: string
}
/** Company details and look; a document can change any part for itself (DocData.look). */
export const LOOK_COLORS: Array<[string, Array<[keyof Company, string]>]> = [
  ['Header colours', [['headBg', 'Background'], ['headText', 'Contact text'], ['headLabel', 'Contact labels'], ['headTag', 'Line under the logo'], ['bar1', 'Stripe, left'], ['bar2', 'Stripe, right']]],
  ['Footer colours', [['footBg', 'Background'], ['footLine', 'Line'], ['footName', 'Company and document name'], ['footText', 'Small text'], ['footPage', 'Page number'], ['mark1', 'Mark, left'], ['mark2', 'Mark, right']]],
  ['Page colours', [['title', 'Title'], ['accent', 'Labels, numbers and bullets'], ['tableHead', 'Table heading'], ['tableTotal', 'Table totals']]],
]
export const DEFAULT_COMPANY: Company = {
  email: 'hi@shaffedits.com', website: 'www.shaffedits.com', phone: '+91 88077 05502',
  addr1: 'Old No.22, New No.47, Second Floor,', addr2: 'S.P.S Second Street, Royapettah, Chennai, Tamil Nadu – 600014',
  regOffice: 'Registered office: Chennai, Tamil Nadu – 600014', gstin: 'GSTIN: 33FNDPM1032H1ZF',
  name: 'SHAFF EDITS', tagline: 'CREATIVE AGENCY', logo: '', logoSize: 100,
  headBg: '#000000', headText: '#e6e6e6', headLabel: '#aeff00', headTag: '#b5b5b5', bar1: '#aeff00', bar2: '#2641ff',
  footBg: '#ffffff', footLine: '#000000', footName: '#000000', footText: '#555555', footPage: '#2641ff', mark1: '#aeff00', mark2: '#2641ff',
  title: '#000000', accent: '#2641ff', tableHead: '#000000', tableTotal: '#eeffc7',
}

export interface LayoutInput {
  blocks: Block[]
  r: Resolved
  footer: string
  company: Company
  /** Signature images (PNG/JPEG data URLs) for the company and employee lines. */
  sigs: { company?: string; employee?: string }
  /** Schedule rows typed by the user, by block index. */
}

interface Ctx { m: Measure; r: Resolved; sigs: LayoutInput['sigs']; co: Company }

// ---------------------------------------------------------------- rich text

interface Frag { s: string; f: FontKey; c: string; hl: boolean; field?: string; w: number }
interface Word { frags: Frag[]; w: number }
interface Style { f: FontKey; z: number; c: string }

const boldOf = (f: FontKey): FontKey => (f === 'r' || f === 'm' || f === 'sb' ? 'b' : f)
const pad = (z: number) => z * 0.4
/** Space outside a placeholder highlight, as in the originals. */
const margin = (z: number) => z * 0.03

/** Splits marked-up text into words of styled fragments. Empty fields become one highlighted, unbreakable placeholder. */
function words(ctx: Ctx, src: string, st: Style): Word[] {
  const out: Word[] = []
  let cur: Word | null = null
  let isBold = false
  const font = () => (isBold ? boldOf(st.f) : st.f)
  const push = (fr: Frag) => { if (!cur) { cur = { frags: [], w: 0 }; out.push(cur) } cur.frags.push(fr); cur.w += fr.w }
  const text = (s: string, field?: string) => {
    for (const part of s.split(/(\s+)/)) {
      if (!part) continue
      if (/^\s+$/.test(part)) { cur = null; continue }
      const f = font()
      push({ s: part, f, c: st.c, hl: false, field, w: ctx.m(f, part, st.z) })
    }
  }
  let last = 0
  for (const mt of src.matchAll(TOKEN)) {
    text(src.slice(last, mt.index))
    last = (mt.index || 0) + mt[0].length
    if (mt[0] === '**') { isBold = !isBold; continue }
    const key = mt[1], fmt = mt[2], label = mt[3]
    const val = ctx.r.get(key, fmt)
    if (val) text(val, key)
    else {
      const s = '[' + (label || ctx.r.ph(key, fmt)) + ']'
      const f = font()
      push({ s, f, c: COL.black, hl: true, field: key, w: ctx.m(f, s, st.z) + 2 * pad(st.z) + 2 * margin(st.z) })
    }
  }
  text(src.slice(last))
  return out
}

/** Breaks words into lines no wider than maxW (very long words are cut). */
function lines(ctx: Ctx, ws: Word[], maxW: number, st: Style): Word[][] {
  const sp = ctx.m(st.f, ' ', st.z)
  const res: Word[][] = []
  let line: Word[] = []
  let lw = 0
  for (let w of ws) {
    while (w.w > maxW && w.frags.length === 1 && !w.frags[0].hl && w.frags[0].s.length > 1) {
      // cut an over-long word (e.g. a long email address) at the last character that fits
      const fr = w.frags[0]
      let n = fr.s.length - 1
      while (n > 1 && ctx.m(fr.f, fr.s.slice(0, n), st.z) > maxW - (line.length ? lw + sp : 0)) n--
      const a: Frag = { ...fr, s: fr.s.slice(0, n), w: ctx.m(fr.f, fr.s.slice(0, n), st.z) }
      if (line.length && lw + sp + a.w > maxW) { res.push(line); line = []; lw = 0; continue }
      line.push({ frags: [a], w: a.w }); lw += (line.length > 1 ? sp : 0) + a.w
      res.push(line); line = []; lw = 0
      const rest = fr.s.slice(n)
      w = { frags: [{ ...fr, s: rest, w: ctx.m(fr.f, rest, st.z) }], w: ctx.m(fr.f, rest, st.z) }
    }
    const add = (line.length ? sp : 0) + w.w
    if (line.length && lw + add > maxW) { res.push(line); line = [w]; lw = w.w } else { line.push(w); lw += add }
  }
  if (line.length) res.push(line)
  return res
}

/** Drawing operations for one line of words, baseline at y. */
function drawLine(ctx: Ctx, ln: Word[], x0: number, y: number, maxW: number, st: Style, justify: boolean, align: 'left' | 'right' = 'left'): Op[] {
  const sp = ctx.m(st.f, ' ', st.z)
  const natural = ln.reduce((a, w) => a + w.w, 0) + sp * Math.max(0, ln.length - 1)
  const gap = justify && ln.length > 1 ? sp + (maxW - natural) / (ln.length - 1) : sp
  let x = align === 'right' ? x0 + maxW - natural : x0
  const ops: Op[] = []
  let run: Extract<Op, { k: 't' }> | null = null
  ln.forEach((w, wi) => {
    w.frags.forEach((fr) => {
      if (fr.hl) {
        const p = pad(st.z), m = margin(st.z)
        ops.push({ k: 'r', x: x + m, y: y - st.z * 1.02, w: fr.w - 2 * m, h: st.z * 1.33, fill: COL.lime })
        ops.push({ k: 't', x: x + m + p, y, s: fr.s, f: fr.f, z: st.z, c: fr.c, w: fr.w - 2 * (p + m), field: fr.field, hl: true })
        run = null
      } else if (run && run.f === fr.f && run.c === fr.c && run.field === fr.field) {
        run.s += fr.s
      } else {
        run = { k: 't', x, y, s: fr.s, f: fr.f, z: st.z, c: fr.c, w: 0, field: fr.field }
        ops.push(run)
      }
      x += fr.w
      if (run) run.w = x - run.x
    })
    if (wi < ln.length - 1) {
      // a real space character keeps copied and searched PDF text readable
      if (run) run.s += ' '
      x += gap
      if (justify) run = null
      else if (run) run.w = x - run.x
    }
  })
  return ops
}

// ---------------------------------------------------------------- rows and pagination

interface Row { h: number; ops: Op[]; gap: number; keep?: boolean; brk?: boolean; /** Extra room wanted below (clause headings). */ room?: number }
const shift = (ops: Op[], dx: number, dy: number): Op[] => ops.map((o) => ({ ...o, x: o.x + dx, y: o.y + dy }))

/** A paragraph as rows of single lines, so it can flow onto the next page. */
function para(ctx: Ctx, src: string, o: { x: number; w: number; z?: number; f?: FontKey; c?: string; lh?: number; justify?: boolean; gap: number }): Row[] {
  const st: Style = { f: o.f || 'r', z: o.z || 9.6, c: o.c || COL.ink }
  const lh = o.lh || 15.15
  const bo = lh / 2 + st.z * 0.36
  const ls = lines(ctx, words(ctx, src, st), o.w, st)
  // like print CSS (orphans: 2; widows: 2): never one line of a paragraph alone at the foot or head of a page
  return ls.map((ln, i) => ({
    h: lh, gap: i ? 0 : o.gap, keep: ls.length > 1 && (i === 0 || i === ls.length - 2),
    ops: drawLine(ctx, ln, o.x, bo, o.w, st, !!o.justify && i < ls.length - 1),
  }))
}

/** Same as para, but all lines as one block with their own height (for table cells, boxes). */
function paraBox(ctx: Ctx, src: string, o: { x: number; w: number; z?: number; f?: FontKey; c?: string; lh?: number; justify?: boolean; align?: 'left' | 'right' }) {
  const st: Style = { f: o.f || 'r', z: o.z || 9.6, c: o.c || COL.ink }
  const lh = o.lh || 15.15
  const ls = lines(ctx, words(ctx, src, st), o.w, st)
  const ops: Op[] = []
  ls.forEach((ln, i) => ops.push(...drawLine(ctx, ln, o.x, i * lh, o.w, st, !!o.justify && i < ls.length - 1, o.align)))
  return { ops, n: ls.length, lh }
}

/** Spaced-out capitals, like "R E F E R E N C E". */
function spaced(ctx: Ctx, s: string, x: number, y: number, z: number, c: string, f: FontKey = 'sb', ls = z * 0.36): Extract<Op, { k: 't' }> {
  return { k: 't', x, y, s, f, z, c, ls, w: ctx.m(f, s, z, ls) }
}
function plain(ctx: Ctx, s: string, x: number, y: number, z: number, c: string, f: FontKey = 'r', field?: string): Extract<Op, { k: 't' }> {
  return { k: 't', x, y, s, f, z, c, w: ctx.m(f, s, z), field }
}

// ---------------------------------------------------------------- blocks

function sigCol(ctx: Ctx, s: Sig, x: number, lineW: number): Op[] {
  const ops: Op[] = [spaced(ctx, s.label, x, 0, 6.4, ctx.co.accent)]
  const lineY = 36.8
  const img = ctx.sigs[s.who]
  if (img) ops.push({ k: 'i', x: x + 4, y: lineY - 34, w: Math.min(lineW - 8, 150), h: 32, src: img })
  ops.push({ k: 'r', x, y: lineY, w: lineW, h: 0.75, fill: COL.black })
  const name = paraBox(ctx, s.name, { x: x + 0, w: lineW + 30, z: 9 })
  ops.push(...shift(name.ops, 0, 52))
  const grey = /^signature$/i.test(s.line2.trim())
  ops.push(...shift(paraBox(ctx, s.line2, { x, w: lineW + 60, z: 8.2, c: grey ? COL.grey : COL.ink }).ops, 0, 65.6))
  const m = /^(\s*Date:\s*)(.*)$/.exec(s.date)
  if (m) {
    const lab = plain(ctx, m[1].trim() + ' ', x, 78, 8.2, COL.grey)
    ops.push(lab, ...shift(paraBox(ctx, m[2], { x: x + lab.w, w: lineW, z: 8.2 }).ops, 0, 78))
  } else ops.push(...shift(paraBox(ctx, s.date, { x, w: lineW, z: 8.2, c: COL.grey }).ops, 0, 78))
  return ops
}

/** Height of a signature pair measured from the label baseline: label .. date line. */
const SIG_H = 78

function salaryRows(ctx: Ctx, table: SalRow[]): Row[] {
  const c1 = L, c2 = 291.0, c3 = 414.7, rx2 = 402.8, rx3 = 526.6
  const rows: Row[] = []
  const head: Op[] = [
    { k: 'r', x: c1, y: 0, w: R - c1, h: 24, fill: ctx.co.tableHead },
    { k: 'r', x: c2, y: 0, w: 0.6, h: 24, fill: '#3a3a3a' }, { k: 'r', x: c3, y: 0, w: 0.6, h: 24, fill: '#3a3a3a' },
    spaced(ctx, 'COMPONENT', 70.7, 13.6, 6.6, COL.white),
  ]
  for (const [t, rx] of [['MONTHLY (₹)', 404.8], ['ANNUAL (₹)', 528.6]] as const) {
    const o = spaced(ctx, t, 0, 13.6, 6.6, COL.white); o.x = rx - o.w + o.ls!; head.push(o)
  }
  rows.push({ h: 24, ops: head, gap: 18, keep: true })
  const section = (t: string) => rows.push({ h: 21, gap: 0, keep: true, ops: [
    { k: 'r', x: c1, y: 0, w: R - c1, h: 21, fill: COL.sec }, spaced(ctx, t, 70.7, 12.8, 7.39, COL.secText, 'sb', 0.9),
  ] })
  const cell = (src: string, rx: number, f: FontKey) => paraBox(ctx, src, { x: rx - 140, w: 140, z: 9, f, align: 'right' }).ops
  const line = (label: string, m: string, y: string, total = false) => {
    const f: FontKey = total ? 'b' : 'r'
    const ops: Op[] = []
    if (total) ops.push({ k: 'r', x: c1, y: 0, w: R - c1, h: 24, fill: ctx.co.tableTotal })
    else ops.push({ k: 'r', x: c1, y: 23.25, w: R - c1, h: 0.75, fill: COL.row })
    ops.push(plain(ctx, label, 70.7, 15, 9, COL.ink, f))
    ops.push(...shift(m === '—' ? [plain(ctx, '—', 0, 0, 9, COL.ink, f)].map((o) => ({ ...o, x: rx2 + 3.5 - o.w })) : cell(m, rx2, f), 0, 15))
    ops.push(...shift(cell(y, rx3, f), 0, 15))
    rows.push({ h: 24, gap: 0, ops })
  }
  const pair = (k: string) => [`{sal_${k}_m}`, `{sal_${k}_y}`] as const
  for (const [kind, a, b] of table) {
    if (kind === 'sec') section(a)
    // a bonus and the CTC are yearly amounts only
    else line(b as string, a === 'bonus' || a === 'ctc' ? '—' : pair(a)[0], pair(a)[1], kind === 'tot')
  }
  return rows
}

function blockRows(ctx: Ctx, b: Block, prev: Block | undefined): Row[] {
  const g = (d: number) => ('gap' in b && typeof b.gap === 'number' ? b.gap : d)
  switch (b.t) {
    case 'break': return [{ h: 0, ops: [], gap: 0, brk: true }]
    case 'head': {
      const md = b.size === 'md'
      const ops: Op[] = [spaced(ctx, b.eyebrow, L, 8, 7, ctx.co.accent, 'sb', 2.66)]
      const tz = md ? 17 : 22
      const title = paraBox(ctx, b.title, { x: L, w: W, z: tz, f: 'serif', c: ctx.co.title, lh: tz * 1.2 })
      ops.push(...shift(title.ops, 0, md ? 31.2 : 35.7))
      const ty = (md ? 31.2 : 35.7) + (title.n - 1) * title.lh
      const sub = paraBox(ctx, b.sub, { x: L, w: W, z: 9, c: COL.grey, lh: 14 })
      ops.push(...shift(sub.ops, 0, ty + (md ? 18.8 : 20.3)))
      return [{ h: ty + (md ? 18.8 : 20.3) + (sub.n - 1) * 14 + 4, ops, gap: g(0), keep: true }]
    }
    case 'meta': {
      const ops: Op[] = [
        { k: 'r', x: L, y: 0, w: W, h: 0.75, fill: COL.black },
        { k: 'r', x: L, y: 36.8, w: W, h: 0.75, fill: COL.rule },
        { k: 'r', x: 214.5, y: 0.8, w: 0.75, h: 36, fill: COL.rule },
        { k: 'r', x: 376.5, y: 0.8, w: 0.75, h: 36, fill: COL.rule },
      ];
      ([['REFERENCE', b.ref, L], ['DATE', b.date, 224.1], ['CLASSIFICATION', b.cls, 385.9]] as const).forEach(([lab, val, x]) => {
        ops.push(spaced(ctx, lab, x, 14.2, 6.4, COL.label, 'sb', 1.55))
        ops.push(...shift(paraBox(ctx, val, { x, w: 145, z: 8.4 }).ops, 0, 26.2))
      })
      return [{ h: 37.5, ops, gap: g(17) }]
    }
    case 'lines':
      return b.lines.filter((s) => s.trim()).flatMap((s, i) => para(ctx, s, { x: L, w: W, lh: 14.25, gap: i ? 0 : g(17.5) }))
    case 'p': {
      const after = prev?.t === 'meta' ? 16.7 : prev?.t === 'lines' ? 13.5 : prev?.t === 'sigs' || prev?.t === 'kv' ? 16 : prev?.t === 'clause' ? 14.9 : 11
      const o = { x: L, w: W, f: b.bold ? 'b' : 'r', justify: !b.left, gap: g(after) } as const
      // a long field on its own (the internship explanation) keeps the paragraphs typed into it
      const only = /^\{([A-Za-z_][A-Za-z0-9_]*)(?:\|[^}]*)?\}$/.exec(b.text.trim())?.[1]
      const parts = only ? ctx.r.get(only).split(/\n+/).filter((s) => s.trim()) : []
      const rows = parts.length > 1
        ? parts.flatMap((s, i) => para({ ...ctx, r: { ...ctx.r, get: () => s } }, b.text, i ? { ...o, gap: 7.85 } : o))
        : para(ctx, b.text, o)
      if (b.keep) rows.forEach((r) => { r.keep = true })
      return rows
    }
    case 'clause': {
      const head: Row = {
        h: 15.2, gap: g(prev?.t === 'clause' ? 13.3 : 13.5), keep: true, room: 5,
        ops: [plain(ctx, b.num, L, 10.9, 9.19, ctx.co.accent, 'b'), ...paraBox(ctx, b.title, { x: IND, w: R - IND, z: 9.19, f: 'b', c: COL.black }).ops.map((o) => ({ ...o, y: o.y + 10.9 }))],
      }
      const rows: Row[] = [head]
      let last: Item['t'] | null = null
      for (const it of b.body) {
        if (it.t === 'p') rows.push(...para(ctx, it.text, { x: IND, w: R - IND, justify: true, gap: last === null ? 5.1 : last === 'p' ? 6.6 : 8.8 }))
        else if (it.t === 'list') {
          it.items.forEach((s, i) => {
            const marker = String.fromCharCode(97 + i) + '.'
            const lr = para(ctx, s, { x: 126.3, w: R - 126.3, justify: true, gap: i ? 3.95 : last === null ? 5.1 : 6.2 })
            const mk = plain(ctx, marker, 0, lr[0].ops.find((o) => o.k === 't')?.y ?? 10.9, 9.6, COL.ink)
            mk.x = 122.1 - mk.w
            lr[0].ops.unshift(mk)
            rows.push(...lr)
          })
        } else {
          // two columns of blue-dot bullets
          const half = Math.ceil(it.items.length / 2)
          const ops: Op[] = []
          let hMax = 0
          ;[it.items.slice(0, half), it.items.slice(half)].forEach((col, ci) => {
            let y = 0
            const dx = ci ? 324 : 87
            col.forEach((s, i) => {
              if (i) y += 3.75
              const pb = paraBox(ctx, s, { x: dx + 12.4, w: 201.8, z: 9, lh: 14.25 })
              ops.push({ k: 'r', x: dx, y: y + 4.4, w: 4.5, h: 4.5, fill: ctx.co.accent, round: true })
              ops.push(...shift(pb.ops, 0, y + 10.2))
              y += pb.n * 14.25
            })
            hMax = Math.max(hMax, y)
          })
          rows.push({ h: hMax, ops, gap: last === null ? 6 : 8 })
        }
        last = it.t
      }
      return rows
    }
    case 'kv': {
      const rows: Row[] = []
      b.rows.forEach(([k, v], i) => {
        const val = paraBox(ctx, v, { x: 251.7, w: R - 251.7, z: 9, lh: 15 })
        const lab = paraBox(ctx, k, { x: L, w: 180, z: 9, f: 'm', c: COL.grey, lh: 15 })
        const n = Math.max(val.n, lab.n)
        const h = 27 + (n - 1) * 15
        const ops: Op[] = [...shift(lab.ops, 0, 16), ...shift(val.ops, 0, 16), { k: 'r', x: L, y: h - 0.75, w: W, h: 0.75, fill: COL.row }]
        if (i === 0) ops.unshift({ k: 'r', x: L, y: 0, w: W, h: 0.75, fill: COL.black })
        rows.push({ h, ops, gap: i ? 0 : g(8.9) })
      })
      return rows
    }
    case 'party': {
      const pb = paraBox(ctx, b.text, { x: 75.8, w: R - 75.8, lh: 15 })
      const h = pb.n * 15 + 18
      return [{ h, gap: g(8.5), ops: [{ k: 'r', x: 62, y: 0, w: 2, h, fill: COL.black }, ...shift(pb.ops, 0, 19.45)] }]
    }
    case 'label': return [{ h: 12, gap: g(8), ops: [spaced(ctx, b.text, 74.1, 8, 7, ctx.co.accent, 'sb', 2.66)] }]
    case 'sigs': {
      if (!b.box) {
        const ops: Op[] = [...(b.left ? sigCol(ctx, b.left, L, 221.3) : []), ...(b.right ? sigCol(ctx, b.right, 317.4, 221.1) : [])]
        return [{ h: SIG_H + 12, gap: g(prev?.t === 'p' ? (b.left && b.right ? 19.3 : 10.3) : prev?.t === 'schedule' ? 21.3 : 16), ops: shift(ops, 0, 8) }]
      }
      const bx = 80, bw = 440.7
      const text = paraBox(ctx, b.box.text, { x: bx, w: bw, justify: true })
      const ops: Op[] = [...shift(text.ops, 0, 25.7)]
      const sy = 25.7 + (text.n - 1) * 15.2 + 22.6
      if (b.left) ops.push(...shift(sigCol(ctx, b.left, bx, 203.3), 0, sy))
      if (b.right) ops.push(...shift(sigCol(ctx, b.right, 317.4, 203.3), 0, sy))
      const h = sy + SIG_H + 9.3
      const title = spaced(ctx, b.box.title, 82.8, 2.4, 6.8, ctx.co.accent, 'sb', 2.6)
      ops.unshift(
        { k: 'r', x: 62.6, y: 0, w: 538.1 - 62.6, h, stroke: COL.black, lw: 0.75 },
        { k: 'r', x: 77.2, y: -5.5, w: title.w + 11.2 - title.ls!, h: 11, fill: COL.white },
        title,
      )
      return [{ h, gap: g(prev?.t === 'p' ? 16.75 : 16), ops }]
    }
    case 'witness': {
      const ops: Op[] = []
      ;[b.lines.slice(0, 3), b.lines.slice(3, 6)].forEach((col, ci) => {
        const x = ci ? 317.4 : L
        if (col[0]) ops.push(spaced(ctx, col[0], x, 8, 6.4, ctx.co.accent))
        ops.push({ k: 'r', x, y: 45, w: 221.2, h: 0.75, fill: COL.black })
        col.slice(1).forEach((s, i) => ops.push(...shift(paraBox(ctx, s, { x, w: 221, z: 8.2, c: COL.grey }).ops, 0, 59.7 + i * 12)))
      })
      return [{ h: 74, gap: g(17.3), ops }]
    }
    case 'salary': return salaryRows(ctx, b.rows || FULL_ROWS)
    case 'note': {
      const pb = paraBox(ctx, b.text, { x: 74.4, w: 531.4 - 74.4, z: 8.2, c: COL.grey, lh: 13.2 })
      const h = pb.n * 13.2 + 10
      return [{ h, gap: g(9.8), ops: [{ k: 'r', x: L, y: 0, w: 2.2, h, fill: ctx.co.accent }, ...shift(pb.ops, 0, 13.4)] }]
    }
    case 'schedule': {
      const cx = [L, 117, 438]
      const head: Op[] = [{ k: 'r', x: L, y: 0, w: W, h: 24, fill: ctx.co.tableHead },
        { k: 'r', x: 117, y: 0, w: 0.6, h: 24, fill: '#3a3a3a' }, { k: 'r', x: 438, y: 0, w: 0.6, h: 24, fill: '#3a3a3a' },
        ...b.cols.map((c, i) => spaced(ctx, c, cx[i] + 8.5, 15.8, 6.6, COL.white))]
      const rows: Row[] = [{ h: 24, gap: g(15.7), ops: head, keep: true }]
      b.rows.forEach(([t, y], i) => {
        const a = paraBox(ctx, t, { x: 125.5, w: 438 - 125.5 - 8, z: 9, lh: 13 })
        const c = paraBox(ctx, y, { x: 446.5, w: R - 446.5 - 6, z: 9, lh: 13 })
        const h = Math.max(24, 11 + Math.max(a.n, c.n) * 13)
        rows.push({ h, gap: 0, ops: [plain(ctx, String(i + 1), 70.7, 16.5, 9, COL.ink), ...shift(a.ops, 0, 16.5), ...shift(c.ops, 0, 16.5),
          { k: 'r', x: L, y: h - 0.75, w: W, h: 0.75, fill: COL.row }] })
      })
      return rows
    }
    case 'simplesig': {
      const lineY = 31.4
      const ops: Op[] = []
      if (ctx.sigs.company) ops.push({ k: 'i', x: L + 4, y: lineY - 36, w: 150, h: 34, src: ctx.sigs.company })
      ops.push({ k: 'r', x: L, y: lineY, w: 191.3, h: 0.75, fill: COL.black })
      ops.push(plain(ctx, 'Signature', L, lineY + 11.5, 8.4, COL.grey))
      ops.push(...shift(paraBox(ctx, b.name, { x: L, w: W, f: 'b' }).ops, 0, lineY + 23.5))
      ops.push(...shift(paraBox(ctx, b.title, { x: L, w: W }).ops, 0, lineY + 36.5))
      return [{ h: lineY + 41, gap: g(8), ops }]
    }
  }
}

// ---------------------------------------------------------------- page frame

function frame(ctx: Ctx, co: Company, footer: string, n: number, total: number): Op[] {
  const size = Math.min(1.5, Math.max(0.4, (Number(co.logoSize) || 100) / 100))
  const ops: Op[] = [
    { k: 'r', x: 0, y: 0, w: PW, h: 87.8, fill: co.headBg },
    // the logo stands on the line under it; an uploaded one may be wider than the Shaff Edits logo
    { k: 'i', x: L, y: 49.94 - 30.88 * size, w: (co.logo ? 170 : 100) * size, h: 30.88 * size, src: co.logo || 'logo' },
    { k: 'r', x: 0, y: 87.8, w: 297.8, h: 4.4, fill: co.bar1 },
    { k: 'r', x: 297.8, y: 87.8, w: PW - 297.8, h: 4.4, fill: co.bar2 },
  ]
  if (co.tagline.trim()) ops.push(spaced(ctx, co.tagline, L, 57.8, 6.2, co.headTag, 'r', 2.12))
  const contact: Array<[string, string, number]> = [['EMAIL', co.email, 24], ['WEBSITE', co.website, 35.5], ['PHONE / WHATSAPP', co.phone, 47], ['ADDRESS', co.addr1, 58.5], ['', co.addr2, 70]]
  for (const [lab, val, y] of contact) {
    if (!val) continue
    const v = plain(ctx, val, 0, y, 7.4, co.headText); v.x = 538.6 - v.w; ops.push(v)
    if (lab) { const l = spaced(ctx, lab, 0, y, 6.4, co.headLabel, 'b', 1.16); l.x = v.x - 4 - l.w + l.ls!; ops.push(l) }
  }
  if (co.footBg.toLowerCase() !== '#ffffff') ops.push({ k: 'r', x: 0, y: 776, w: PW, h: PH - 776, fill: co.footBg })
  ops.push(
    { k: 'r', x: L, y: 782.2, w: W, h: 0.8, fill: co.footLine },
    { k: 'r', x: L, y: 780.8, w: 25.6, h: 3.7, fill: co.mark1 },
    { k: 'r', x: 87.8, y: 780.8, w: 25.4, h: 3.7, fill: co.mark2 },
    plain(ctx, co.name, 62.4, 794.5, 6.6, co.footName, 'b'),
    plain(ctx, co.regOffice, 62.4, 803.6, 6.6, co.footText),
    plain(ctx, co.gstin, 62.4, 812.7, 6.6, co.footText),
  )
  const pad2 = (x: number) => String(x).padStart(2, '0')
  const fl = plain(ctx, footer, 0, 797.7, 6.6, co.footName, 'm'); fl.x = 538.3 - fl.w
  const pg = plain(ctx, `Page ${pad2(n)} / ${pad2(total)}`, 0, 806.2, 6.6, co.footPage); pg.x = 538.3 - pg.w
  ops.push(fl, pg)
  return ops
}

// ---------------------------------------------------------------- layout

export function layout(fonts: Fonts, inp: LayoutInput): Page[] {
  const ctx: Ctx = { m: makeMeasure(fonts), r: inp.r, sigs: inp.sigs, co: inp.company }
  const rows: Row[] = []
  inp.blocks.forEach((b, i) => rows.push(...blockRows(ctx, b, inp.blocks[i - 1])))

  const pages: Op[][] = [[]]
  let y = TOP
  let atTop = true
  const newPage = () => { pages.push([]); y = TOP; atTop = true }
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    if (r.brk) { if (!atTop) newPage(); continue }
    let g = atTop ? 0 : r.gap
    // keep headings and table heads with what follows
    let need = g + r.h + (r.room || 0)
    for (let j = i; rows[j]?.keep && rows[j + 1] && !rows[j + 1].brk; j++) need += rows[j + 1].gap + rows[j + 1].h
    if (!atTop && y + need > BOTTOM && need <= BOTTOM - TOP) { newPage(); g = 0 }
    else if (!atTop && y + g + r.h > BOTTOM) { newPage(); g = 0 }
    y += g
    pages[pages.length - 1].push(...shift(r.ops, 0, y))
    y += r.h
    atTop = false
  }
  if (pages.length > 1 && !pages[pages.length - 1].length) pages.pop()
  return pages.map((ops, i) => ({ ops: [...frame(ctx, inp.company, inp.footer, i + 1, pages.length), ...ops].filter((o) => o.k !== 't' || o.s !== '') }))
}
