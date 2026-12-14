const CACHE = 'ippm-shell-v13';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon.svg', './icons/icon-maskable.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png', './scripts/tender-state.js', './src/app.js', './css/app.css', './scripts/isvz-tender-mapper.js', './scripts/isvz-import-worker.js', './data/tender-details.json', './data/ted-tenders.json', './data/monitoring-status.json'];
// Application files are network-first so installed PWAs receive releases on their next launch.
const FRESH_PATHS = ['/index.html', '/manifest.webmanifest', '/scripts/tender-state.js', '/src/app.js', '/css/app.css', '/scripts/isvz-tender-mapper.js', '/scripts/isvz-import-worker.js', '/data/tender-details.json'];
const NETWORK_TIMEOUT_MS = 6000;

async function cacheSuccessfulResponse(cache, request, response) {
  if (!response.ok) return response;
  try {
    await cache.put(request, response.clone());
  } catch {
    // A cache quota or storage error must not turn a successful network response into a failure.
  }
  return response;
}

function isFreshRequest(request, url) {
  return request.mode === 'navigate' || url.pathname.endsWith('/') || FRESH_PATHS.some(path => url.pathname.endsWith(path));
}

function timeoutSignal() {
  return typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(NETWORK_TIMEOUT_MS)
    : undefined;
}

// Only navigations may fall back to the app shell. Assets must use their exact cached response.
async function cachedCopy(cache, request) {
  const exact = await cache.match(request, { ignoreSearch: true });
  if (exact || request.mode !== 'navigate') return exact;
  return cache.match('./index.html');
}

function unavailableAssetResponse() {
  return new Response('Požadovaný soubor aplikace není dostupný. Zkontrolujte připojení a obnovte stránku.', {
    status: 503,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-IPPM-Offline': 'unavailable'
    }
  });
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const navigation = request.mode === 'navigate';
    const response = await fetch(navigation ? request.url : request, {
      cache: 'no-cache',
      credentials: 'same-origin',
      signal: timeoutSignal()
    });
    if (navigation && response.redirected) return await fetch(request);
    if (!response.ok) return (await cachedCopy(cache, request)) || response;
    return await cacheSuccessfulResponse(cache, request, response);
  } catch {
    const cached = await cachedCopy(cache, request);
    if (cached) return cached;
    return unavailableAssetResponse();
  }
}

self.addEventListener('install', event => {
  // cache: 'reload' bypasses the HTTP cache so a new worker never precaches a stale shell.
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS.map(path => new Request(path, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => key.startsWith('ippm-') && key !== CACHE).map(key => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  if (url.pathname.endsWith('/data/live-tenders.json') || url.pathname.endsWith('/data/ted-tenders.json') || url.pathname.endsWith('/data/monitoring-status.json')) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' }).then(async response => {
        const cache = await caches.open(CACHE);
        return cacheSuccessfulResponse(cache, event.request, response);
      }).catch(async () => {
        const cache = await caches.open(CACHE);
        const cached = await cache.match(event.request);
        if (cached) {
          const headers = new Headers(cached.headers);
          headers.set('X-IPPM-Offline', 'cached');
          return new Response(cached.body, {
            status: cached.status,
            statusText: cached.statusText,
            headers
          });
        }
        return new Response(
          JSON.stringify({ schemaVersion: 1, count: 0, records: [], offline: true }),
          {
            status: 503,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
              'X-IPPM-Offline': 'unavailable'
            }
          }
        );
      })
    );
    return;
  }

  if (isFreshRequest(event.request, url)) {
    event.respondWith(networkFirst(event.request));
    return;
  }

  event.respondWith(
    caches.open(CACHE).then(cache => cache.match(event.request).then(hit =>
      hit || fetch(event.request).then(response => cacheSuccessfulResponse(cache, event.request, response))
        .catch(async () => (await cachedCopy(cache, event.request)) || unavailableAssetResponse())
    ))
  );
});
