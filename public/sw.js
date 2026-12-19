// Hashed assets may be cached across releases. Navigations always prefer the network.
const CACHE_NAME = 'hdm-assets-v1.4.0'
const RANGE_BYTES = 32 * 1024
let rangeQueue = Promise.resolve()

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

async function retryTransfer(transfer) {
  try {
    return await transfer()
  } catch {
    return transfer()
  }
}

async function readAsset(request, timeout = 6500) {
  const response = await fetch(request, { signal: AbortSignal.timeout(timeout) })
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
  const { total, type } = await retryTransfer(async () => {
    const meta = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) })
    const total = Number(meta.headers.get('Content-Length'))
    const type = meta.headers.get('Content-Type')
    if (!meta.ok || !type || !Number.isSafeInteger(total) || total <= 0 || total > 8 * 1024 * 1024) {
      throw new Error('Invalid asset metadata')
    }
    return { total, type }
  })
  const bytes = new Uint8Array(total)
  for (let start = 0; start < total; start += RANGE_BYTES) {
    const end = Math.min(start + RANGE_BYTES, total) - 1
    // Keep recovery transfers from contending for the same connection.
    const range = rangeQueue.then(() => retryTransfer(() => readRange(url, start, end, total)))
    rangeQueue = range.catch(() => {})
    bytes.set(await range, start)
  }
  return new Response(bytes, { headers: { 'Content-Type': type } })
}

async function serveAsset(request, path) {
  const cache = await caches.open(CACHE_NAME)
  const cached = await cache.match(request)
  if (cached) return cached

  let response
  if (/\.(js|css)$/.test(path)) {
    try {
      response = await readAsset(request)
    } catch {
      response = await recoverAsset(path)
    }
  } else {
    response = await fetch(request)
  }
  if (response.ok) await cache.put(request, response.clone())
  return response
}

async function serveNavigation(request) {
  const cache = await caches.open(CACHE_NAME)
  try {
    const response = await retryTransfer(async () => {
      const current = await readAsset(request, 7000)
      if ([502, 503, 504].includes(current.status)) {
        await current.body?.cancel()
        throw new Error('Frontend gateway unavailable')
      }
      return current
    })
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
