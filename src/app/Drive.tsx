// Google Drive in the tracker: a file browser (pick files or a folder, upload, new folder),
// attachments on tasks and content, each client's Drive folder, and "Save to Drive" for PDFs.
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import * as drive from '../drive'
import { DriveAccessError, isFolder, type Attachment, type DriveFile } from '../drive'
import * as api from '../supa'
import { toast } from './lib'

export const DRIVE_ICON = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M8.2 3h7.6l6.2 10.8-3.8 6.6H5.8L2 13.8z" fill="none" />
    <path d="M8.2 3 2 13.8l3.8 6.6L12 9.6z" fill="#0F9D58" />
    <path d="M15.8 3H8.2L12 9.6l1.9 3.3H22z" fill="#FFC107" />
    <path d="M22 13.8h-8.1L12 9.6l-6.2 10.8h12.4z" fill="#4285F4" />
  </svg>
)

const kindOf = (m: string) =>
  isFolder({ mimeType: m }) ? '📁' : /^video\//.test(m) ? '🎬' : /^image\//.test(m) ? '🖼️' : /pdf/.test(m) ? '📄'
    : /spreadsheet|excel|sheet/.test(m) ? '📊' : /presentation|slides/.test(m) ? '📽️' : /document|word|text/.test(m) ? '📝' : '📎'
/** A pasted Google Drive, Docs, Sheets or Slides link: its file id, or null when it is not one. */
function fromLink(raw: string): { id: string; folder: boolean; mime: string } | null {
  let u: URL
  try { u = new URL(raw.trim()) } catch { return null }
  if (!/(^|\.)(drive|docs)\.google\.com$/.test(u.hostname)) return null
  const id = u.pathname.match(/\/(?:d|folders)\/([\w-]{10,})/)?.[1] || u.searchParams.get('id')
  if (!id) return null
  const folder = /\/folders\//.test(u.pathname)
  const app = u.pathname.match(/^\/(document|spreadsheets|presentation)\//)?.[1]
  const mime = folder ? 'application/vnd.google-apps.folder' : app === 'document' ? 'application/vnd.google-apps.document'
    : app === 'spreadsheets' ? 'application/vnd.google-apps.spreadsheet' : app === 'presentation' ? 'application/vnd.google-apps.presentation' : ''
  return { id, folder, mime }
}
const when = (s?: string) => (s ? new Date(s).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '')
const errText = (e: unknown) => (e as Error)?.message || 'Something went wrong with Google Drive.'

/** Send the person to Google to allow Drive (comes back to /gcal like Calendar does). */
async function allowDrive() {
  try { window.location.href = await api.gcalAuthUrl() } catch (e) { toast('Could not open Google: ' + errText(e)) }
}

/** Shown when Drive is not allowed yet. */
export function AllowDrive({ reason, compact }: { reason: 'not_connected' | 'no_drive'; compact?: boolean }) {
  return (
    <div className={'dv-allow' + (compact ? ' compact' : '')}>
      <span>{reason === 'not_connected' ? 'Connect your Google account to use Drive here.' : 'Allow Google Drive once to use it here.'}</span>
      <button className="gcal-btn compact" onClick={allowDrive}>{DRIVE_ICON}<span>{reason === 'not_connected' ? 'Connect Google' : 'Allow Google Drive'}</span></button>
    </div>
  )
}

// ---------------------------------------------------------------- browser

interface Crumb { id: string; name: string }
type Pick = { mode: 'files'; onPick: (files: DriveFile[]) => void } | { mode: 'folder'; onPick: (folder: Crumb) => void; action?: string }

/** The Drive file browser, as a sheet on phones and a dialog on bigger screens. */
export function DriveBrowser({ title, start, onClose, upload = true, ...pick }: Pick & { title: string; start?: Crumb | null; onClose: () => void; upload?: boolean }) {
  const [path, setPath] = useState<Crumb[]>(start ? [start] : [{ id: 'root', name: 'My Drive' }])
  const [files, setFiles] = useState<DriveFile[] | null>(null)
  const [drives, setDrives] = useState<Crumb[]>([])
  const [q, setQ] = useState('')
  const [found, setFound] = useState<DriveFile[] | null>(null)
  const [sel, setSel] = useState<Record<string, DriveFile>>({})
  const [err, setErr] = useState<string | null>(null)
  const [access, setAccess] = useState<'not_connected' | 'no_drive' | null>(null)
  const [busy, setBusy] = useState('')
  const [newName, setNewName] = useState<string | null>(null)
  const fileIn = useRef<HTMLInputElement>(null)
  const here = path[path.length - 1]

  const fail = useCallback((e: unknown) => {
    if (e instanceof DriveAccessError) setAccess(e.reason); else setErr(errText(e))
  }, [])
  const load = useCallback(async (id: string) => {
    setFiles(null); setErr(null)
    try { setFiles(await drive.listFolder(id)) } catch (e) { fail(e) }
  }, [fail])

  useEffect(() => { load(here.id) }, [here.id, load])
  useEffect(() => { drive.sharedDrives().then((d) => setDrives(d), () => {}) }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  async function runSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!q.trim()) { setFound(null); return }
    setFound(null); setErr(null)
    try { setFound(await drive.search(q.trim(), pick.mode === 'folder')) } catch (x) { fail(x) }
  }
  const open = (f: { id: string; name: string }, root = false) => { setFound(null); setQ(''); setPath((p) => (root ? [f] : [...p, f])) }

  async function doUpload(list: FileList | null) {
    if (!list || !list.length) return
    const done: DriveFile[] = []
    try {
      for (const [i, f] of Array.from(list).entries()) {
        setBusy(`Uploading ${i + 1} of ${list.length}: ${f.name}`)
        done.push(await drive.upload(f, f.name, here.id, (p) => setBusy(`Uploading ${i + 1} of ${list.length}: ${f.name} · ${Math.round(p * 100)}%`)))
      }
      toast(done.length === 1 ? 'Uploaded to ' + here.name + '.' : done.length + ' files uploaded to ' + here.name + '.')
      if (pick.mode === 'files') setSel((s) => ({ ...s, ...Object.fromEntries(done.map((f) => [f.id, f])) }))
    } catch (e) { fail(e) } finally { setBusy(''); if (fileIn.current) fileIn.current.value = ''; load(here.id) }
  }

  async function makeFolder(e: React.FormEvent) {
    e.preventDefault()
    if (!newName?.trim()) return
    setBusy('Making the folder…')
    try { const f = await drive.makeFolder(newName.trim(), here.id); setNewName(null); open(f) } catch (x) { fail(x) } finally { setBusy('') }
  }

  const list = found ?? files
  const picked = Object.values(sel)
  return createPortal(
    <>
      <motion.div className="sheet-bg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div className="dv" role="dialog" aria-label={title}
        initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={{ type: 'spring', damping: 30, stiffness: 320 }}>
        <div className="dv-head">
          <h3>{DRIVE_ICON} {title}</h3>
          <button className="dv-x" aria-label="Close" onClick={onClose}>×</button>
        </div>
        {access ? <AllowDrive reason={access} /> : (
          <>
            <div className="dv-tools">
              <div className="dv-roots">
                <button aria-pressed={path[0].id === 'root' && !found} onClick={() => open({ id: 'root', name: 'My Drive' }, true)}>My Drive</button>
                <button aria-pressed={path[0].id === drive.SHARED && !found} onClick={() => open({ id: drive.SHARED, name: 'Shared with me' }, true)}>Shared with me</button>
                {drives.map((d) => <button key={d.id} aria-pressed={path[0].id === d.id && !found} onClick={() => open(d, true)}>{d.name}</button>)}
              </div>
              <form className="dv-search" onSubmit={runSearch}>
                <input type="search" placeholder={pick.mode === 'folder' ? 'Search folders' : 'Search Drive'} value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setFound(null) }} />
              </form>
            </div>
            {!found && (
              <nav className="dv-path" aria-label="Folder">
                {path.map((c, i) => (
                  <span key={c.id + i}>{i > 0 && ' › '}<button disabled={i === path.length - 1} onClick={() => setPath((p) => p.slice(0, i + 1))}>{c.name}</button></span>
                ))}
              </nav>
            )}
            {found && <p className="dv-path">Search results for “{q}” <button onClick={() => { setFound(null); setQ('') }}>Clear</button></p>}
            <div className="dv-list">
              {err && <p className="dv-err">{err}</p>}
              {!list && !err && <p className="dv-empty">Loading…</p>}
              {list && !list.length && <p className="dv-empty">{found ? 'Nothing found.' : 'This folder is empty.'}</p>}
              {list?.map((f) => {
                const folder = isFolder(f)
                const on = !!sel[f.id]
                if (folder) return (
                  <button key={f.id} className="dv-row" onClick={() => open(f)}>
                    <span className="dv-ic">📁</span><span className="dv-n">{f.name}</span><span className="dv-d">{when(f.modifiedTime)}</span><span className="dv-go">›</span>
                  </button>
                )
                if (pick.mode === 'folder') return (
                  <div key={f.id} className="dv-row off"><span className="dv-ic">{kindOf(f.mimeType)}</span><span className="dv-n">{f.name}</span><span className="dv-d">{when(f.modifiedTime)}</span></div>
                )
                return (
                  <label key={f.id} className={'dv-row' + (on ? ' on' : '')}>
                    <input type="checkbox" checked={on} onChange={() => setSel((s) => { const n = { ...s }; if (on) delete n[f.id]; else n[f.id] = f; return n })} />
                    <span className="dv-ic">{kindOf(f.mimeType)}</span><span className="dv-n">{f.name}</span><span className="dv-d">{when(f.modifiedTime)}</span>
                  </label>
                )
              })}
            </div>
            {busy && <p className="dv-busy">{busy}</p>}
            {newName !== null && (
              <form className="dv-new" onSubmit={makeFolder}>
                <input autoFocus placeholder="Folder name" value={newName} onChange={(e) => setNewName(e.target.value)} />
                <button className="btn" disabled={!newName.trim() || !!busy}>Make folder</button>
                <button type="button" className="btn ghost" onClick={() => setNewName(null)}>Cancel</button>
              </form>
            )}
            <div className="dv-foot">
              {!found && here.id !== drive.SHARED && (
                <div className="dv-foot-l">
                  {upload && <><input ref={fileIn} type="file" multiple hidden onChange={(e) => doUpload(e.target.files)} />
                    <button className="btn ghost" disabled={!!busy} onClick={() => fileIn.current?.click()}>Upload here</button></>}
                  {newName === null && <button className="btn ghost" disabled={!!busy} onClick={() => setNewName('')}>New folder</button>}
                </div>
              )}
              {pick.mode === 'files'
                ? <button className="btn" disabled={!picked.length || !!busy} onClick={() => pick.onPick(picked)}>{picked.length ? `Attach ${picked.length} file${picked.length > 1 ? 's' : ''}` : 'Tick files to attach'}</button>
                : <button className="btn" disabled={!!found || !!busy || here.id === drive.SHARED || here.id === 'root' && pick.action !== 'Save here'} onClick={() => pick.onPick(here)}>{(pick.action || 'Use this folder') + (here.id === 'root' || here.id === drive.SHARED ? '' : ': ' + here.name)}</button>}
            </div>
          </>
        )}
      </motion.div>
    </>,
    document.body,
  )
}

// ---------------------------------------------------------------- client folders

const folderCache = new Map<string, drive.ClientFolder | null | undefined>()

/** The client's Drive folder (undefined = none set, null = database not set up). */
export function useClientFolder(key: string) {
  const [f, setF] = useState<drive.ClientFolder | null | undefined | 'loading'>(() => (folderCache.has(key) ? folderCache.get(key) : 'loading'))
  const reload = useCallback(async () => {
    if (!key) { setF(undefined); return }
    try { const v = await drive.clientFolder(key); folderCache.set(key, v); setF(v) } catch { setF(undefined) }
  }, [key])
  useEffect(() => { reload() }, [reload])
  return [f, reload] as const
}

/** Client page / client content folder: the client's Drive folder and its newest files. */
export function ClientDrive({ clientKey, clientName, canEdit }: { clientKey: string; clientName: string; canEdit: boolean }) {
  const [folder, reload] = useClientFolder(clientKey)
  const [latest, setLatest] = useState<DriveFile[] | null>(null)
  const [access, setAccess] = useState<'not_connected' | 'no_drive' | null>(null)
  const [err, setErr] = useState('')
  const [browse, setBrowse] = useState<'choose' | 'files' | null>(null)
  const [busy, setBusy] = useState('')
  const fileIn = useRef<HTMLInputElement>(null)
  const fid = folder && folder !== 'loading' ? folder.folder_id : ''

  const loadLatest = useCallback(async () => {
    if (!fid) return
    setErr('')
    try { setLatest(await drive.latestIn(fid)); setAccess(null) } catch (e) { if (e instanceof DriveAccessError) setAccess(e.reason); else setErr(errText(e)) }
  }, [fid])
  useEffect(() => { loadLatest() }, [loadLatest])

  async function choose(f: Crumb) {
    setBrowse(null)
    try { await drive.setClientFolder(clientKey, f); folderCache.delete(clientKey); await reload(); toast(clientName + ' now uses the Drive folder “' + f.name + '”.') } catch (e) { toast(errText(e)) }
  }
  async function unlink() {
    if (!confirm('Unlink this Drive folder from ' + clientName + '? Nothing is deleted in Drive.')) return
    try { await drive.setClientFolder(clientKey, null); folderCache.delete(clientKey); setLatest(null); await reload() } catch (e) { toast(errText(e)) }
  }
  async function up(list: FileList | null) {
    if (!list?.length || !fid) return
    try {
      for (const [i, f] of Array.from(list).entries()) {
        await drive.upload(f, f.name, fid, (p) => setBusy(`Uploading ${i + 1} of ${list.length}: ${f.name} · ${Math.round(p * 100)}%`))
      }
      toast(list.length === 1 ? 'Uploaded to ' + clientName + '’s folder.' : list.length + ' files uploaded to ' + clientName + '’s folder.')
      loadLatest()
    } catch (e) { if (e instanceof DriveAccessError) setAccess(e.reason); else toast(errText(e)) } finally { setBusy(''); if (fileIn.current) fileIn.current.value = '' }
  }

  if (folder === 'loading') return null
  if (folder === null) return canEdit ? <section className="panel dv-panel"><h3>{DRIVE_ICON} Google Drive</h3><p className="sub">{drive.NOT_SET_UP}</p></section> : null
  return (
    <section className="panel dv-panel">
      <div className="dv-panel-h">
        <h3>{DRIVE_ICON} Google Drive</h3>
        {folder && <a className="dv-open" href={'https://drive.google.com/drive/folders/' + folder.folder_id} target="_blank" rel="noreferrer">Open “{folder.folder_name}” ↗</a>}
      </div>
      {!folder && <p className="sub">{canEdit ? 'Link ' + clientName + '’s Drive folder so the team can see and add their files here.' : 'No Drive folder linked for ' + clientName + ' yet.'}</p>}
      {access && <AllowDrive reason={access} compact />}
      {err && <p className="dv-err">{err}</p>}
      {folder && !access && (
        latest === null ? <p className="sub">Loading files…</p>
          : latest.length ? (
            <ul className="dv-latest">
              {latest.map((f) => <li key={f.id}><a href={f.webViewLink} target="_blank" rel="noreferrer"><span>{kindOf(f.mimeType)}</span><span className="dv-n">{f.name}</span><span className="dv-d">{when(f.modifiedTime)}</span></a></li>)}
            </ul>
          ) : <p className="sub">No files in this folder yet.</p>
      )}
      {busy && <p className="dv-busy">{busy}</p>}
      <div className="dv-acts">
        {folder && <><input ref={fileIn} type="file" multiple hidden onChange={(e) => up(e.target.files)} />
          <button className="btn" disabled={!!busy} onClick={() => fileIn.current?.click()}>Upload files</button>
          <button className="btn ghost" onClick={() => setBrowse('files')}>Browse folder</button></>}
        {canEdit && <button className="btn ghost" onClick={() => setBrowse('choose')}>{folder ? 'Change folder' : 'Choose Drive folder'}</button>}
        {canEdit && folder && <button className="btn ghost danger" onClick={unlink}>Unlink</button>}
      </div>
      <AnimatePresence>
        {browse === 'choose' && <DriveBrowser mode="folder" title={'Drive folder for ' + clientName} action="Use this folder" onPick={choose} onClose={() => setBrowse(null)} />}
        {browse === 'files' && folder && (
          <DriveBrowser mode="folder" title={clientName + ' on Drive'} action="Done" start={{ id: folder.folder_id, name: folder.folder_name }}
            onPick={() => { setBrowse(null); loadLatest() }} onClose={() => { setBrowse(null); loadLatest() }} />
        )}
      </AnimatePresence>
    </section>
  )
}

// ---------------------------------------------------------------- attachments

/** Drive files attached to a task or a content entry. */
export function DriveAttachments({ kind, id, client, canEdit }: { kind: 'task' | 'content'; id: number; client: string; canEdit: boolean }) {
  const [items, setItems] = useState<Attachment[] | null | 'loading'>('loading')
  const [browse, setBrowse] = useState(false)
  const [busy, setBusy] = useState('')
  const [access, setAccess] = useState<'not_connected' | 'no_drive' | null>(null)
  const [link, setLink] = useState('')
  const [adding, setAdding] = useState(false)
  const fileIn = useRef<HTMLInputElement>(null)
  const key = client.trim().toLowerCase().replace(/\s+/g, ' ')
  const [folder] = useClientFolder(key)
  const cf = folder && folder !== 'loading' ? folder : null

  const load = useCallback(async () => { try { setItems(await drive.listAttachments(kind, id)) } catch { setItems([]) } }, [kind, id])
  useEffect(() => { load() }, [load])

  async function add(files: DriveFile[]) {
    setBrowse(false)
    try { for (const f of files) await drive.attach(kind, id, f); toast(files.length === 1 ? 'Attached ' + files[0].name + '.' : files.length + ' files attached.'); load() } catch (e) { toast(errText(e)) }
  }
  async function quickUpload(list: FileList | null) {
    if (!list?.length || !cf) return
    try {
      for (const [i, f] of Array.from(list).entries()) {
        const up = await drive.upload(f, f.name, cf.folder_id, (p) => setBusy(`Uploading ${i + 1} of ${list.length}: ${f.name} · ${Math.round(p * 100)}%`))
        await drive.attach(kind, id, up)
      }
      toast('Uploaded to ' + cf.folder_name + ' and attached.')
      load()
    } catch (e) { if (e instanceof DriveAccessError) setAccess(e.reason); else toast(errText(e)) } finally { setBusy(''); if (fileIn.current) fileIn.current.value = '' }
  }
  /** Paste a Drive link: attach it by name when this account can open it, else as "Drive file". */
  async function addLink() {
    const raw = link.trim()
    const p = fromLink(raw)
    if (!p) { toast('Paste a Google Drive link, e.g. drive.google.com/file/d/…'); return }
    setAdding(true)
    try {
      let f: DriveFile
      try { f = await drive.fileInfo(p.id) } catch { f = { id: p.id, name: p.folder ? 'Drive folder' : 'Drive file', mimeType: p.mime, webViewLink: raw } }
      await drive.attach(kind, id, f)
      setLink('')
      toast('Added ' + f.name + '.')
      load()
    } catch (e) { toast(errText(e)) } finally { setAdding(false) }
  }
  async function remove(a: Attachment) {
    try { await drive.detach(a.id); load() } catch { toast('Could not remove it. Only the person who added it, or a team head, can.') }
  }

  if (items === 'loading') return null
  if (items === null) return canEdit ? <div className="dv-att"><b>Drive files</b><p className="sub">{drive.NOT_SET_UP}</p></div> : null
  if (!items.length && !canEdit) return null
  return (
    <div className="dv-att">
      <b>{DRIVE_ICON} Drive files</b>
      {items.length ? (
        <ul>
          {items.map((a) => (
            <li key={a.id}>
              <a href={a.url} target="_blank" rel="noreferrer"><span>{kindOf(a.mime)}</span><span className="dv-n">{a.name}</span></a>
              {canEdit && <button className="dv-rm" aria-label={'Remove ' + a.name} title="Remove from here (stays in Drive)" onClick={() => remove(a)}>×</button>}
            </li>
          ))}
        </ul>
      ) : <p className="sub">Attach the video, design or script from Google Drive.</p>}
      {access && <AllowDrive reason={access} compact />}
      {busy && <p className="dv-busy">{busy}</p>}
      {canEdit && (
        <div className="rf-add dv-link">
          <input type="url" inputMode="url" aria-label="Drive link" placeholder="Paste a Google Drive link" value={link} disabled={adding}
            onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink() } }} />
          <button type="button" className="btn ghost" disabled={adding || !link.trim()} onClick={() => addLink()}>{adding ? 'Adding…' : 'Add link'}</button>
        </div>
      )}
      {canEdit && (
        <div className="dv-acts">
          <button type="button" className="btn ghost" onClick={() => setBrowse(true)}>Attach from Drive</button>
          <input ref={fileIn} type="file" multiple hidden onChange={(e) => quickUpload(e.target.files)} />
          <button type="button" className="btn ghost" disabled={!!busy} title={cf ? 'Uploads to ' + cf.folder_name + ' on Drive' : 'Pick a Drive folder, then press Upload here'}
            onClick={() => (cf ? fileIn.current?.click() : (toast('Choose the Drive folder for your files, then press Upload here.'), setBrowse(true)))}>Upload from computer</button>
        </div>
      )}
      <AnimatePresence>
        {browse && <DriveBrowser mode="files" title="Attach from Google Drive" start={cf ? { id: cf.folder_id, name: cf.folder_name } : null} onPick={add} onClose={() => setBrowse(false)} />}
      </AnimatePresence>
    </div>
  )
}

// ---------------------------------------------------------------- save a PDF

/** "Save to Drive": makes the PDF, lets the person pick the folder (the client's folder first), uploads it. */
export function SaveToDrive({ make, name, client, label = 'Save to Drive' }: { make: () => Promise<Blob>; name: string; client: string; label?: string }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState('')
  const [done, setDone] = useState('')
  const [folder] = useClientFolder(client.trim().toLowerCase().replace(/\s+/g, ' '))
  const cf = folder && folder !== 'loading' ? folder : null

  async function save(to: Crumb) {
    setOpen(false)
    try {
      setBusy('Making the PDF…')
      const blob = await make()
      const f = await drive.upload(blob, name.endsWith('.pdf') ? name : name + '.pdf', to.id, (p) => setBusy('Saving to Drive · ' + Math.round(p * 100) + '%'))
      setDone(f.webViewLink)
      toast('Saved to Drive' + (to.id === 'root' ? ' (My Drive)' : ' in ' + to.name) + '.')
    } catch (e) {
      toast(e instanceof DriveAccessError ? (e.reason === 'not_connected' ? 'Connect Google first (the Connect Google button in the menu).' : 'Allow Google Drive first: open Attach from Drive on any task.') : errText(e))
    } finally { setBusy('') }
  }
  return (
    <>
      <button className="btn ghost" disabled={!!busy} onClick={() => { setDone(''); setOpen(true) }}>{busy || label}</button>
      {done && <a className="btn ghost" href={done} target="_blank" rel="noreferrer">Open in Drive ↗</a>}
      <AnimatePresence>
        {open && <DriveBrowser mode="folder" title="Save the PDF to Drive" action="Save here" upload={false} start={cf ? { id: cf.folder_id, name: cf.folder_name } : null} onPick={save} onClose={() => setOpen(false)} />}
      </AnimatePresence>
    </>
  )
}
