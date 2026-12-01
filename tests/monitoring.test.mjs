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


test('Hlídač live import does not call the quota-limited detail endpoint', async () => {
  const fetcher = await readFile(new URL('../scripts/fetch-hlidac-tenders.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(fetcher, /get_public_tender_detail/);
  assert.doesNotMatch(fetcher, /include_documents_content/);
  assert.match(fetcher, /Detail endpoint consumes the limited paid-database quota/);
});

test('Hlídač paid-database quota exhaustion is a safe skip, not a feed overwrite', async () => {
  const { isQuotaExhaustion } = await import('../scripts/hlidac-errors.mjs');
  assert.equal(isQuotaExhaustion('Zkušební limit 50 dotazů na placené databáze je vyčerpaný.'), true);
  assert.equal(isQuotaExhaustion('Trial limit has been exhausted.'), true);
  assert.equal(isQuotaExhaustion('Invalid CPV filter'), false);
  assert.equal(isQuotaExhaustion('MCP server unavailable'), false);
  const fetcher = await readFile(new URL('../scripts/fetch-hlidac-tenders.mjs', import.meta.url), 'utf8');
  assert.match(fetcher, /if \(firstPage\.unavailable\)/);
  assert.match(fetcher, /process\.exit\(2\)/);
  assert.match(fetcher, /data\/live-tenders\.json zůstávají beze změny/);
});


test('source health monitor records stale and failed fetches without changing the last successful timestamp', async () => {
  const healthScript = await readFile(new URL('../scripts/update-monitoring-status.mjs', import.meta.url), 'utf8');
  assert.match(healthScript, /lastSuccessAt/);
  assert.match(healthScript, /outcome === 'failure'/);
  assert.match(healthScript, /feedFetchedAt/);
  assert.match(healthScript, /manual_import_required/);
  assert.match(healthScript, /Supabase Edge Function/);
  assert.match(healthScript, /Plánovaný import bez zásahu uživatele zatím není aktivní/);
  assert.match(healthScript, /freshnessHours/);
});

test('both source workflows publish a health result even when a fetch fails', async () => {
  const hlidac = await readFile(new URL('../.github/workflows/hlidac-live-monitoring.yml', import.meta.url), 'utf8');
  const ted = await readFile(new URL('../.github/workflows/ted-live-monitoring.yml', import.meta.url), 'utf8');
  for (const workflow of [hlidac, ted]) {
    assert.match(workflow, /id: fetch/);
    assert.match(workflow, /if: always\(\)/);
    assert.match(workflow, /update-monitoring-status\.mjs/);
    assert.match(workflow, /monitoring-status\.json/);
    assert.match(workflow, /ippm-data-feed-publish/);
    assert.match(workflow, /git reset --hard origin\/main/);
    assert.match(workflow, /for attempt in 1 2 3/);
    assert.match(workflow, /node scripts\/update-monitoring-status\.mjs/);
  }
  assert.match(hlidac, /workflow_dispatch:/);
  assert.doesNotMatch(hlidac, /^\\s{2}(?:push|schedule):/m);
  assert.doesNotMatch(hlidac, /17 5 \\* \\* 0/);
  assert.match(ted, /41 6 \* \* \*/);
});


test('production smoke verifies the current worker cache and public source-health snapshot', async () => {
  const smoke=await readFile(new URL('../scripts/production-smoke.mjs',import.meta.url),'utf8');
  assert.match(smoke,/ippm-shell-v7/);
  assert.doesNotMatch(smoke,/ippm-shell-v6/);
  assert.match(smoke,/data\/monitoring-status\.json/);
  assert.match(smoke,/kind: 'health'/);
  assert.match(smoke,/health\.sources\[key\]/);
});



test('push and pull-request CI runs have distinct concurrency groups', async () => {
  const workflow = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const group = 'group: ippm-ci-' + '
  const proxy = await readFile(new URL('../supabase/functions/isvz-archive/index.ts', import.meta.url), 'utf8');
  const config = await readFile(new URL('../supabase/config.toml', import.meta.url), 'utf8');
  assert.ok(proxy.includes('https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/'));
  assert.ok(proxy.includes('req.headers.get("range")'));
  assert.ok(proxy.includes('Content-Disposition'));
  assert.ok(proxy.includes('AbortSignal.timeout(120000)'));
  assert.ok(proxy.includes('"content-length"'));
  assert.ok(proxy.includes('latest three monthly archives'));
  assert.ok(proxy.includes('application/zip'));
  assert.ok(config.includes('[functions.isvz-archive]'));
  assert.ok(config.includes('verify_jwt = false'));
});


test('ISVZ health card reports the latest local import count without claiming automatic sync', async () => {
  const app=await readFile(new URL('../index.html',import.meta.url),'utf8');
  assert.match(app,/filter\(event=>event\.type==='isvz-import'\)\.sort/);
  assert.match(app,/ISVZ:\\s\*\(\\d\+\) nových/);
  assert.match(app,/lokálně importovaných/);
  assert.match(app,/Automatická synchronizace ISVZ není aktivní/);
});


test('Hlídač quota exhaustion is passed to the source-health updater as a typed failure reason', async () => {
  const fetcher=await readFile(new URL('../scripts/fetch-hlidac-tenders.mjs',import.meta.url),'utf8');
  const updater=await readFile(new URL('../scripts/update-monitoring-status.mjs',import.meta.url),'utf8');
  const workflow=await readFile(new URL('../.github/workflows/hlidac-live-monitoring.yml',import.meta.url),'utf8');
  assert.match(fetcher,/failure_reason=quota_exhausted/);
  assert.match(workflow,/IPP_MONITOR_FAILURE_REASON: \$\{\{ steps\.fetch\.outputs\.failure_reason \}\}/);
  assert.match(updater,/const quotaPaused = source === 'hlidac' && failureReason === 'quota_exhausted'/);
  assert.match(updater,/bezplatná kvóta 50 požadavků API veřejných zakázek byla vyčerpána/);
  assert.doesNotMatch(updater,/například kvůli kvótě nebo nedostupnosti zdroje/);
});
 + '{{ github.event_name }}-' + '
  const proxy = await readFile(new URL('../supabase/functions/isvz-archive/index.ts', import.meta.url), 'utf8');
  const config = await readFile(new URL('../supabase/config.toml', import.meta.url), 'utf8');
  assert.ok(proxy.includes('https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/'));
  assert.ok(proxy.includes('req.headers.get("range")'));
  assert.ok(proxy.includes('Content-Disposition'));
  assert.ok(proxy.includes('AbortSignal.timeout(120000)'));
  assert.ok(proxy.includes('"content-length"'));
  assert.ok(proxy.includes('latest three monthly archives'));
  assert.ok(proxy.includes('application/zip'));
  assert.ok(config.includes('[functions.isvz-archive]'));
  assert.ok(config.includes('verify_jwt = false'));
});


test('ISVZ health card reports the latest local import count without claiming automatic sync', async () => {
  const app=await readFile(new URL('../index.html',import.meta.url),'utf8');
  assert.match(app,/filter\(event=>event\.type==='isvz-import'\)\.sort/);
  assert.match(app,/ISVZ:\\s\*\(\\d\+\) nových/);
  assert.match(app,/lokálně importovaných/);
  assert.match(app,/Automatická synchronizace ISVZ není aktivní/);
});


test('Hlídač quota exhaustion is passed to the source-health updater as a typed failure reason', async () => {
  const fetcher=await readFile(new URL('../scripts/fetch-hlidac-tenders.mjs',import.meta.url),'utf8');
  const updater=await readFile(new URL('../scripts/update-monitoring-status.mjs',import.meta.url),'utf8');
  const workflow=await readFile(new URL('../.github/workflows/hlidac-live-monitoring.yml',import.meta.url),'utf8');
  assert.match(fetcher,/failure_reason=quota_exhausted/);
  assert.match(workflow,/IPP_MONITOR_FAILURE_REASON: \$\{\{ steps\.fetch\.outputs\.failure_reason \}\}/);
  assert.match(updater,/const quotaPaused = source === 'hlidac' && failureReason === 'quota_exhausted'/);
  assert.match(updater,/bezplatná kvóta 50 požadavků API veřejných zakázek byla vyčerpána/);
  assert.doesNotMatch(updater,/například kvůli kvótě nebo nedostupnosti zdroje/);
});
 + '{{ github.ref }}';
  assert.ok(workflow.includes(group));
});

test('ISVZ Edge Function streams only the fixed official monthly ZIP and supports range downloads', async () => {
  const proxy = await readFile(new URL('../supabase/functions/isvz-archive/index.ts', import.meta.url), 'utf8');
  const config = await readFile(new URL('../supabase/config.toml', import.meta.url), 'utf8');
  assert.ok(proxy.includes('https://isvz.nipez.cz/sites/default/files/content/opendata-rvz/'));
  assert.ok(proxy.includes('req.headers.get("range")'));
  assert.ok(proxy.includes('Content-Disposition'));
  assert.ok(proxy.includes('AbortSignal.timeout(120000)'));
  assert.ok(proxy.includes('"content-length"'));
  assert.ok(proxy.includes('latest three monthly archives'));
  assert.ok(proxy.includes('application/zip'));
  assert.ok(config.includes('[functions.isvz-archive]'));
  assert.ok(config.includes('verify_jwt = false'));
});


test('ISVZ health card reports the latest local import count without claiming automatic sync', async () => {
  const app=await readFile(new URL('../index.html',import.meta.url),'utf8');
  assert.match(app,/filter\(event=>event\.type==='isvz-import'\)\.sort/);
  assert.match(app,/ISVZ:\\s\*\(\\d\+\) nových/);
  assert.match(app,/lokálně importovaných/);
  assert.match(app,/Automatická synchronizace ISVZ není aktivní/);
});


test('Hlídač quota exhaustion is passed to the source-health updater as a typed failure reason', async () => {
  const fetcher=await readFile(new URL('../scripts/fetch-hlidac-tenders.mjs',import.meta.url),'utf8');
  const updater=await readFile(new URL('../scripts/update-monitoring-status.mjs',import.meta.url),'utf8');
  const workflow=await readFile(new URL('../.github/workflows/hlidac-live-monitoring.yml',import.meta.url),'utf8');
  assert.match(fetcher,/failure_reason=quota_exhausted/);
  assert.match(workflow,/IPP_MONITOR_FAILURE_REASON: \$\{\{ steps\.fetch\.outputs\.failure_reason \}\}/);
  assert.match(updater,/const quotaPaused = source === 'hlidac' && failureReason === 'quota_exhausted'/);
  assert.match(updater,/bezplatná kvóta 50 požadavků API veřejných zakázek byla vyčerpána/);
  assert.doesNotMatch(updater,/například kvůli kvótě nebo nedostupnosti zdroje/);
});
