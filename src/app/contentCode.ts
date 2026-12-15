// Content codes: the title of a new idea is filled in as <Client>_<Format><NN>_<MMYYYY>, e.g. Found47_Reel01_122026.
// NN is one more than the highest number that client already has for that format (from titles like "Reel 12" or
// earlier codes), and never less than their count of ideas in that format. MMYYYY is the month the idea was made.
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

const same = (a: string, b: string) => a.replace(/[^A-Za-z0-9]/g, '').toLowerCase() === b.replace(/[^A-Za-z0-9]/g, '').toLowerCase()

/** A number written after the format word in any title: "Reel 12", "reel-07 Diwali", "Found47_Reel05_112026", "REEL#3". */
const numberIn = (title: string, format: string) => {
  let max = 0
  for (const m of title.matchAll(new RegExp(format + 's?\\s*[-_#:.]?\\s*(\\d{1,3})(?!\\d)', 'gi'))) max = Math.max(max, +m[1])
  return max
}

/** The next code for this client and format: one more than the highest reel/carousel/... number the client already has,
 *  read from their titles, and never less than their count of ideas in that format. `except`: the entry being renamed. */
export function nextCode(all: ContentEntry[], client: string, format: string, except: number | null = null, month = mmyyyy()): string {
  const slug = clientSlug(client)
  if (!slug || !FORMATS.includes(format)) return ''
  let ideas = 0 // this client's ideas in this format, whatever their titles
  let max = 0 // the highest number already in a title
  for (const x of all) {
    if (x.id === except) continue
    const mine = same(x.client, client) || CODE_RE.exec(x.title.trim())?.[1].toLowerCase() === slug.toLowerCase()
    if (!mine) continue
    if (x.kind === 'ideation' && x.format.toLowerCase() === format.toLowerCase()) ideas++
    max = Math.max(max, numberIn(x.title, format))
  }
  return slug + '_' + format + String(Math.max(ideas, max) + 1).padStart(2, '0') + '_' + month
}
