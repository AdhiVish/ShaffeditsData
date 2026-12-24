// Choose a picture and fit it in the circle, like a profile photo: drag, pinch, scroll or slide to zoom.
import { useCallback, useEffect, useRef, useState } from 'react'
import { isLight } from './items'

const OUT = 320
/** The database accepts 200000. */
const MAX_CHARS = 190000
const MAX_ZOOM = 5

interface Pic { el: HTMLCanvasElement; w: number; h: number; clear: boolean; light: boolean }
/** Pan (x, y) is a share of the frame, so the saved picture is exactly the preview at any screen size. */
interface View { z: number; x: number; y: number }

/** Scale (share of the frame per pixel) at which the whole picture fits inside the circle. */
const fitScale = (p: Pic) => 1 / Math.hypot(p.w, p.h)
const fillZoom = (p: Pic) => 1 / Math.min(p.w, p.h) / fitScale(p)
const maxZoom = (p: Pic) => fillZoom(p) * MAX_ZOOM

function clamp(p: Pic, v: View): View {
  const z = Math.min(maxZoom(p), Math.max(1, v.z)), s = fitScale(p) * z
  const lim = (len: number) => Math.abs(len * s - 1) / 2
  const c = (n: number, m: number) => Math.min(m, Math.max(-m, n))
  return { z, x: c(v.x, lim(p.w)), y: c(v.y, lim(p.h)) }
}
function draw(k: HTMLCanvasElement, p: Pic, v: View, bg: string) {
  const ctx = k.getContext('2d')!, n = k.width, s = fitScale(p) * v.z * n
  ctx.fillStyle = bg; ctx.fillRect(0, 0, n, n)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(p.el, n / 2 + v.x * n - p.w * s / 2, n / 2 + v.y * n - p.h * s / 2, p.w * s, p.h * s)
}

async function read(file: File): Promise<Pic> {
  const url = URL.createObjectURL(file)
  try {
    const im = new Image()
    await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = url })
    const iw = im.naturalWidth || 1000, ih = im.naturalHeight || 1000, s = Math.min(1, 2000 / Math.max(iw, ih))
    const el = document.createElement('canvas')
    el.width = Math.max(1, Math.round(iw * s)); el.height = Math.max(1, Math.round(ih * s))
    el.getContext('2d')!.drawImage(im, 0, 0, el.width, el.height)
    // A small copy is enough to tell see-through from solid, and light from dark.
    const t = document.createElement('canvas'); t.width = t.height = 64
    const tc = t.getContext('2d')!; tc.drawImage(el, 0, 0, 64, 64)
    const d = tc.getImageData(0, 0, 64, 64).data
    let holes = 0
    for (let i = 3; i < d.length; i += 4) if (d[i] < 200) holes++
    const clear = holes > 40
    return { el, w: el.width, h: el.height, clear, light: clear && isLight(tc, 64) }
  } finally { URL.revokeObjectURL(url) }
}

function save(p: Pic, v: View, bg: string): string {
  const k = document.createElement('canvas'); k.width = k.height = OUT
  draw(k, p, v, bg)
  const png = k.toDataURL('image/png')
  if (png.length <= 90000) return png
  for (const q of [0.92, 0.8, 0.65]) { const j = k.toDataURL('image/jpeg', q); if (j.length <= MAX_CHARS) return j }
  return k.toDataURL('image/jpeg', 0.4)
}

export default function LogoCropper({ name, onSave, onClose }: { name: string; onSave: (data: string) => Promise<void>; onClose: () => void }) {
  const [pic, setPic] = useState<Pic | null>(null)
  const [v, setV] = useState<View>({ z: 1, x: 0, y: 0 })
  const [bg, setBg] = useState('#ffffff')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [drop, setDrop] = useState(false)
  const box = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLCanvasElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const points = useRef(new Map<number, { x: number; y: number }>())

  useEffect(() => { const d = box.current; d?.showModal(); return () => d?.close() }, [])
  useEffect(() => { if (pic && stage.current) draw(stage.current, pic, v, bg) }, [pic, v, bg])

  async function choose(f: File | undefined) {
    if (!f) return
    setErr('')
    try {
      const p = await read(f)
      setPic(p)
      setBg(p.light ? '#000000' : '#ffffff')
      // Photos and square logos fill the circle; wide, tall or see-through logos start whole.
      const ratio = Math.max(p.w, p.h) / Math.min(p.w, p.h)
      setV({ z: !p.clear && ratio < 1.8 ? fillZoom(p) : 1, x: 0, y: 0 })
    } catch { setErr('Could not open that picture. Try a PNG or JPG.') }
  }

  /** Zoom around a point of the frame (0,0 = centre), so what is under the fingers stays there. */
  const zoomAt = useCallback((k: number, px = 0, py = 0) => {
    setV((o) => { if (!pic) return o; const z = Math.min(maxZoom(pic), Math.max(1, o.z * k)), r = z / o.z; return clamp(pic, { z, x: px + (o.x - px) * r, y: py + (o.y - py) * r }) })
  }, [pic])
  const pan = (dx: number, dy: number) => setV((o) => (pic ? clamp(pic, { ...o, x: o.x + dx, y: o.y + dy }) : o))

  // React listens to the wheel passively, which would scroll the page behind.
  useEffect(() => {
    const k = stage.current
    if (!k) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      const r = k.getBoundingClientRect()
      zoomAt(Math.exp(-e.deltaY * 0.0015), (e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5)
    }
    k.addEventListener('wheel', wheel, { passive: false })
    return () => k.removeEventListener('wheel', wheel)
  }, [zoomAt])

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    const m = points.current, was = m.get(e.pointerId)
    if (!was) return
    const r = e.currentTarget.getBoundingClientRect(), now = { x: e.clientX, y: e.clientY }
    const other = [...m].find(([id]) => id !== e.pointerId)?.[1]
    m.set(e.pointerId, now)
    if (!other) { pan((now.x - was.x) / r.width, (now.y - was.y) / r.height); return }
    const mid = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 }
    pan((now.x - was.x) / 2 / r.width, (now.y - was.y) / 2 / r.height)
    zoomAt(Math.hypot(now.x - other.x, now.y - other.y) / Math.max(1, Math.hypot(was.x - other.x, was.y - other.y)), (mid.x - r.left) / r.width - 0.5, (mid.y - r.top) / r.height - 0.5)
  }
  const lift = (e: React.PointerEvent) => { points.current.delete(e.pointerId) }

  async function done() {
    if (!pic) return
    setBusy(true); setErr('')
    try { await onSave(save(pic, v, bg)) } catch (e) { setErr((e as Error)?.message || 'Could not save the logo. Check your connection and try again.'); setBusy(false) }
  }

  const top = pic ? Math.log(maxZoom(pic)) : 1
  return (
    <dialog ref={box} className="lg-dlg" aria-label={'Logo' + (name ? ' for ' + name : '')} onCancel={(e) => { e.preventDefault(); if (!busy) onClose() }}
      onDragOver={(e) => { e.preventDefault(); setDrop(true) }} onDragLeave={() => setDrop(false)} onDrop={(e) => { e.preventDefault(); setDrop(false); choose(e.dataTransfer.files[0]) }}>
      <h3>{pic ? 'Move and zoom' : 'Logo'}{name && <span className="sub"> · {name}</span>}</h3>
      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
      {pic ? (
        <>
          <div className="lg-stage">
            <canvas ref={stage} width={640} height={640} tabIndex={0} role="img" aria-label="Logo preview. Drag or use the arrow keys to move it."
              onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); points.current.set(e.pointerId, { x: e.clientX, y: e.clientY }) }}
              onPointerMove={move} onPointerUp={lift} onPointerCancel={lift}
              onKeyDown={(e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (d) { e.preventDefault(); pan(d[0] * 0.02, d[1] * 0.02) } }} />
            <span aria-hidden="true" />
          </div>
          <label className="lg-zoom"><span aria-hidden="true">−</span>
            <input type="range" aria-label="Zoom" min={0} max={1000} value={Math.round(Math.log(v.z) / top * 1000)} onChange={(e) => zoomAt(Math.exp(+e.target.value / 1000 * top) / v.z)} />
            <span aria-hidden="true">+</span></label>
          <div className="lg-row">
            <button type="button" onClick={() => setV({ z: 1, x: 0, y: 0 })}>Show whole logo</button>
            <button type="button" onClick={() => setV({ z: fillZoom(pic), x: 0, y: 0 })}>Fill circle</button>
            <span className="lg-bg" role="group" aria-label="Background">Background
              {[['#ffffff', 'White'], ['#000000', 'Black']].map(([c, n]) => <button key={c} type="button" aria-label={n} title={n} aria-pressed={bg === c} style={{ background: c }} onClick={() => setBg(c)} />)}</span>
          </div>
        </>
      ) : (
        <button type="button" className={'lg-pick' + (drop ? ' on' : '')} onClick={() => file.current?.click()}><b>Choose a picture</b><span>PNG or JPG. You can move and zoom it next.</span></button>
      )}
      {err && <p className="lg-err" role="alert">{err}</p>}
      <div className="lg-acts">
        {pic && <button type="button" className="btn ghost" disabled={busy} onClick={() => file.current?.click()}>Choose another</button>}
        <button type="button" className="btn ghost" disabled={busy} onClick={onClose}>Cancel</button>
        {pic && <button type="button" className="btn" disabled={busy} onClick={done}>{busy ? 'Saving…' : 'Save logo'}</button>}
      </div>
    </dialog>
  )
}
