// Google Drive from the browser. The "gcal" server function hands out a key that lasts about an
// hour (only for the signed-in person's own Google account); files then go straight between the
// browser and Drive, so big videos never pass through our server.
// Attachments (drive_files) and client folders (client_drive) are saved by supabase/19_drive.sql.
import { sb } from './supa'

export interface DriveFile {
  id: string
  name: string
  mimeType: string
  webViewLink: string
  iconLink?: string
  thumbnailLink?: string
  modifiedTime?: string
  size?: string
}
export const FOLDER = 'application/vnd.google-apps.folder'
export const isFolder = (f: { mimeType: string }) => f.mimeType === FOLDER

/** 'not_connected' = Google not connected yet; 'no_drive' = connected, but Drive was not allowed. */
export class DriveAccessError extends Error {
  constructor(public reason: 'not_connected' | 'no_drive') {
    super(reason === 'not_connected' ? 'Connect your Google account first.' : 'Allow Google Drive access first.')
  }
}

let cached: { token: string; until: number } | null = null
export const forgetDriveKey = () => { cached = null }

async function token(): Promise<string> {
  if (cached && cached.until > Date.now()) return cached.token
  const r = await sb.functions.invoke('gcal', { body: { action: 'drive_token' } })
  if (r.error) {
    let msg = r.error.message
    try { const j = await (r.error as { context?: Response }).context?.json(); if (j?.error) msg = j.error } catch { /* keep */ }
    throw new Error(msg)
  }
  const d = r.data as { ok: boolean; reason?: 'not_connected' | 'no_drive'; token?: string; expires_in?: number }
  if (!d.ok || !d.token) throw new DriveAccessError(d.reason || 'not_connected')
  cached = { token: d.token, until: Date.now() + Math.max(60, (d.expires_in || 3600) - 300) * 1000 }
  return d.token
}

const API = 'https://www.googleapis.com/drive/v3'
const FIELDS = 'id,name,mimeType,webViewLink,iconLink,thumbnailLink,modifiedTime,size'
const ALL = 'supportsAllDrives=true&includeItemsFromAllDrives=true&corpora=allDrives'

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const t = await token()
  if (t === 'demo') return fake.call(path, init) as T
  const r = await fetch(API + path, { ...init, headers: { Authorization: 'Bearer ' + t, ...(init.headers || {}) } })
  if (r.status === 401) { cached = null; throw new Error('Google sign-in ran out. Try again.') }
  const j = await r.json().catch(() => ({}))
  if (r.status === 403 && /insufficient/i.test(JSON.stringify(j))) { cached = null; throw new DriveAccessError('no_drive') }
  if (!r.ok) throw new Error(j?.error?.message || 'Google Drive said no (' + r.status + ').')
  return j as T
}

const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")

/** Files in a folder ('root' = My Drive), folders first. */
/** 'shared' = the "Shared with me" list (files and folders other people shared with you). */
export const SHARED = 'shared'

export async function listFolder(folderId: string): Promise<DriveFile[]> {
  if (folderId === SHARED) {
    const query = encodeURIComponent('sharedWithMe = true and trashed = false')
    const j = await call<{ files: DriveFile[] }>(`/files?q=${query}&fields=files(${FIELDS})&orderBy=folder,modifiedTime desc&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true`)
    return j.files || []
  }
  const query = encodeURIComponent(`'${q(folderId)}' in parents and trashed = false`)
  const j = await call<{ files: DriveFile[] }>(`/files?q=${query}&fields=files(${FIELDS})&orderBy=folder,name&pageSize=200&${ALL}`)
  return j.files || []
}

/** The newest files anywhere inside a folder (one level), newest first. */
export async function latestIn(folderId: string, n = 8): Promise<DriveFile[]> {
  const query = encodeURIComponent(`'${q(folderId)}' in parents and trashed = false and mimeType != '${FOLDER}'`)
  const j = await call<{ files: DriveFile[] }>(`/files?q=${query}&fields=files(${FIELDS})&orderBy=modifiedTime desc&pageSize=${n}&${ALL}`)
  return j.files || []
}

/** Search everything the person can see in Drive by name. */
export async function search(text: string, foldersOnly = false): Promise<DriveFile[]> {
  const query = encodeURIComponent(`name contains '${q(text)}' and trashed = false` + (foldersOnly ? ` and mimeType = '${FOLDER}'` : ''))
  const j = await call<{ files: DriveFile[] }>(`/files?q=${query}&fields=files(${FIELDS})&orderBy=modifiedTime desc&pageSize=50&${ALL}`)
  return j.files || []
}

export async function sharedDrives(): Promise<Array<{ id: string; name: string }>> {
  const j = await call<{ drives: Array<{ id: string; name: string }> }>(`/drives?pageSize=50`)
  return j.drives || []
}

export async function fileInfo(id: string): Promise<DriveFile> {
  return call<DriveFile>(`/files/${encodeURIComponent(id)}?fields=${FIELDS}&supportsAllDrives=true`)
}

export async function makeFolder(name: string, parent: string): Promise<DriveFile> {
  return call<DriveFile>(`/files?fields=${FIELDS}&supportsAllDrives=true`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, mimeType: FOLDER, parents: [parent] }),
  })
}

/** Upload a file or PDF into a folder. Large files go in one resumable upload with progress (0–1). */
export async function upload(file: Blob, name: string, parent: string, onProgress?: (p: number) => void): Promise<DriveFile> {
  const t = await token()
  if (t === 'demo') { onProgress?.(1); console.info('[demo drive] uploaded', name, file.type, file.size); return fake.upload(name, file.type, parent) }
  const start = await fetch(`https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=${FIELDS}`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': file.type || 'application/octet-stream' },
    body: JSON.stringify({ name, parents: [parent] }),
  })
  const where = start.headers.get('Location')
  if (!start.ok || !where) {
    const j = await start.json().catch(() => ({}))
    if (start.status === 403 && /insufficient/i.test(JSON.stringify(j))) { cached = null; throw new DriveAccessError('no_drive') }
    throw new Error(j?.error?.message || 'Google Drive would not start the upload (' + start.status + ').')
  }
  return new Promise<DriveFile>((ok, fail) => {
    const x = new XMLHttpRequest()
    x.open('PUT', where)
    x.upload.onprogress = (e) => { if (e.lengthComputable) onProgress?.(e.loaded / e.total) }
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) { try { ok(JSON.parse(x.responseText)) } catch { fail(new Error('Uploaded, but Drive sent back something odd.')) } }
      else fail(new Error('Upload failed (' + x.status + '). Try again.'))
    }
    x.onerror = () => fail(new Error('Upload stopped. Check your connection and try again.'))
    x.send(file)
  })
}

// ---- saved in our database ----

export interface Attachment { id: number; file_id: string; name: string; url: string; mime: string; added_by: string | null }
const missing = (e: unknown) => {
  const x = e as { code?: string; message?: string } | null
  return !!x && (x.code === '42P01' || x.code === 'PGRST205' || /does not exist|could not find the table/i.test(x.message || ''))
}
export const NOT_SET_UP = 'Google Drive is not set up in the database yet (19_drive.sql).'

/** null = the table is not there yet. */
export async function listAttachments(kind: 'task' | 'content', id: number): Promise<Attachment[] | null> {
  const r = await sb.from('drive_files').select('id, file_id, name, url, mime, added_by').eq('item_kind', kind).eq('item_id', id).order('added_at')
  if (r.error) { if (missing(r.error)) return null; throw r.error }
  return (r.data || []) as Attachment[]
}
export async function attach(kind: 'task' | 'content', id: number, f: DriveFile) {
  const r = await sb.from('drive_files').insert({ item_kind: kind, item_id: id, file_id: f.id, name: f.name, url: f.webViewLink, mime: f.mimeType })
  if (r.error && r.error.code !== '23505') throw missing(r.error) ? new Error(NOT_SET_UP) : r.error
}
export async function detach(rowId: number) {
  const r = await sb.from('drive_files').delete().eq('id', rowId)
  if (r.error) throw r.error
}

export interface ClientFolder { client_key: string; folder_id: string; folder_name: string }
/** null = the table is not there yet. */
export async function clientFolder(key: string): Promise<ClientFolder | null | undefined> {
  const r = await sb.from('client_drive').select('client_key, folder_id, folder_name').eq('client_key', key).maybeSingle()
  if (r.error) { if (missing(r.error)) return null; throw r.error }
  return (r.data as ClientFolder) || undefined
}
export async function setClientFolder(key: string, f: { id: string; name: string } | null) {
  const r = f
    ? await sb.from('client_drive').upsert({ client_key: key, folder_id: f.id, folder_name: f.name, updated_at: new Date().toISOString() })
    : await sb.from('client_drive').delete().eq('client_key', key)
  if (r.error) throw missing(r.error) ? new Error(NOT_SET_UP) : r.error
}

// ---- demo mode (npm run demo): a pretend Drive kept in memory ----
const fake = (() => {
  let n = 1
  const mk = (name: string, mimeType: string, parent: string): DriveFile & { parent: string } =>
    ({ id: 'd' + n++, name, mimeType, parent, webViewLink: 'https://drive.google.com/demo/' + n, modifiedTime: new Date(Date.now() - n * 3600e3).toISOString() })
  const files: Array<DriveFile & { parent: string }> = []
  const clients = mk('Clients', FOLDER, 'root'); files.push(clients)
  for (const c of ['Sample client A', 'Sample client B']) {
    const f = mk(c, FOLDER, clients.id); files.push(f)
    files.push(mk(c + ' brand reel v2.mp4', 'video/mp4', f.id), mk(c + ' menu poster.png', 'image/png', f.id), mk(c + ' captions.docx', 'application/vnd.google-apps.document', f.id))
  }
  files.push(mk('Team handbook', 'application/vnd.google-apps.document', 'root'))
  return {
    call(path: string, init: RequestInit): unknown {
      if (path.startsWith('/drives')) return { drives: [{ id: 'shared1', name: 'Shaff Edits Team' }] }
      if (decodeURIComponent(path).includes('sharedWithMe')) return { files: [mk('Brief from client', FOLDER, 'x'), mk('Logo pack.zip', 'application/zip', 'x')] }
      if (init.method === 'POST') { const b = JSON.parse(String(init.body)); const f = mk(b.name, b.mimeType, b.parents[0]); files.push(f); return f }
      const m = decodeURIComponent(path).match(/'([^']+)' in parents/)
      if (m) {
        const list = files.filter((f) => f.parent === m[1] && (!/mimeType != /.test(decodeURIComponent(path)) || !isFolder(f)))
        return { files: /modifiedTime desc/.test(path) ? list.slice().sort((a, b) => (b.modifiedTime || '').localeCompare(a.modifiedTime || '')) : list }
      }
      const s = decodeURIComponent(path).match(/name contains '([^']*)'/)
      if (s) return { files: files.filter((f) => f.name.toLowerCase().includes(s[1].toLowerCase()) && (!/mimeType = /.test(decodeURIComponent(path)) || isFolder(f))) }
      const id = path.match(/^\/files\/([^?]+)/)
      if (id) return files.find((f) => f.id === decodeURIComponent(id[1]))
      return { files: [] }
    },
    upload(name: string, type: string, parent: string) { const f = mk(name, type || 'application/octet-stream', parent); f.modifiedTime = new Date().toISOString(); files.push(f); return f },
  }
})()
