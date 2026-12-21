// Live preview: draws laid-out pages as SVG with the same font files the PDF embeds.
import { memo } from 'react'
import { FONT_FAMILY, FONT_URLS, LOGO_URL, PH, PW, type FontKey, type Page } from './engine'

// Same shaping as the layout engine: kerning on, ligatures off.
const NOLIG = { fontVariantLigatures: 'none', fontKerning: 'normal' } as const

let faces: Promise<unknown> | null = null
/** Registers the document fonts with the browser once, and waits until they are ready to draw. */
export function ensureFontFaces(): Promise<unknown> {
  if (!faces) {
    const css = (Object.keys(FONT_URLS) as FontKey[])
      .map((k) => `@font-face{font-family:"${FONT_FAMILY[k]}";src:url("${FONT_URLS[k]}") format("truetype");font-display:block}`).join('')
    const el = document.createElement('style')
    el.dataset.docFonts = ''
    el.textContent = css
    document.head.appendChild(el)
    faces = Promise.all((Object.keys(FONT_URLS) as FontKey[]).map((k) => document.fonts.load(`12px "${FONT_FAMILY[k]}"`).catch(() => null)))
  }
  return faces
}

export const PageSvg = memo(function PageSvg({ page, mark, onField, label }: {
  page: Page; mark: boolean; onField?: (key: string) => void; label: string
}) {
  return (
    <svg className="dz-svg" viewBox={`0 0 ${PW} ${PH}`} role="img" aria-label={label} xmlns="http://www.w3.org/2000/svg">
      <rect x={0} y={0} width={PW} height={PH} fill="#fff" />
      {page.ops.map((o, i) => {
        if (o.k === 'r') {
          if (o.round) return <ellipse key={i} cx={o.x + o.w / 2} cy={o.y + o.h / 2} rx={o.w / 2} ry={o.h / 2} fill={o.fill} />
          return <rect key={i} x={o.x} y={o.y} width={o.w} height={o.h} fill={o.fill || 'none'} stroke={o.stroke} strokeWidth={o.stroke ? o.lw || 0.75 : undefined} />
        }
        if (o.k === 'i') {
          return <image key={i} href={o.src === 'logo' ? LOGO_URL : o.src} x={o.x} y={o.y} width={o.w} height={o.h} preserveAspectRatio="xMinYMax meet" />
        }
        const click = o.field && onField ? () => onField(o.field!) : undefined
        return (
          <g key={i} className={click ? 'dz-f' : undefined} onClick={click}>
            {mark && o.field && !o.hl && <rect x={o.x - 1} y={o.y - o.z * 0.95} width={o.w + 2} height={o.z * 1.25} fill="rgba(38,65,255,.12)" />}
            <text x={o.x} y={o.y} fontFamily={`"${FONT_FAMILY[o.f]}"`} fontSize={o.z} fill={o.c} letterSpacing={o.ls || undefined} style={NOLIG} xmlSpace="preserve">{o.s}</text>
          </g>
        )
      })}
    </svg>
  )
})
