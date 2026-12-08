// Records this visit's sign-in time, keeps "last seen" fresh while the tracker is open,
// and records sign-out. Needs supabase/05_activity.sql; does nothing if it isn't there yet.
import { useEffect, useRef } from 'react'
import * as api from '../supa'
import type { Profile } from '../types'

const KEY = 'shaff-visit'
const PING_MS = 2 * 60 * 1000

/** Short device label, e.g. "Phone · Chrome" or "Windows · Edge". */
export function deviceLabel(ua = navigator.userAgent): string {
  const os = /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet')
    : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Other'
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''
  return (os + (br ? ' · ' + br : '')).slice(0, 40)
}

/** Starts (or, after a reload, continues) this visit. Returns a ref to its id. */
export function useVisitLog(me: Profile, ready: boolean) {
  const id = useRef<number | null>(null)
  useEffect(() => {
    if (!ready) return
    let stop = false
    ;(async () => {
      try {
        const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null') as { uid: string; id: number } | null
        if (saved && saved.uid === me.id) id.current = saved.id
        else {
          id.current = await api.sessionStart(deviceLabel())
          if (id.current && !stop) sessionStorage.setItem(KEY, JSON.stringify({ uid: me.id, id: id.current }))
        }
        if (id.current) api.sessionPing(id.current).catch(() => {})
      } catch { /* activity log not set up yet */ }
    })()
    const ping = () => { if (id.current && !document.hidden) api.sessionPing(id.current).catch(() => {}) }
    const iv = setInterval(ping, PING_MS)
    document.addEventListener('visibilitychange', ping)
    return () => { stop = true; clearInterval(iv); document.removeEventListener('visibilitychange', ping) }
  }, [ready, me.id])
  return id
}

/** Record sign-out (call before signing out). */
export async function endVisit(id: { current: number | null }) {
  try { if (id.current) await api.sessionEnd(id.current) } catch { /* not set up yet */ }
  sessionStorage.removeItem(KEY)
}
