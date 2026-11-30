const CACHE = 'ippm-shell-v4';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './scripts/isvz-import-worker.js', './data/tender-details.json', './data/ted-tenders.json'];

async function cacheSuccessfulResponse(cache, request, response) {
  if (!response.ok) return response;
  try {
    await cache.put(request, response.clone());
  } catch {
    // A cache quota or storage error must not turn a successful network response into a failure.
  }
  return response;
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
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

  if (url.pathname.endsWith('/data/live-tenders.json') || url.pathname.endsWith('/data/ted-tenders.json')) {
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

  event.respondWith(
    caches.open(CACHE).then(cache => cache.match(event.request).then(hit =>
      hit || fetch(event.request).then(response => cacheSuccessfulResponse(cache, event.request, response))
        .catch(() => cache.match('./index.html'))
    ))
  );
});
