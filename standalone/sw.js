// version and paths are generated from the static build in assets.mjs.
const prefix = 'robin-standalone-'
const cacheName = prefix + version
const urls = paths.map((path) => new URL(path, self.registration.scope).href)

self.addEventListener('install', (event) => {
  // addAll is atomic. Keep the last complete editor if an update is interrupted.
  event.waitUntil(
    caches.open(cacheName).then((cache) =>
      cache.addAll(urls.map((url) => new Request(url, { cache: 'reload', credentials: 'omit' }))),
    ),
  )
})
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return
  const url = new URL(event.request.url)
  url.search = ''
  if (url.href === self.registration.scope + 'index.html') url.href = self.registration.scope
  if (!urls.includes(url.href)) return
  event.respondWith((async () => {
    const cache = await caches.open(cacheName)
    const cached = await cache.match(url.href)
    if (cached) return cached
    const response = await fetch(url.href, { credentials: 'omit' })
    if (response.ok) await cache.put(url.href, response.clone())
    return response
  })())
})
