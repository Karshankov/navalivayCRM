const CACHE_NAME = 'navalivay-storefront-v1'
const MAX_ENTRIES = 450

function isCacheableStorefrontRequest(request) {
  if (request.method !== 'GET') return false
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return false
  if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/')) return false
  if (url.pathname === '/' || url.pathname === '/index.html') return false

  return (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/fonts/') ||
    url.pathname.startsWith('/shortcuts/') ||
    url.pathname.startsWith('/filters/') ||
    url.pathname.startsWith('/uploads/')
  )
}

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

async function trimCacheIfNeeded(cache) {
  try {
    const keys = await cache.keys()
    if (keys.length > MAX_ENTRIES) {
      const overflow = keys.length - MAX_ENTRIES
      for (let i = 0; i < overflow; i++) {
        await cache.delete(keys[i])
      }
    }
  } catch {
    /* best-effort */
  }
}

self.addEventListener('fetch', (event) => {
  if (!isCacheableStorefrontRequest(event.request)) return

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request)
      if (cached) return cached

      const response = await fetch(event.request)
      if (response && response.ok && response.type === 'basic') {
        void cache.put(event.request, response.clone()).then(() => trimCacheIfNeeded(cache))
      }
      return response
    }),
  )
})
