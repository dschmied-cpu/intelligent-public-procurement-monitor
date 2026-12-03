import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEndpoint, parseArgs, validateHead, inspectProxy } from '../scripts/inspect-isvz-proxy.mjs';

function headers(values) {
  return new Headers(values);
}

function headResponse(archiveName = 'VZ-10-2026.zip', size = '1000') {
  return {
    status: 200,
    headers: headers({
      'content-type': 'application/zip',
      'content-length': size,
      'x-archive-name': archiveName,
      'accept-ranges': 'bytes'
    })
  };
}

function zipPrefixResponse(bytes = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, ...new Array(28).fill(0)]), total = '1000') {
  return new Response(bytes, {
    status: 206,
    headers: { 'content-range': 'bytes 0-31/' + total }
  });
}

test('inspection arguments validate monthly and allowlisted annual archives', () => {
  assert.deepEqual(parseArgs(['--month', '2026-10', '--output', 'report.json']), {
    month: '2026-10', annualYear: null, output: 'report.json'
  });
  assert.deepEqual(parseArgs(['--annual-year', '2025']), {
    month: null, annualYear: '2025', output: 'isvz-proxy-inspection.json'
  });
  assert.throws(() => parseArgs(['--month', '2026-13']), /YYYY-MM/);
  assert.throws(() => parseArgs(['--annual-year', '2024']), /2025/);
  assert.throws(() => parseArgs(['--month', '2026-10', '--annual-year', '2025']), /buď --month/);
  assert.throws(() => parseArgs(['--unknown']), /Neznámý argument/);
});

test('month and annual query parameters are encoded without changing the fixed proxy origin', () => {
  const monthly = new URL(buildEndpoint('https://example.test/proxy?forceFunctionRegion=eu-central-1', '2026-10'));
  assert.equal(monthly.origin, 'https://example.test');
  assert.equal(monthly.searchParams.get('forceFunctionRegion'), 'eu-central-1');
  assert.equal(monthly.searchParams.get('month'), '2026-10');

  const annual = new URL(buildEndpoint('https://example.test/proxy?forceFunctionRegion=eu-central-1', null, '2025'));
  assert.equal(annual.searchParams.get('annualYear'), '2025');
  assert.equal(annual.searchParams.has('month'), false);
});

test('HEAD metadata validates a bounded monthly ZIP with Range support', () => {
  const metadata = validateHead({
    status: 200,
    headers: headers({
      'content-type': 'application/zip',
      'content-length': '27619653',
      'x-archive-name': 'VZ-10-2026.zip',
      'accept-ranges': 'bytes',
      etag: '"abc"'
    })
  });
  assert.equal(metadata.archiveMonth, '2026-10');
  assert.equal(metadata.archiveYear, null);
  assert.equal(metadata.archiveBytes, 27619653);
  assert.throws(() => validateHead({ status: 404, headers: headers({}) }), /HTTP 404/);
});

test('HEAD metadata validates the exact official 2025 annual archive', () => {
  const metadata = validateHead(headResponse('VZ-2025_rocni.zip', '1500000000'), 'VZ-2025_rocni.zip');
  assert.equal(metadata.archiveName, 'VZ-2025_rocni.zip');
  assert.equal(metadata.archiveYear, '2025');
  assert.equal(metadata.archiveMonth, null);
  assert.equal(metadata.archiveBytes, 1500000000);
  assert.throws(() => validateHead(headResponse('VZ-2024_rocni.zip'), 'VZ-2025_rocni.zip'), /jiný archiv/);
});

test('proxy diagnostic downloads only 32 bytes and verifies the monthly ZIP signature', async () => {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    calls.push(init);
    return init.method === 'HEAD' ? headResponse() : zipPrefixResponse();
  };
  const report = await inspectProxy({ endpoint: 'https://example.test/proxy', month: '2026-10', fetchImpl });
  assert.equal(report.archiveMonth, '2026-10');
  assert.equal(report.downloadedBytes, 32);
  assert.equal(report.fullArchiveDownloaded, false);
  assert.equal(report.published, false);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, 'HEAD');
  assert.equal(calls[1].headers.Range, 'bytes=0-31');
});

test('proxy diagnostic downloads only 32 bytes from the allowlisted annual archive', async () => {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    calls.push(init);
    return init.method === 'HEAD'
      ? headResponse('VZ-2025_rocni.zip', '1500000000')
      : zipPrefixResponse(undefined, '1500000000');
  };
  const report = await inspectProxy({ endpoint: 'https://example.test/proxy', annualYear: '2025', fetchImpl });
  assert.equal(report.archiveName, 'VZ-2025_rocni.zip');
  assert.equal(report.archiveYear, '2025');
  assert.equal(report.archiveBytes, 1500000000);
  assert.equal(report.downloadedBytes, 32);
  assert.equal(report.fullArchiveDownloaded, false);
  assert.equal(report.published, false);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].method, 'HEAD');
  assert.equal(calls[1].headers.Range, 'bytes=0-31');
});

test('proxy diagnostic rejects mismatched archive month', async () => {
  const fetchImpl = async () => headResponse('VZ-09-2026.zip');
  await assert.rejects(inspectProxy({ endpoint: 'https://example.test/proxy', month: '2026-10', fetchImpl }), /jiný archivní měsíc/);
});

test('proxy diagnostic cancels oversized bodies and rejects invalid ZIP signatures', async () => {
  const oversized = async (_url, init) => init.method === 'HEAD'
    ? headResponse()
    : zipPrefixResponse(new Uint8Array(64));
  await assert.rejects(inspectProxy({ endpoint: 'https://example.test/proxy', month: '2026-10', fetchImpl: oversized }), /překročil limit 32 bajtů/);

  const invalidSignature = async (_url, init) => init.method === 'HEAD'
    ? headResponse()
    : zipPrefixResponse(new Uint8Array(32));
  await assert.rejects(inspectProxy({ endpoint: 'https://example.test/proxy', month: '2026-10', fetchImpl: invalidSignature }), /ZIP lokální signaturu/);
});
