// Unsent edits to tasks and content. Each change is kept for this tab (sessionStorage) until the database
// has it, so a quick refresh or a dropped connection does not lose it.
import * as api from '../supa'

type Patches<P> = Record<number, Partial<P>>
const RETRY = 5000
const KEEP = 36e5 // leftovers older than an hour are not sent: someone may have changed the item since

const codeOf = (e: unknown) => String((e as { code?: unknown })?.code || '')
const textOf = (e: unknown) => String((e as Error)?.message || '')
/** Sign-in expired: renew it and try again. */
const expired = (e: unknown) => /^PGRST30/.test(codeOf(e)) || /jwt expired/i.test(textOf(e))
/** The database said no (trying again will not help). Anything else is the connection or a busy server. */
const refused = (e: unknown) => textOf(e) === 'Not allowed' || (!!codeOf(e) && !/^(PGRST00|PGRST30|08|53|57|40)/.test(codeOf(e)))

export class Outbox<P> {
  private waiting: Patches<P> = {}
  private sending: Patches<P> = {}
  private timer: number | undefined
  private run: Promise<boolean> | null = null
  private told = false
  /** Goes up with every edit and every save: a list read before that is out of date. */
  seq = 0

  constructor(
    private key: string,
    private send: (id: number, patch: Partial<P>) => Promise<void>,
    private on: { saved: (id: number) => void; offline: () => void; refused: (why: string) => void },
  ) {
    try {
      const s = JSON.parse(sessionStorage.getItem(key) || 'null')
      if (s && Date.now() - s.at < KEEP) this.waiting = s.items
    } catch { /* nothing kept */ }
  }

  /** Everything not saved yet, by id. */
  unsent(): Patches<P> {
    const all: Patches<P> = { ...this.sending }
    for (const id of Object.keys(this.waiting)) all[+id] = { ...all[+id], ...this.waiting[+id] }
    return all
  }
  busy() { return Object.keys(this.waiting).length + Object.keys(this.sending).length > 0 }

  private keep() {
    try {
      if (this.busy()) sessionStorage.setItem(this.key, JSON.stringify({ at: Date.now(), items: this.unsent() }))
      else sessionStorage.removeItem(this.key)
    } catch { /* storage full or blocked: still sent from memory */ }
  }
  private later(ms: number) { clearTimeout(this.timer); this.timer = window.setTimeout(() => { this.flush() }, ms) }

  queue(id: number, patch: Partial<P>, wait = 500) {
    this.waiting[id] = { ...this.waiting[id], ...patch }
    this.seq++
    this.keep()
    this.later(wait)
  }
  /** The item is being deleted: forget its edits. */
  drop(id: number) { delete this.waiting[id]; this.keep() }

  /** Send everything now. True when all of it was saved. */
  async flush(): Promise<boolean> {
    clearTimeout(this.timer)
    if (this.run) { const ok = await this.run; if (!Object.keys(this.waiting).length) return ok }
    if (this.run) return this.run // someone else waiting on the same run started the next one
    this.run = this.sendAll()
    try { return await this.run } finally { this.run = null }
  }

  private async sendAll(): Promise<boolean> {
    this.sending = this.waiting
    this.waiting = {}
    let ok = true, offline = false
    for (const k of Object.keys(this.sending)) {
      const id = +k, patch = this.sending[id]
      try {
        try { await this.send(id, patch) } catch (e) {
          if (!expired(e)) throw e
          await api.sb.auth.refreshSession()
          await this.send(id, patch)
        }
        this.told = false
        this.on.saved(id)
      } catch (e) {
        ok = false
        if (refused(e)) this.on.refused(textOf(e))
        else { offline = true; this.waiting[id] = { ...patch, ...this.waiting[id] } }
      }
      delete this.sending[id]
      this.seq++
      this.keep()
    }
    if (offline) { this.later(RETRY); if (!this.told) { this.told = true; this.on.offline() } }
    return ok
  }
}
