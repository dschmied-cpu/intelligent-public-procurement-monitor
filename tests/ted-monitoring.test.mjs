import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

test('TED connector uses official anonymous search API and bounded active CZE query', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  assert.match(script,/https:\/\/api\.ted\.europa\.eu\/v3\/notices\/search/);
  assert.match(script,/buyer-country = CZE/);
  assert.match(script,/classification-cpv = \\?\$\{prefix\}\*/);
  assert.match(script,/scope:'ACTIVE'/);
  assert.match(script,/onlyLatestVersions:true/);
  assert.match(script,/MAX_PAGES/);
  assert.match(script,/Feed nebyl přepsán/);
});

test('TED normalizer keeps its source namespace and never labels foreign currency as CZK', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  assert.match(script,/id:'ted-'\+publicationNumber/);
  assert.match(script,/currency\.toUpperCase\(\)==='CZK'\?rawValue:null/);
  assert.match(script,/TED – Tenders Electronic Daily/);
  assert.match(script,/deadlineVerification:deadline\?'verified_from_search_result':'missing_in_search_result'/);
});

test('TED connector does not use a client-side secret or an unofficial scraping endpoint', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(script,/HLIDAC_STATU_API_TOKEN|Authorization:/);
  assert.doesNotMatch(script,/ted\.europa\.eu\/.*search\?/);
});

test('TED feed is independently available in the import UI and offline cache', async () => {\n  const app=await readFile(new URL('../index.html',import.meta.url),'utf8');\n  const worker=await readFile(new URL('../sw.js',import.meta.url),'utf8');\n  assert.match(app,/data\\-action=\\"loadTed\\"/);\n  assert.match(app,/data\\/ted-tenders\\.json/);\n  assert.match(app,/String\\(raw\\.id\\|\\|''\\)\\.startsWith\\('ted-'\\)/);\n  assert.match(worker,/data\\/ted-tenders\\.json/);\n});\n