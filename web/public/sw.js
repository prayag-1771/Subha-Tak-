// The room phone keeps working through a weak connection: pages and fonts come from the cache when the
// network is slow or gone. Readings, forecasts and alarms are never cached: they come from the API, which is
// on another origin and passes straight through.
const CACHE = 'subahtak-v1'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const fresh = async (req, key = req) => {
  const cache = await caches.open(CACHE)
  try {
    const res = await fetch(req)
    if (res.ok) cache.put(key, res.clone())
    return res
  } catch (err) {
    const hit = await cache.match(key)
    if (hit) return hit
    throw err
  }
}

const kept = async (req) => {
  const cache = await caches.open(CACHE)
  const hit = await cache.match(req)
  if (hit) return hit
  const res = await fetch(req)
  if (res.ok || res.type === 'opaque') cache.put(req, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin === self.location.origin) {
    // every page is the same app shell
    if (req.mode === 'navigate') return e.respondWith(fresh(req, '/index.html'))
    // file names carry a content hash, and the voice clips never change
    if (url.pathname.startsWith('/assets/') || url.pathname.endsWith('.mp3') || url.pathname.startsWith('/icons/')) return e.respondWith(kept(req))
    return e.respondWith(fresh(req))
  }
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') return e.respondWith(kept(req))
})
