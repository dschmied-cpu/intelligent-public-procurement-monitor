import { readFile } from 'node:fs/promises';
import test from 'node:test';
import assert from 'node:assert/strict';

test('TED connector uses official anonymous search API and bounded active CZE query', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  assert.ok(script.includes('https://api.ted.europa.eu/v3/notices/search'));
  assert.ok(script.includes('buyer-country = CZE'));
  assert.ok(script.includes('notice-type IN'));
  assert.ok(script.includes("'cn-desg','cn-social','cn-standard','pin-cfc-social','pin-cfc-standard','qu-sy','subco'"));
  assert.ok(script.includes("'publication-number','notice-title','description-proc','description-lot','description-part','description-glo'"));
  for (const field of ['description-proc','description-glo','description-lot','description-part']) assert.ok(script.includes("'"+field+"'"), 'missing official TED description field '+field);
  assert.ok(script.includes('const descriptions=['));
  assert.ok(script.includes('const description=[...new Set(descriptions)].join'));
  assert.ok(script.includes('classification-cpv = ${prefix}*'));
  for (const field of ['deadline-receipt-tender-date-lot','deadline-date-lot','deadline-date-part','deadline','deadline-receipt-request','deadline-receipt-request-date-lot','classification-cpv']) assert.ok(script.includes("'"+field+"'"), 'missing deadline field '+field);
  assert.ok(script.includes("notice['deadline-date-lot']"));
  assert.ok(script.includes("notice['deadline-date-part']"));
  assert.ok(script.includes("notice['deadline']"));
  assert.ok(script.includes("BT-131(d)-Lot and, for other/legacy notice structures, BT-13(d)-Lot/Part"));
  assert.ok(script.includes("scope:'ACTIVE'"));
  assert.ok(script.includes('onlyLatestVersions:true'));
  assert.ok(script.includes('MAX_PAGES'));
  assert.ok(script.includes('Feed nebyl přepsán'));
});

test('TED normalizer keeps its source namespace and never labels foreign currency as CZK', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  assert.ok(script.includes("id:'ted-'+publicationNumber"));
  assert.ok(script.includes("estimatedCurrency==='CZK'?estimatedValue:null"));
  assert.ok(script.includes("valueType:estimate?'estimated':'missing_or_ambiguous'"));
  assert.ok(script.includes("'estimated-value-proc','estimated-value-cur-proc'"));
  assert.ok(!script.includes("notice['total-value']"));
  assert.ok(script.includes("'place-of-performance'"));
  assert.ok(script.includes('TED – Tenders Electronic Daily'));
  assert.ok(script.includes("deadlineVerification:deadline?'verified_from_search_result':'missing_in_search_result'"));
});

test('TED connector does not use a client-side secret or an unofficial scraping endpoint', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  assert.doesNotMatch(script,/HLIDAC_STATU_API_TOKEN|Authorization:/);
  assert.doesNotMatch(script,/ted\.europa\.eu\/.*search\?/);
});

test('TED feed is independently available in the import UI and offline cache', async () => {
  const app=await readFile(new URL('../src/app.js',import.meta.url),'utf8');
  const worker=await readFile(new URL('../sw.js',import.meta.url),'utf8');
  assert.ok(app.includes('data-action="loadTed"'));
  assert.ok(app.includes('./data/ted-tenders.json'));
  assert.ok(app.includes("String(t.id||'').startsWith('ted-')"));
  assert.ok(worker.includes('./data/ted-tenders.json'));
});

test('TED estimated values are labelled as estimates and non-CZK currencies remain visible', async () => {
  const app=await readFile(new URL('../src/app.js',import.meta.url),'utf8');
  assert.ok(app.includes('function tenderValueText(t)'));
  assert.ok(app.includes('Předpokládaná hodnota'));
  assert.ok(app.includes('Hodnota neuvedena / nejednoznačná'));
  assert.ok(app.includes("t.valueType==='estimated'&&Number.isFinite(Number(t.estimatedValue))"));
  assert.ok(app.includes('odhadovaná hodnota'));
});

test('TED NUTS 3 place-of-performance codes are rendered as verified Czech regions', async () => {
  const app=await readFile(new URL('../src/app.js',import.meta.url),'utf8');
  assert.ok(app.includes("'CZ031':'Jihočeský kraj'"));
  assert.ok(app.includes("'CZ010':'Hlavní město Praha'"));
  assert.ok(app.includes('function tenderLocationText(t)'));
  assert.ok(app.includes("return unresolved.length?'Územní kód TED: '+unresolved.join(', '):''"));
  assert.ok(app.includes("esc(tenderLocationText(t)||'Neuvedeno')"));
  assert.ok(app.includes('Boolean(tenderLocationText(t))'));
});


test('TED multi-lot deadline keeps a notice when at least one lot is still open', async () => {
  const { selectTenderDeadline } = await import('../scripts/tender-deadlines.mjs');
  assert.equal(selectTenderDeadline(['2026-11-20', '2026-12-10', '2027-01-05'], '2026-11-30'), '2026-12-10');
  assert.equal(selectTenderDeadline(['2026-11-20', '2026-11-29'], '2026-11-30'), '2026-11-20');
  assert.equal(selectTenderDeadline([], '2026-11-30'), '');
});

test('TED multi-lot deadline deduplicates dates and ignores invalid calendar dates', async () => {
  const { selectTenderDeadline } = await import('../scripts/tender-deadlines.mjs');
  assert.equal(selectTenderDeadline(['2026-12-10', '2026-12-10', '2026-99-99', 'invalid'], '2026-11-30'), '2026-12-10');
});


test('TED deadline fallback fields cover documented lot, part and generic deadline dates', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  for (const field of ['deadline-receipt-tender-date-lot','deadline-date-lot','deadline-date-part','deadline']) {
    assert.ok(script.includes("'"+field+"'"), 'missing requested TED field '+field);
  }
  assert.ok(script.includes("...asArray(notice['deadline-date-lot'])"));
  assert.ok(script.includes("...asArray(notice['deadline-date-part'])"));
  assert.ok(script.includes("...asArray(notice['deadline'])"));
});


test('TED connector limits active opportunity feed to official competition notice types', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  const required=['cn-desg','cn-social','cn-standard','pin-cfc-social','pin-cfc-standard','qu-sy','subco'];
  for (const type of required) assert.ok(script.includes("'"+type+"'"), 'missing competition notice type '+type);
  assert.ok(script.includes('notice-type IN'));
  assert.ok(script.includes("noticeType,"));
  assert.ok(script.includes("noticeTypes:COMPETITION_NOTICE_TYPES"));
  assert.ok(!script.includes("'can-standard'"));
  assert.ok(!script.includes("'can-social'"));
});


test('TED connector retains procedure, DPS and separate participation deadline metadata', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  for (const field of ['notice-subtype','procedure-type','dps-usage-lot','dps-usage-part','deadline-receipt-request','deadline-receipt-request-date-lot']) {
    assert.ok(script.includes("'"+field+"'"), 'missing official TED field '+field);
  }
  assert.ok(script.includes('participationDeadline'));
  assert.ok(script.includes('participationDeadlineVerification'));
  assert.ok(script.includes('noticeSubtype'));
  assert.ok(script.includes('procedureType'));
  assert.ok(script.includes('dpsUsage'));
  assert.ok(script.includes('Participation-request deadlines (BT-630 / BT-1311) are distinct from tender-submission deadlines.'));
});


test('TED UI displays participation deadlines and explicit DPS metadata separately from offer deadlines', async () => {
 const app=await readFile(new URL('../src/app.js',import.meta.url),'utf8');
 assert.ok(app.includes('Podání nabídky:'));
 assert.ok(app.includes('Žádost o účast:'));
 assert.ok(app.includes('Lhůta pro podání nabídky'));
 assert.ok(app.includes('Lhůta pro žádost o účast'));
 assert.ok(app.includes("values.map(String).includes('dps-list')"));
 assert.ok(app.includes("'Dynamický nákupní systém'"));
 assert.ok(app.includes('lhůta pro účast'));
});


test('TED active feed expires restricted procedures by participation deadline only when offer deadline is absent', async () => {
  const { isTenderCurrent } = await import('../scripts/tender-deadlines.mjs');
  const today='2026-11-30';
  assert.equal(isTenderCurrent({procedureType:'restricted',participationDeadline:'2026-12-03'},today),true);
  assert.equal(isTenderCurrent({procedureType:'restricted',participationDeadline:'2026-11-29'},today),false);
  assert.equal(isTenderCurrent({procedureType:'restricted',deadline:'2026-12-10',participationDeadline:'2026-11-20'},today),true);
  assert.equal(isTenderCurrent({procedureType:'restricted',deadline:'2026-11-20',participationDeadline:'2026-12-10'},today),false);
  assert.equal(isTenderCurrent({procedureType:'open',participationDeadline:'2026-11-20'},today),true);
  assert.equal(isTenderCurrent({procedureType:'restricted'},today),true);
});

test('TED fetcher applies the distinct participation deadline to restricted notices missing offer deadlines', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  assert.ok(script.includes('import { isTenderCurrent, selectTenderDeadline }'));
  assert.ok(script.includes('const expired=normalized.filter(t=>!isTenderCurrent(t,today))'));
  assert.ok(script.includes('normalized.filter(t=>isTenderCurrent(t,today))'));
  assert.ok(script.includes('Užší řízení – žádosti o účast do '));
});


test('TED connector uses cursor iteration, detects incomplete responses and retries transient failures', async () => {
  const script=await readFile(new URL('../scripts/fetch-ted-tenders.mjs',import.meta.url),'utf8');
  assert.ok(script.includes("paginationMode:'ITERATION'"));
  assert.ok(script.includes('iterationNextToken'));
  assert.ok(script.includes('seenTokens'));
  assert.ok(script.includes('data?.timedOut===true'));
  assert.ok(script.includes('const MAX_PAGES = 100'));
  assert.ok(script.includes('[429,502,503,504]'));
  assert.ok(script.includes('notices.length<total'));
  assert.ok(script.includes('notices.length>=total'));
});
