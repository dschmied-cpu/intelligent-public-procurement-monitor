import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGE_SIZE, resolvePageCount } from '../scripts/tender-pagination.mjs';

test('pagination uses one page for zero or up to 50 results', () => {
  assert.equal(resolvePageCount(0), 1);
  assert.equal(resolvePageCount(1), 1);
  assert.equal(resolvePageCount(50), 1);
});
test('pagination includes every page up to the configured three-page cap', () => {
  assert.equal(resolvePageCount(51), 2);
  assert.equal(resolvePageCount(100), 2);
  assert.equal(resolvePageCount(101), 3);
  assert.equal(resolvePageCount(150), 3);
  assert.equal(PAGE_SIZE, 50);
});
test('pagination refuses to silently truncate results beyond the cap', () => {
  assert.throws(() => resolvePageCount(151), /exceeding the safe limit/);
  assert.throws(() => resolvePageCount(151, 50, 2), /exceeding the safe limit/);
});
test('pagination validates API totals and limits', () => {
  assert.equal(resolvePageCount(null), 3);
  assert.equal(resolvePageCount(null, 50, 1), 1);
  assert.throws(() => resolvePageCount(-1), /non-negative/);
  assert.throws(() => resolvePageCount(Number.NaN), /non-negative/);
  assert.throws(() => resolvePageCount(1, 0), /pageSize/);
  assert.throws(() => resolvePageCount(1, 50, 4), /between 1 and 3/);
});

test('offline feed fallback never reports an uncached empty feed as a successful response', async () => {
  const serviceWorker = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(serviceWorker, /status:\s*503/);
  assert.match(serviceWorker, /['\"]X-IPPM-Offline['\"]:\s*['\"]unavailable['\"]/);
  assert.match(serviceWorker, /X-IPPM-Offline',\s*'cached'/);
  assert.doesNotMatch(serviceWorker, /records:\s*\[\],\s*offline:\s*true\s*\},\s*\{\s*status:\s*200/);
});


test('live feed status exposes field-level data quality instead of implying complete records', async () => {
  const app = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(app.includes('function feedQualitySummary(records)'));
  assert.ok(app.includes('lhůta pro nabídku ověřena '));
  assert.ok(app.includes('lhůta pro nabídku chybí/neověřena '));
  assert.ok(app.includes('lhůta pro účast '));
  assert.ok(app.includes('DNS '));
  assert.ok(app.includes('Kvalita údajů:'));
  assert.ok(app.includes('withPrice=records.filter'));
  assert.ok(app.includes('withLocation=records.filter'));
});


test('Hlídač enrichment only requests detail records missing a description and labels verified details', async () => {
  const fetcher = await readFile(new URL('../scripts/fetch-hlidac-tenders.mjs', import.meta.url), 'utf8');
  assert.match(fetcher, /get_public_tender_detail/);
  assert.match(fetcher, /record => !record\.description/);
  assert.match(fetcher, /public_tender_id:publicTenderId/);
  assert.match(fetcher, /descriptionVerification = 'verified_from_detail'/);
  assert.match(fetcher, /slice\(0, 15\)/);
  assert.match(fetcher, /include_documents_content:false/);
});
