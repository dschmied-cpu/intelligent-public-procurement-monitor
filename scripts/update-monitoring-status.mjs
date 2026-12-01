import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

const ROOT = new URL('../', import.meta.url);
const STATUS_PATH = new URL('../data/monitoring-status.json', import.meta.url);
const FEEDS = {
  hlidac: { path: new URL('../data/live-tenders.json', import.meta.url), label: 'Hlídač státu (volitelný)', freshnessHours: 90 * 24 },
  ted: { path: new URL('../data/ted-tenders.json', import.meta.url), label: 'TED – EU', freshnessHours: 48 }
};
const source = process.env.IPP_MONITOR_SOURCE;
const outcome = process.env.IPP_MONITOR_OUTCOME || 'failure';
const attemptedAt = process.env.IPP_MONITOR_ATTEMPTED_AT || new Date().toISOString();
const runUrl = process.env.IPP_MONITOR_RUN_URL || '';
const failureReason = process.env.IPP_MONITOR_FAILURE_REASON || '';

function validDate(value) {
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}
function ageHours(value, now = Date.now()) {
  const time = Date.parse(value || '');
  return Number.isFinite(time) ? Math.max(0, (now - time) / 3_600_000) : null;
}
function freshness(lastSuccessAt, thresholdHours, result) {
  if (!lastSuccessAt) return 'unknown';
  const age = ageHours(lastSuccessAt);
  if (age == null || age > thresholdHours) return 'stale';
  return result === 'success' ? 'fresh' : 'degraded';
}
async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, 'utf8')); }
  catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}
function emptySource(label, freshnessHours) {
  return { label, freshnessHours, lastAttemptAt: null, lastSuccessAt: null, feedFetchedAt: null, recordCount: 0, reportedTotal: null, state: 'unknown', outcome: 'never_run', message: 'Zatím nebyl zaznamenán žádný běh.' };
}

if (!Object.hasOwn(FEEDS, source)) throw new Error('IPP_MONITOR_SOURCE musí být hlidac nebo ted.');

const status = await readJson(STATUS_PATH, { schemaVersion: 1, updatedAt: null, sources: {} });
status.schemaVersion = 1;
status.sources ||= {};
const config = FEEDS[source];
const previous = status.sources[source] || emptySource(config.label, config.freshnessHours);
let feed = null;
let feedError = null;
try { feed = await readJson(config.path, null); }
catch (error) { feedError = error; }
const validationError = outcome === 'success' && (!feed || !Array.isArray(feed.records) || !validDate(feed.fetchedAt))
  ? 'Fetch krok skončil úspěšně, ale feed nemá platný fetchedAt a records.'
  : null;
const success = outcome === 'success' && !feedError && !validationError;
const quotaPaused = source === 'hlidac' && failureReason === 'quota_exhausted';
const lastSuccessAt = success ? validDate(feed.fetchedAt) : validDate(previous.lastSuccessAt);
const state = quotaPaused ? 'paused' : freshness(lastSuccessAt, config.freshnessHours, success ? 'success' : 'failure');
status.sources[source] = {
  label: config.label,
  freshnessHours: config.freshnessHours,
  lastAttemptAt: validDate(attemptedAt) || new Date().toISOString(),
  lastSuccessAt,
  feedFetchedAt: validDate(feed?.fetchedAt) || validDate(previous.feedFetchedAt),
  recordCount: success ? feed.records.length : Number(previous.recordCount) || 0,
  reportedTotal: success ? (Number.isFinite(Number(feed.reportedTotal)) ? Number(feed.reportedTotal) : feed.records.length) : (previous.reportedTotal ?? null),
  state,
  outcome: success ? 'success' : quotaPaused ? 'quota_exhausted' : 'failure',
  workflowRunUrl: runUrl || previous.workflowRunUrl || '',
  message: success
    ? 'Zdroj byl načten a feed prošel základní kontrolou struktury.'
    : validationError
      ? validationError + ' Poslední platná data zůstávají zachována.'
      : feedError
        ? 'Feed nelze přečíst; poslední platná data zůstávají zachována.'
        : quotaPaused
        ? 'Volitelný doplňkový zdroj je pozastaven: bezplatná kvóta 50 požadavků API veřejných zakázek byla vyčerpána. Poslední platný feed zůstává zachován; automatické dotazy jsou vypnuté.'
        : outcome === 'failure'
          ? 'Poslední pokus o aktualizaci selhal; poslední platná data zůstávají zachována.'
          : 'Aktualizace nebyla potvrzena; poslední platná data zůstávají zachována.'
};
status.sources.isvz ||= {
  label: 'ISVZ – česká Open Data',
  freshnessHours: 45 * 24,
  lastAttemptAt: null,
  lastSuccessAt: null,
  feedFetchedAt: null,
  recordCount: 0,
  reportedTotal: null,
  state: 'manual',
  outcome: 'manual_import_required',
  workflowRunUrl: '',
  message: ''
};
status.sources.isvz.state = 'manual';
status.sources.isvz.outcome = 'manual_import_required';
status.sources.isvz.message = 'Oficiální měsíční ZIP lze stáhnout a importovat jedním klepnutím v aplikaci přes Supabase Edge Function. Plánovaný import bez zásahu uživatele zatím není aktivní.';
status.updatedAt = new Date().toISOString();
await mkdir(dirname(new URL(STATUS_PATH).pathname), { recursive: true });
await writeFile(STATUS_PATH, JSON.stringify(status, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({ source, outcome: status.sources[source].outcome, state, lastSuccessAt, recordCount: status.sources[source].recordCount }));
