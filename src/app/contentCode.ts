// Content codes: the title of a new idea is filled in as <Client>_<Format><NN>_<MMYYYY>, e.g. Found47_Reel01_122026.
// NN counts that client's ideas of that format in that month (01, 02, ...); MMYYYY is the month the idea was made.
// A title someone typed themselves is never replaced.
import type { ContentEntry } from '../types'
import { FORMATS } from './lib'

const CODE_RE = new RegExp('^([A-Za-z0-9]+)_(' + FORMATS.join('|') + ')(\\d{2,})_(\\d{6})$')

/** "Shaff Edits" -> "ShaffEdits", "Found 47" -> "Found47". */
export const clientSlug = (client: string) => client.replace(/[^A-Za-z0-9]/g, '')

export const mmyyyy = (d = new Date()) => String(d.getMonth() + 1).padStart(2, '0') + d.getFullYear()

/** Empty, or still a code made by the app: safe to (re)fill. */
export const isAutoTitle = (title: string) => !title.trim() || CODE_RE.test(title.trim())

/** The month already in a code, so changing the format keeps it. */
export const codeMonth = (title: string) => CODE_RE.exec(title.trim())?.[4] || null

/** The next free code for this client, format and month. `except`: the entry being renamed. '' without a client. */
export function nextCode(all: ContentEntry[], client: string, format: string, except: number | null = null, month = mmyyyy()): string {
  const slug = clientSlug(client)
  if (!slug || !FORMATS.includes(format)) return ''
  let max = 0
  for (const x of all) {
    if (x.id === except) continue
    const m = CODE_RE.exec(x.title.trim())
    if (m && m[1].toLowerCase() === slug.toLowerCase() && m[2] === format && m[4] === month) max = Math.max(max, +m[3])
  }
  return slug + '_' + format + String(max + 1).padStart(2, '0') + '_' + month
}
