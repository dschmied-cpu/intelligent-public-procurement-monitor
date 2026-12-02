import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEndpoint, parseArgs, validateHead, inspectProxy } from '../scripts/inspect-isvz-proxy.mjs';

function headers(values) {
  return new Headers(values);
}

test('inspection arguments validate optional month and output path', () => {
  assert.deepEqual(parseArgs(['--month', '2026-10', '--output', 'report.json']), {
    month: '2026-10', output: 'report.json'
  });
  assert.throws(() => parseArgs(['--month', '2026-13']), /YYYY-MM/);
  assert.throws(() => parseArgs(['--unknown']), /Neznámý argument/);
});

test('month parameter is encoded without changing the fixed proxy origin', () => {
  const url = new URL(buildEndpoint('https://example.test/proxy?forceFunctionRegion=eu-central-1', '2026-10'));
  assert.equal(url.origin, 'https://example.test');
  assert.equal(url.searchParams.get('forceFunctionRegion'), 'eu-central-1');
  assert.equal(url.searchParams.get('month'), '2026-10');
});

test('HEAD metadata must describe a bounded official ZIP with Range support', () => {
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
  assert.equal(metadata.archiveBytes, 27619653);
  assert.throws(() => validateHead({ status: 404, headers: headers({}) }), /HTTP 404/);
  assert.throws(() => validateHead({
    status: 200,
    headers: headers({ 'content-type': 'application/zip', 'content-length': '9999999999', 'x-archive-name': 'VZ-10-2026.zip', 'accept-ranges': 'bytes' })
  }), /512 MiB/);
});

test('proxy diagnostic downloads only 32 bytes and verifies the ZIP signature', async () => {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    calls.push(init);
    if (init.method === 'HEAD') return {
      status: 200,
      headers: headers({
        'content-type': 'application/zip',
        'content-length': '1000',
        'x-archive-name': 'VZ-10-2026.zip',
        'accept-ranges': 'bytes'
      })
    };
    return {
      status: 206,
      headers: headers({ 'content-range': 'bytes 0-31/1000' }),
      arrayBuffer: async () => Uint8Array.from([
        0x50,0x4b,0x03,0x04, ...new Array(28).fill(0)
      ]).buffer
    };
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

test('proxy diagnostic rejects mismatched archive month and bad ZIP signature', async () => {
  const fetchWrongMonth = async (_url, init) => ({
    status: 200,
    headers: headers({
      'content-type': 'application/zip',
      'content-length': '1000',
      'x-archive-name': 'VZ-09-2026.zip',
      'accept-ranges': 'bytes'
    })
  });
  await assert.rejects(inspectProxy({ endpoint: 'https://example.test/proxy', month: '2026-10', fetchImpl: fetchWrongMonth }), /jiný archiv/);
});

test('proxy diagnostic cancels oversized bodies and rejects invalid ZIP signatures', async () => {
  const head = {
    status: 200,
    headers: headers({
      'content-type': 'application/zip',
      'content-length': '1000',
      'x-archive-name': 'VZ-10-2026.zip',
      'accept-ranges': 'bytes'
    })
  };
  const oversized = async (_url, init) => init.method === 'HEAD' ? head : new Response(new Uint8Array(64), {
    status: 206,
    headers: { 'content-range': 'bytes 0-31/1000' }
  });
  await assert.rejects(inspectProxy({ endpoint: 'https://example.test/proxy', month: '2026-10', fetchImpl: oversized }), /překročil limit 32 bajtů/);

  const invalidSignature = async (_url, init) => init.method === 'HEAD' ? head : new Response(new Uint8Array(32), {
    status: 206,
    headers: { 'content-range': 'bytes 0-31/1000' }
  });
  await assert.rejects(inspectProxy({ endpoint: 'https://example.test/proxy', month: '2026-10', fetchImpl: invalidSignature }), /ZIP lokální signaturu/);
});
