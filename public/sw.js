// Hashed assets may be cached across releases. Navigations always prefer the network.
const CACHE_NAME = 'hdm-assets-v1.3.1'
const RANGE_BYTES = 32 * 1024
let assetQueue = Promise.resolve()

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys
      .filter((key) => key.startsWith('hdm-') && key !== CACHE_NAME)
      .map((key) => caches.delete(key)))
    await self.clients.claim()
  })())
})

async function readAsset(request) {
  const response = await fetch(request, { signal: AbortSignal.timeout(6500) })
  if (!response.ok) return response
  const body = await response.arrayBuffer()
  const headers = new Headers(response.headers)
  // fetch has already decoded the compressed body.
  headers.delete('Content-Encoding')
  headers.delete('Content-Length')
  return new Response(body, { status: response.status, headers })
}

async function readRange(url, start, end, total) {
  const response = await fetch(url, {
    headers: { Range: `bytes=${start}-${end}` },
    signal: AbortSignal.timeout(8000),
  })
  if (response.status !== 206 || response.headers.get('Content-Range') !== `bytes ${start}-${end}/${total}`) {
    throw new Error('Invalid asset range')
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.length !== end - start + 1) throw new Error('Incomplete asset range')
  return bytes
}

async function recoverAsset(path) {
  const url = '/asset-ranges/' + path.slice('/assets/'.length)
  const meta = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) })
  const total = Number(meta.headers.get('Content-Length'))
  const type = meta.headers.get('Content-Type')
  if (!meta.ok || !type || !Number.isSafeInteger(total) || total <= 0 || total > 8 * 1024 * 1024) {
    return Response.error()
  }
  const bytes = new Uint8Array(total)
  for (let start = 0; start < total; start += RANGE_BYTES) {
    const end = Math.min(start + RANGE_BYTES, total) - 1
    const range = await readRange(url, start, end, total)
      .catch(() => readRange(url, start, end, total))
    bytes.set(range, start)
  }
  return new Response(bytes, { headers: { 'Content-Type': type } })
}

async function serveAsset(request, path) {
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(request)
  if (cached) return cached

  if (/\.(js|css)$/.test(path)) {
    // The reverse proxy can stall when many uncached scripts and styles
    // share a connection. Finish each transfer before starting the next.
    const download = assetQueue.then(async () => {
      const earlier = await cache.match(request)
      if (earlier) return earlier
      const response = await readAsset(request).catch(() => recoverAsset(path))
      if (response.ok) await cache.put(request, response.clone())
      return response
    })
    assetQueue = download.catch(() => {})
    return download
  }
  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone())
  return response
}

async function serveNavigation(request) {
  const cache = await caches.open(CACHE_NAME)
  try {
    const response = await fetch(request)
    if (response.ok) await cache.put(request, response.clone())
    return response
  } catch {
    return await cache.match(request) ?? Response.error()
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (request.mode === 'navigate' && !url.pathname.startsWith('/api/')) {
    event.respondWith(serveNavigation(request))
  } else if (url.pathname.startsWith('/assets/') && !request.headers.has('Range')) {
    event.respondWith(serveAsset(request, url.pathname))
  }
})
