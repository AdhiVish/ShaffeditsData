// Shaff Edits Tracker service worker: makes the app installable, opens instantly
// (cached app files), and shows push notifications even when the app is closed.
const CACHE = 'shaff-v3'
const BASE = new URL(self.registration.scope).pathname // e.g. /Shaff-tracker/

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.add(BASE)).catch(() => {}))
  self.skipWaiting()
})

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k)
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return // Supabase, Google, fonts: straight to the network
  // Pages: always try the network first so updates show at once; offline = last copy.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      const copy = res.clone()
      caches.open(CACHE).then((c) => c.put(BASE, copy))
      return res
    }).catch(() => caches.match(BASE)))
    return
  }
  // Built files have a hash in their name, and icons a version (icon-192-v3.png): rename icons when they change.
  if (url.pathname.startsWith(BASE + 'assets/') || url.pathname.startsWith(BASE + 'icons/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
      return res
    })))
  }
})

// Push: { title, body, url, tag }
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { body: e.data && e.data.text() } }
  e.waitUntil(self.registration.showNotification(d.title || 'Shaff Edits Tracker', {
    body: d.body || '',
    tag: d.tag || undefined,
    icon: BASE + 'icons/icon-192-v3.png',
    badge: BASE + 'icons/favicon-64-v3.png',
    data: { url: d.url || BASE },
  }))
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const target = new URL(e.notification.data && e.notification.data.url || BASE, self.registration.scope).href
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { await w.focus(); return w.navigate(target) }
    }
    return self.clients.openWindow(target)
  })())
})
