// Reference links and reference images on a task (supabase/27_task_refs.sql), shown under the notes.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import * as api from '../supa'
import type { TaskRef } from '../supa'
import { toast } from './lib'
import { useStore } from './store'

const MAX_IMAGES = 12
/** Longest data URL the database accepts is 620000. */
const MAX_CHARS = 600000

/** The web addresses in what was typed or pasted; "site.com/page" gets https:// in front. */
function linksIn(text: string): string[] {
  const s = text.trim()
  const found = s.match(/https?:\/\/[^\s<>"]+/gi) || (/^[^\s:/@]+\.[a-z]{2,}([/?#:]\S*)?$/i.test(s) ? ['https://' + s] : [])
  return [...new Set(found)].filter((u) => { try { return u.length <= 2000 && !!new URL(u).hostname } catch { return false } })
}
const split = (u: string) => { try { const x = new URL(u); return [x.hostname.replace(/^www\./, ''), (x.pathname + x.search).replace(/^\/$/, '')] } catch { return [u, ''] } }

const readAs = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(f) })

/** A picture small enough to save, with the text in screenshots still readable. */
async function shrink(file: File): Promise<string> {
  const src = URL.createObjectURL(file)
  try {
    const im = new Image()
    await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = src })
    if (file.type === 'image/png' && file.size < 440000) return await readAs(file) // small screenshots stay as they are
    const w = im.naturalWidth || 1200, h = im.naturalHeight || 1200
    const k = document.createElement('canvas')
    for (let scale = Math.min(1, Math.sqrt(2.6e6 / (w * h))); ; scale *= 0.75) {
      k.width = Math.max(1, Math.round(w * scale)); k.height = Math.max(1, Math.round(h * scale))
      const ctx = k.getContext('2d')!
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, k.width, k.height)
      ctx.drawImage(im, 0, 0, k.width, k.height)
      for (const q of [0.88, 0.75, 0.6]) { const d = k.toDataURL('image/jpeg', q); if (d.length <= MAX_CHARS) return d }
    }
  } finally { URL.revokeObjectURL(src) }
}

/** One image, full size. Arrow keys move between images, Escape closes. */
function Lightbox({ images, at, onMove, onClose }: { images: TaskRef[]; at: number; onMove: (i: number) => void; onClose: () => void }) {
  const n = images.length
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      else if (e.key === 'ArrowRight') onMove((at + 1) % n)
      else if (e.key === 'ArrowLeft') onMove((at + n - 1) % n)
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [at, n, onMove, onClose])
  const im = images[at]
  return createPortal(
    <div className="rf-box" role="dialog" aria-modal="true" aria-label={im.name || 'Reference image'} onClick={onClose}>
      <div className="rf-bar" onClick={(e) => e.stopPropagation()}>
        <span className="dv-n">{im.name || 'Reference image'}{n > 1 ? ` · ${at + 1} of ${n}` : ''}</span>
        <a href={im.url} download={(im.name || 'reference').replace(/\.\w+$/, '') + (im.url.startsWith('data:image/png') ? '.png' : '.jpg')}>Download</a>
        <button type="button" autoFocus aria-label="Close" onClick={onClose}>×</button>
      </div>
      <img src={im.url} alt={im.name || 'Reference image'} onClick={(e) => e.stopPropagation()} />
      {n > 1 && <>
        <button type="button" className="rf-nav prev" aria-label="Previous image" onClick={(e) => { e.stopPropagation(); onMove((at + n - 1) % n) }}>‹</button>
        <button type="button" className="rf-nav next" aria-label="Next image" onClick={(e) => { e.stopPropagation(); onMove((at + 1) % n) }}>›</button>
      </>}
    </div>,
    document.body,
  )
}

/** `settle` lets the Assign button save a typed link and wait for images; false = something still needs attention. */
export default function TaskRefs({ id, canEdit, settle }: { id: number; canEdit: boolean; settle: RefObject<(() => Promise<boolean>) | null> }) {
  const { me, assigner } = useStore()
  const [items, setItems] = useState<TaskRef[] | null | 'loading' | 'error'>('loading')
  const [link, setLink] = useState('')
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(0)
  const [drag, setDrag] = useState(false)
  const [open, setOpen] = useState<number | null>(null)
  const fileIn = useRef<HTMLInputElement>(null)
  const linkIn = useRef<HTMLInputElement>(null)
  const here = useRef(true)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const waiting = useRef(0)
  const failed = useRef(false)
  const linkJob = useRef<Promise<boolean> | null>(null)
  const count = useRef(0)

  const list = Array.isArray(items) ? items : []
  const links = list.filter((r) => r.kind === 'link')
  const images = list.filter((r) => r.kind === 'image')
  count.current = images.length

  const load = useCallback(() => {
    setItems('loading')
    api.listTaskRefs(id).then((r) => { if (here.current) setItems(r) }, () => { if (here.current) setItems('error') })
  }, [id])
  useEffect(() => { here.current = true; load(); return () => { here.current = false } }, [load])
  const put = (r: TaskRef) => setItems((l) => (Array.isArray(l) ? [...l, r] : l))

  function addLink(): Promise<boolean> {
    if (linkJob.current) return linkJob.current
    if (!link.trim()) return Promise.resolve(true)
    const found = linksIn(link)
    if (!found.length) { toast('That does not look like a link. Paste the full web address.'); linkIn.current?.focus(); return Promise.resolve(false) }
    const fresh = found.filter((u) => !links.some((l) => l.url === u))
    setAdding(true)
    const job = (async () => {
      try {
        for (const u of fresh) put(await api.addTaskRef(id, 'link', u, ''))
        setLink('')
        return true
      } catch { toast('Could not add the link. Check your connection and try again.'); return false } finally { linkJob.current = null; setAdding(false) }
    })()
    linkJob.current = job
    return job
  }

  function addImages(files: File[]) {
    const pics = files.filter((f) => f.type.startsWith('image/'))
    if (pics.length < files.length) toast('Only images can go here. Use Drive files below for anything else.')
    const room = MAX_IMAGES - count.current - waiting.current
    if (pics.length > room) toast('A task can have up to ' + MAX_IMAGES + ' reference images.')
    for (const f of pics.slice(0, Math.max(0, room))) {
      waiting.current++; setBusy(waiting.current)
      // Keeps going after the task is closed, so tapping Back never loses an image.
      queue.current = queue.current.then(async () => {
        let data = ''
        try {
          data = await shrink(f)
          const r = await api.addTaskRef(id, 'image', data, f.name.slice(0, 300))
          put(r)
        } catch {
          failed.current = true
          if (here.current) toast(data ? 'Could not save ' + (f.name || 'the image') + '. Check your connection and try again.' : 'Could not open ' + (f.name || 'that image') + '. Try a PNG or JPG.')
        } finally { waiting.current--; setBusy(waiting.current) }
      })
    }
  }
  const addRef = useRef(addImages)
  addRef.current = addImages

  // Paste a screenshot anywhere on the task. Pasting text keeps working as usual.
  const ready = canEdit && Array.isArray(items)
  useEffect(() => {
    if (!ready) return
    const paste = (e: ClipboardEvent) => {
      const d = e.clipboardData
      const pics = Array.from(d?.files || []).filter((f) => f.type.startsWith('image/'))
      if (!pics.length || d?.getData('text/plain')) return
      e.preventDefault()
      addRef.current(pics)
    }
    document.addEventListener('paste', paste)
    return () => document.removeEventListener('paste', paste)
  }, [ready])

  useEffect(() => {
    settle.current = async () => {
      if (!ready) return true
      if (!(await addLink())) return false
      if (!waiting.current) return true
      failed.current = false
      await queue.current
      return !failed.current
    }
    return () => { settle.current = null }
  })

  async function remove(r: TaskRef) {
    try { await api.removeTaskRef(r.id); setItems((l) => (Array.isArray(l) ? l.filter((x) => x.id !== r.id) : l)) } catch { toast('Could not remove it. Check your connection and try again.') }
  }
  const mine = (r: TaskRef) => canEdit && (assigner || r.added_by === me.id)
  const close = useCallback(() => setOpen(null), [])

  if (items === 'loading') return <div className="dv-att" role="status"><b>References</b><p className="sub">Loading reference links and images…</p></div>
  if (items === 'error') return <div className="dv-att"><b>References</b><p className="sub">Could not load the reference links and images. <button type="button" className="rf-retry" onClick={load}>Try again</button></p></div>
  if (items === null) return canEdit ? <div className="dv-att"><b>Reference links and images</b><p className="sub">Not set up yet: run supabase/27_task_refs.sql in Supabase once.</p></div> : null
  return (
    <>
      {(canEdit || links.length > 0) && (
        <section className="dv-att" aria-label="Reference links">
          <b>🔗 Reference links</b>
          {links.length > 0 && (
            <ul>{links.map((r) => {
              const [host, rest] = split(r.url)
              return (
                <li key={r.id}>
                  <a href={r.url} target="_blank" rel="noopener noreferrer" title={r.url}><span className="dv-n"><strong>{host}</strong> <span className="sub">{rest}</span></span><span aria-hidden="true">↗</span></a>
                  {mine(r) && <button type="button" className="dv-rm" aria-label={'Remove link to ' + host} title="Remove" onClick={() => remove(r)}>×</button>}
                </li>
              )
            })}</ul>
          )}
          {canEdit && (
            <div className="rf-add">
              <input ref={linkIn} type="url" inputMode="url" aria-label="Reference link" placeholder="Paste a link, e.g. an Instagram post or website" value={link} disabled={adding}
                onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink() } }} />
              <button type="button" className="btn ghost" disabled={adding || !link.trim()} onClick={() => addLink()}>{adding ? 'Adding…' : 'Add link'}</button>
            </div>
          )}
        </section>
      )}
      {(canEdit || images.length > 0) && (
        <section className={'dv-att rf-imgs' + (drag ? ' drag' : '')} aria-label="Reference images"
          onDragOver={(e) => { if (canEdit && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true) } }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false) }}
          onDrop={(e) => { if (!canEdit) return; e.preventDefault(); setDrag(false); addImages(Array.from(e.dataTransfer.files)) }}>
          <b>🖼️ Reference images</b>
          {(images.length > 0 || busy > 0) && (
            <div className="rf-grid">
              {images.map((r, i) => (
                <div className="rf-pic" key={r.id}>
                  <button type="button" className="rf-open" aria-label={'Open ' + (r.name || 'image ' + (i + 1))} onClick={() => setOpen(i)}><img src={r.url} alt="" /></button>
                  {mine(r) && <button type="button" className="rf-x" aria-label={'Remove ' + (r.name || 'image ' + (i + 1))} title="Remove" onClick={() => remove(r)}>×</button>}
                </div>
              ))}
              {busy > 0 && <div className="rf-pic rf-wait" role="status">Adding {busy}…</div>}
            </div>
          )}
          {canEdit && (
            <div className="dv-acts rf-pick">
              <input ref={fileIn} type="file" accept="image/*" multiple hidden onChange={(e) => { addImages(Array.from(e.target.files || [])); e.target.value = '' }} />
              <button type="button" className="btn ghost" onClick={() => fileIn.current?.click()}>Add images</button>
              <span className="sub rf-hint">or paste a screenshot (Ctrl + V), or drop images here</span>
            </div>
          )}
        </section>
      )}
      {open !== null && images[open] && <Lightbox images={images} at={open} onMove={setOpen} onClose={close} />}
    </>
  )
}
