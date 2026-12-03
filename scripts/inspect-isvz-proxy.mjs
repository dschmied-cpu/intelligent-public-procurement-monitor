#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';

const DEFAULT_ENDPOINT = 'https://frwzuqwcugghpiysxfbo.supabase.co/functions/v1/isvz-archive?forceFunctionRegion=eu-central-1';
const MAX_ARCHIVE_BYTES = 512 * 1024 * 1024;
const ZIP_PREFIX = [0x50, 0x4b, 0x03, 0x04];

export function parseArgs(argv) {
  const options = { month: null, output: 'isvz-proxy-inspection.json' };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--month') options.month = argv[++index] || null;
    else if (arg === '--output') options.output = argv[++index] || options.output;
    else throw new Error('Neznámý argument: ' + arg);
  }
  if (options.month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(options.month)) {
    throw new Error('Měsíc musí mít formát YYYY-MM.');
  }
  return options;
}

export function buildEndpoint(base, month) {
  const url = new URL(base);
  if (month) url.searchParams.set('month', month);
  return url.toString();
}

export function validateHead(response) {
  if (response.status !== 200) throw new Error('ISVZ proxy HEAD selhal: HTTP ' + response.status);
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (!type.includes('application/zip')) throw new Error('Proxy nepotvrdila ZIP Content-Type.');
  const archiveName = response.headers.get('x-archive-name') || '';
  const size = Number(response.headers.get('content-length'));
  if (!/^VZ-(0[1-9]|1[0-2])-\d{4}\.zip$/.test(archiveName)) throw new Error('Proxy nevrátila platný X-Archive-Name.');
  if (!Number.isSafeInteger(size) || size < 22 || size > MAX_ARCHIVE_BYTES) {
    throw new Error('Velikost archivu chybí, je neplatná nebo překračuje limit 512 MiB.');
  }
  if ((response.headers.get('accept-ranges') || '').toLowerCase() !== 'bytes') {
    throw new Error('Oficiální archiv nepotvrdil podporu HTTP Range.');
  }
  return {
    archiveName,
    archiveMonth: archiveName.match(/^VZ-(\d{2})-(\d{4})\.zip$/).slice(1).reverse().join('-'),
    archiveBytes: size,
    contentType: type,
    etag: response.headers.get('etag'),
    lastModified: response.headers.get('last-modified')
  };
}

export async function inspectProxy({ endpoint = DEFAULT_ENDPOINT, month = null, fetchImpl = fetch }) {
  const url = buildEndpoint(endpoint, month);
  const head = await fetchImpl(url, { method: 'HEAD', cache: 'no-store' });
  const metadata = validateHead(head);
  if (month && metadata.archiveMonth !== month) {
    throw new Error('Proxy vrátila jiný archiv, než byl požadován: ' + metadata.archiveMonth);
  }

  const probe = await fetchImpl(url, {
    method: 'GET',
    headers: { Range: 'bytes=0-31' },
    cache: 'no-store'
  });
  if (probe.status !== 206) {
    await probe.body?.cancel().catch(() => {});
    throw new Error('Range probe očekával HTTP 206, obdržel ' + probe.status);
  }
  const contentRange = probe.headers.get('content-range') || '';
  const expectedRange = 'bytes 0-31/' + metadata.archiveBytes;
  if (contentRange !== expectedRange) {
    await probe.body?.cancel().catch(() => {});
    throw new Error('Neplatný Content-Range: ' + contentRange + '; očekáváno ' + expectedRange);
  }
  if (!probe.body) throw new Error('Range probe nemá čitelné tělo odpovědi.');

  const reader = probe.body.getReader();
  const chunks = [];
  let received = 0;
  try {
    while (received < 32) {
      const part = await reader.read();
      if (part.done) break;
      received += part.value.byteLength;
      if (received > 32) throw new Error('Range probe překročil limit 32 bajtů; tělo bylo zrušeno.');
      chunks.push(part.value);
    }
    if (received === 32) await reader.cancel();
  } catch (error) {
    await reader.cancel(error).catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  if (received !== 32) throw new Error('Range probe nevrátil přesně 32 bajtů.');

  const bytes = new Uint8Array(32);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (!ZIP_PREFIX.every((value, index) => bytes[index] === value)) {
    throw new Error('Odpověď nemá očekávanou ZIP lokální signaturu.');
  }
  return {
    ...metadata,
    headStatus: head.status,
    rangeStatus: probe.status,
    rangeBytes: bytes.byteLength,
    zipSignature: Array.from(bytes.slice(0, 4), value => value.toString(16).padStart(2, '0')).join(' '),
    inspectedAt: new Date().toISOString(),
    downloadedBytes: bytes.byteLength,
    fullArchiveDownloaded: false,
    published: false
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const report = await inspectProxy({ month: options.month });
  const serialized = JSON.stringify(report, null, 2) + '\n';
  await writeFile(options.output, serialized, 'utf8');
  process.stdout.write(serialized);
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  main().catch(error => {
    process.stderr.write('ISVZ proxy inspection failed: ' + error.message + '\n');
    process.exitCode = 1;
  });
}
