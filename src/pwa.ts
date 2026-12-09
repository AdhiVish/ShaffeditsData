// Phone app support: service worker, "Install app" and push notifications.
import { config } from './config'

const BASE = import.meta.env.BASE_URL

/** The browser's install offer (Android / Chrome / Edge). Caught early: it can fire before React mounts. */
let installEvent: (Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }) | null = null
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((f) => f())

export function startPwa() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e as typeof installEvent; changed() })
  window.addEventListener('appinstalled', () => { installEvent = null; changed() })
  navigator.serviceWorker.register(BASE + 'sw.js', { scope: BASE }).catch(() => { /* app still works */ })
}

export function onPwaChange(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } }

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

export const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

/** 'prompt' = we can show the install dialog, 'ios' = show Share › Add to Home Screen steps, null = nothing to do. */
export function installMode(): 'prompt' | 'ios' | null {
  if (isStandalone()) return null
  if (installEvent) return 'prompt'
  if (isIOS()) return 'ios'
  return null
}

export async function promptInstall(): Promise<boolean> {
  if (!installEvent) return false
  await installEvent.prompt()
  const { outcome } = await installEvent.userChoice
  installEvent = null; changed()
  return outcome === 'accepted'
}

/* ---------- Push notifications ---------- */

export type PushState = 'unsupported' | 'ios-install-first' | 'denied' | 'off' | 'on'

export async function pushState(): Promise<PushState> {
  if (isIOS() && !isStandalone()) return 'ios-install-first' // Apple only allows push for home-screen apps
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || import.meta.env.DEV) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await navigator.serviceWorker.getRegistration(BASE)
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

function keyBytes(b64: string) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(s, (c) => c.charCodeAt(0))
}

/** Ask permission and subscribe this device. Returns the subscription to save on the server. */
export async function subscribePush(): Promise<PushSubscriptionJSON> {
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Notifications are blocked for this site. Allow them in your browser or phone settings.' : 'Notifications were not turned on.')
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(config.vapidPublicKey) }))
  return sub.toJSON()
}

export async function unsubscribePush(): Promise<string | null> {
  const reg = await navigator.serviceWorker.getRegistration(BASE)
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return null
  const endpoint = sub.endpoint
  await sub.unsubscribe()
  return endpoint
}
