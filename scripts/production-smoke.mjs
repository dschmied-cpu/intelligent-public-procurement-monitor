const BASE_URL = (process.env.IPPM_BASE_URL || 'https://dschmied-cpu.github.io/intelligent-public-procurement-monitor').replace(/\/+$/, '');
const targets = [
  { path: '/', kind: 'html' },
  { path: '/manifest.webmanifest', kind: 'manifest' },
  { path: '/sw.js', kind: 'worker' },
  { path: '/icons/icon.svg', kind: 'svg' },
  { path: '/icons/icon-maskable.svg', kind: 'maskable-svg' },
  { path: '/icons/apple-touch-icon.png', kind: 'png' },
  { path: '/data/live-tenders.json', kind: 'feed' },
  { path: '/data/ted-tenders.json', kind: 'feed' },
  { path: '/data/monitoring-status.json', kind: 'health' }
];

async function request(path) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await fetch(BASE_URL + path, {
        cache: 'no-store',
        redirect: 'follow',
        signal: AbortSignal.timeout(15000)
      });
      if (response.ok) return response;
      lastError = new Error(path + ': HTTP ' + response.status);
      // A just-published Pages asset can briefly return 404 while the CDN propagates.
      if (response.status !== 404 && response.status !== 429 && response.status < 500) throw lastError;
    } catch (error) {
      if (error === lastError) throw error;
      lastError = error;
    }
    if (attempt < 3) await new Promise(resolve => setTimeout(resolve, attempt * 5000));
  }
  throw lastError || new Error(path + ': endpoint unavailable');
}

for (const target of targets) {
  const response = await request(target.path);
  if (target.kind === 'png') {
    const bytes = new Uint8Array(await response.arrayBuffer());
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (signature.some((value, index) => bytes[index] !== value)) {
      throw new Error('Production iOS home-screen icon is not a valid PNG.');
    }
  } else {
    const body = await response.text();
    if (target.kind === 'html' &&
        (!body.includes('<title>IPPM – Intelligent Public Procurement Monitor</title>') ||
         !body.includes('apple-mobile-web-app-capable') || !body.includes('apple-touch-icon.png') || !body.includes("img-src 'self' data:"))) {
      throw new Error('Production HTML is missing the IPPM title or iOS installation metadata.');
    }
    if (target.kind === 'manifest') {
      const manifest = JSON.parse(body);
      if (!manifest.name || !manifest.start_url ||
          !manifest.icons?.some(icon => icon.src === './icons/icon.svg') ||
          !manifest.icons?.some(icon => icon.src === './icons/icon-192.png' && icon.sizes === '192x192') ||
          !manifest.icons?.some(icon => icon.src === './icons/icon-512.png' && icon.sizes === '512x512') ||
          !manifest.icons?.some(icon => icon.src === './icons/apple-touch-icon.png') ||
          !manifest.icons?.some(icon => icon.src === './icons/icon-maskable.svg' && icon.purpose === 'maskable')) {
        throw new Error('Production PWA manifest is incomplete.');
      }
    }
    if (target.kind === 'worker' &&
        (!body.includes('ippm-shell-v13') || !body.includes("addEventListener('fetch'") || !body.includes("'./scripts/tender-state.js'") || !body.includes("'./scripts/isvz-tender-mapper.js'") || !body.includes("'./src/app.js'") || !body.includes("'./css/app.css'") || !body.includes("'./icons/icon-maskable.svg'") || !body.includes('X-IPPM-Offline'))) {
      throw new Error('Production service worker is missing expected runtime handlers.');
    }
    if ((target.kind === 'svg' || target.kind === 'maskable-svg') &&
        (!body.includes('<svg') || !body.includes('viewBox="0 0 180 180"'))) {
      throw new Error('Production SVG application icon is invalid.');
    }
    if (target.kind === 'maskable-svg' && !body.includes('#123c2b')) {
      throw new Error('Production maskable PWA icon is missing its expected full-bleed background.');
    }
    if (target.kind === 'health') {
      const health = JSON.parse(body);
      if (health.schemaVersion !== 1 || !health.sources ||
          !['hlidac', 'ted', 'isvz'].every(key => health.sources[key]?.label && health.sources[key]?.state)) {
        throw new Error('Production monitoring health snapshot is missing a source or has an invalid schema.');
      }
      for (const [key, source] of Object.entries(health.sources)) {
        if (source.lastSuccessAt && !Number.isFinite(Date.parse(source.lastSuccessAt))) {
          throw new Error('Production monitoring health has an invalid lastSuccessAt for ' + key + '.');
        }
        if (source.lastAttemptAt && !Number.isFinite(Date.parse(source.lastAttemptAt))) {
          throw new Error('Production monitoring health has an invalid lastAttemptAt for ' + key + '.');
        }
      }
      console.log(target.path + ': sources=' + Object.keys(health.sources).join(', ') + '; updatedAt=' + health.updatedAt);
    }
    if (target.kind === 'feed') {
      const feed = JSON.parse(body);
      if (feed.schemaVersion !== 1 || !Array.isArray(feed.records) ||
          Number(feed.count) !== feed.records.length || !feed.fetchedAt) {
        throw new Error(target.path + ': invalid feed schema or count.');
      }
      const fetchedAt = Date.parse(feed.fetchedAt);
      if (!Number.isFinite(fetchedAt)) throw new Error(target.path + ': invalid fetchedAt timestamp.');
      if (Date.now() - fetchedAt > 5 * 24 * 60 * 60 * 1000) {
        console.warn('::warning::' + target.path + ' feed is older than five days: ' + feed.fetchedAt);
      }
      for (const record of feed.records) {
        if (!record.id || !record.title || !/^https:\/\//i.test(String(record.url || ''))) {
          throw new Error(target.path + ': record is missing a source ID, title or HTTPS URL.');
        }
      }
      console.log(target.path + ': ' + feed.records.length + ' records; fetchedAt=' + feed.fetchedAt);
    }
  }
  console.log(target.path + ': HTTP ' + response.status + ' OK');
}

// Verify the deployed ISVZ Edge Function itself with a tiny Range request.
// This checks the live CORS-independent server path without downloading the archive.
const ISVZ_PROXY_URL = process.env.ISVZ_ARCHIVE_URL ||
  'https://frwzuqwcugghpiysxfbo.supabase.co/functions/v1/isvz-archive?forceFunctionRegion=eu-central-1';
const proxyRange = await fetch(ISVZ_PROXY_URL, {
  headers: { Range: 'bytes=0-31' },
  cache: 'no-store',
  signal: AbortSignal.timeout(30000)
});
if (proxyRange.status !== 206) {
  const detail = (await proxyRange.text()).slice(0, 400);
  throw new Error('ISVZ Edge Function Range check failed: HTTP ' + proxyRange.status + ' · ' + detail);
}
const rangeArchiveName = proxyRange.headers.get('x-archive-name') || '';
if (proxyRange.headers.get('x-sb-edge-region') !== 'eu-central-1' ||
    !/^bytes 0-31\/\d+$/.test(proxyRange.headers.get('content-range') || '') ||
    !/^VZ-(0[1-9]|1[0-2])-\d{4}\.zip$/.test(rangeArchiveName)) {
  throw new Error('ISVZ Edge Function returned invalid Range metadata.');
}
const zipPrefix = new Uint8Array(await proxyRange.arrayBuffer());
if (zipPrefix.length !== 32 || zipPrefix[0] !== 0x50 || zipPrefix[1] !== 0x4b ||
    zipPrefix[2] !== 0x03 || zipPrefix[3] !== 0x04) {
  throw new Error('ISVZ Edge Function did not return the expected ZIP signature for bytes 0-31.');
}
console.log('ISVZ proxy Range: HTTP 206 · ' + rangeArchiveName + ' · 32 bytes verified');

const proxyHead = await fetch(ISVZ_PROXY_URL, {
  method: 'HEAD',
  cache: 'no-store',
  signal: AbortSignal.timeout(20000)
});
if (!proxyHead.ok || proxyHead.headers.get('x-sb-edge-region') !== 'eu-central-1' ||
    !(proxyHead.headers.get('content-type') || '').toLowerCase().includes('application/zip')) {
  throw new Error('ISVZ Edge Function HEAD check failed: HTTP ' + proxyHead.status);
}
const archiveName = proxyHead.headers.get('x-archive-name') || '';
if (!/^VZ-(0[1-9]|1[0-2])-\d{4}\.zip$/.test(archiveName) ||
    !proxyHead.headers.get('content-disposition')) {
  throw new Error('ISVZ Edge Function did not expose the selected archive filename.');
}
console.log('ISVZ proxy HEAD: ' + archiveName + ' · HTTP ' + proxyHead.status);
console.log('Production smoke test passed.');
