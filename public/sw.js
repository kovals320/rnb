// Rose&Bloom service worker: makes the app installable and shows the last loaded app shell when offline.
// Only page navigations are handled (network first). Data requests to Supabase are never touched.
const CACHE = 'rnb-shell-v3'
self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(caches.open(CACHE).then((c) => c.add('/')).catch(() => {}))
})
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { title: e.data && e.data.text() } }
  e.waitUntil(self.registration.showNotification(d.title || 'Rose&Bloom', {
    body: d.body || '', icon: '/icon-192.png', badge: '/badge-96.png', dir: 'rtl', lang: 'he', data: { url: d.url || '/' },
    tag: d.url || undefined, renotify: true, requireInteraction: true, vibrate: [200, 100, 200], timestamp: Date.now(),
  }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.location.origin).href
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if ('focus' in c) { c.navigate(url).catch(() => {}); return c.focus() }
    return self.clients.openWindow(url)
  }))
})
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        const copy = r.clone()
        caches.open(CACHE).then((c) => c.put('/', copy))
        return r
      })
      .catch(() => caches.match('/'))
  )
})
