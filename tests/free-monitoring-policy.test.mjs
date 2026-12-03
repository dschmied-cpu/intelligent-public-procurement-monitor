import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('free monitoring does not schedule quota-bound Hlídač requests', async () => {
  const workflow = await read('.github/workflows/hlidac-live-monitoring.yml');
  assert.match(workflow, /workflow_dispatch:/);
  assert.doesNotMatch(workflow, /^\s{2}(?:push|schedule):/m);
  assert.match(workflow, /inputs\.max_pages \|\| '1'/);
});

test('TED remains the scheduled free live source', async () => {
  const workflow = await read('.github/workflows/ted-live-monitoring.yml');
  assert.match(workflow, /https:\/\/api\.ted\.europa\.eu\/v3\/notices\/search|fetch-ted-tenders\.mjs/);
  assert.match(workflow, /schedule:/);
});

test('monitoring UI explains optional Hlídač and exposes official ISVZ data', async () => {
  const html = await read('index.html') + '\n' + await read('src/app.js');
  assert.match(html, /Doplňkový zdroj · Hlídač státu/);
  assert.match(html, /Bezplatný přístup k API veřejných zakázek/i);
  assert.match(html, /POZASTAVENO/);
  assert.match(html, /!\['isvz','hlidac'\]\.includes\(key\)/);
});

test('published health snapshot does not misrepresent exhausted free quota as a live source', async () => {
  const health = JSON.parse(await read('data/monitoring-status.json'));
  assert.equal(health.sources.hlidac.state, 'paused');
  assert.equal(health.sources.hlidac.outcome, 'quota_exhausted');
  assert.match(health.sources.hlidac.message, /bezplatná kvóta 50 požadavků/);
  assert.equal(health.sources.ted.state, 'fresh');
  assert.equal(health.sources.isvz.state, 'manual');
});


test('quota exhaustion keeps optional Hlídač explicitly paused in health snapshots', async () => {
  const updater = await read('scripts/update-monitoring-status.mjs');
  assert.match(updater, /const quotaPaused = source === 'hlidac' && failureReason === 'quota_exhausted'/);
  assert.match(updater, /quotaPaused \? 'paused'/);
  assert.match(updater, /quotaPaused \? 'quota_exhausted'/);
});
