import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://app.test';
const absolute = input => new URL(typeof input === 'string' ? input : input.url, ORIGIN + '/').href;

class FakeRequest {
  constructor(input, init = {}) {
    this.url = absolute(input);
    this.cache = init.cache;
    this.method = 'GET';
  }
}

function createWorker({ fetchImpl = async () => { throw new Error('offline'); }, stores = {} } = {}) {
  const handlers = {};
  const opened = [];
  const deleted = [];
  const fetchCalls = [];
  let precached = [];
  let skipped = false;
  let claimed = false;
  const entriesFor = name => (stores[name] ??= new Map());
  const caches = {
    async open(name) {
      opened.push(name);
      const entries = entriesFor(name);
      return {
        async match(request, options = {}) {
          const wanted = new URL(absolute(request));
          for (const [key, value] of entries) {
            const candidate = new URL(key);
            if (candidate.origin === wanted.origin && candidate.pathname === wanted.pathname && (options.ignoreSearch || candidate.search === wanted.search)) return value.clone();
          }
          return undefined;
        },
        async put(request, response) { entries.set(absolute(request), response); },
        async addAll(requests) {
          precached = requests;
          for (const request of requests) entries.set(absolute(request), new Response('precached:' + absolute(request)));
        }
      };
    },
    async keys() { return Object.keys(stores); },
    async delete(name) { deleted.push(name); delete stores[name]; return true; }
  };
  const context = {
    self: {
      addEventListener(type, handler) { handlers[type] = handler; },
      skipWaiting() { skipped = true; },
      clients: { claim() { claimed = true; } }
    },
    caches,
    fetch: async (...args) => { fetchCalls.push(args); return fetchImpl(...args); },
    location: { origin: ORIGIN },
    URL, Response, Headers, Promise, JSON, AbortSignal,
    Request: FakeRequest
  };
  vm.runInNewContext(source, context);
  return { handlers, stores, opened, deleted, fetchCalls, precached: () => precached, skipped: () => skipped, claimed: () => claimed };
}

function dispatch(worker, request) {
  let promise;
  worker.handlers.fetch({ request, respondWith(value) { promise = value; } });
  assert.ok(promise, 'service worker must handle ' + request.url);
  return promise;
}
const navigation = path => ({ method: 'GET', mode: 'navigate', url: ORIGIN + path });
const asset = path => ({ method: 'GET', mode: 'same-origin', url: ORIGIN + path });
const entry = text => new Response(text, { status: 200 });
const cacheText = async (worker, url) => worker.stores['ippm-shell-v13'].get(url).text();

test('shell cache generation is v13 and activation removes only older IPPM caches', async () => {
  assert.match(source, /const CACHE = 'ippm-shell-v13'/);
  const worker = createWorker({ stores: { 'ippm-shell-v4': new Map(), 'ippm-shell-v5': new Map(), 'ippm-shell-v6': new Map(), 'ippm-shell-v7': new Map(), 'ippm-shell-v11': new Map(), 'ippm-shell-v12': new Map(), 'ippm-shell-v13': new Map(), 'other-app': new Map() } });
  let done;
  worker.handlers.activate({ waitUntil(value) { done = value; } });
  await done;
  assert.deepEqual(worker.deleted, ['ippm-shell-v4', 'ippm-shell-v5', 'ippm-shell-v6', 'ippm-shell-v7', 'ippm-shell-v11', 'ippm-shell-v12']);
  assert.ok(worker.claimed());
});

test('install precaches the shell bypassing the HTTP cache and activates immediately', async () => {
  const worker = createWorker();
  let done;
  worker.handlers.install({ waitUntil(value) { done = value; } });
  await done;
  const requests = worker.precached();
  assert.ok(worker.skipped());
  assert.ok(requests.length >= 4);
  assert.ok(requests.every(request => request.cache === 'reload'));
  assert.ok(requests.some(request => request.url === ORIGIN + '/index.html'));
});

test('a new worker serves fresh HTML from the network and never the previous cache generation', async () => {
  const worker = createWorker({
    stores: { 'ippm-shell-v4': new Map([[ORIGIN + '/', entry('OLD-V4')]]), 'ippm-shell-v6': new Map([[ORIGIN + '/', entry('OLD-V6')]]) },
    fetchImpl: async () => new Response('NEW', { status: 200 })
  });
  const response = await dispatch(worker, navigation('/'));
  assert.equal(await response.text(), 'NEW');
  assert.equal(await cacheText(worker, ORIGIN + '/'), 'NEW');
  assert.equal(worker.fetchCalls[0][1].cache, 'no-cache');
  assert.deepEqual([...new Set(worker.opened)], ['ippm-shell-v13']);
});

test('application worker, manifest and detail metadata are network-first with cached fallback', async () => {
  for (const path of ['/index.html', '/manifest.webmanifest', '/scripts/tender-state.js', '/src/app.js', '/css/app.css', '/scripts/isvz-tender-mapper.js', '/scripts/isvz-import-worker.js', '/data/tender-details.json']) {
    const online = createWorker({ stores: { 'ippm-shell-v13': new Map([[ORIGIN + path, entry('OLD')]]) }, fetchImpl: async () => new Response('NEW', { status: 200 }) });
    assert.equal(await (await dispatch(online, asset(path))).text(), 'NEW', path);
    const offline = createWorker({ stores: { 'ippm-shell-v13': new Map([[ORIGIN + path, entry('OLD')]]) } });
    assert.equal(await (await dispatch(offline, asset(path))).text(), 'OLD', path);
  }
});

test('offline navigation stays usable from the cached shell, including query strings and unknown paths', async () => {
  const worker = createWorker({ stores: { 'ippm-shell-v13': new Map([[ORIGIN + '/', entry('SHELL')], [ORIGIN + '/index.html', entry('INDEX')]]) } });
  assert.equal(await (await dispatch(worker, navigation('/'))).text(), 'SHELL');
  assert.equal(await (await dispatch(worker, navigation('/?source=pwa'))).text(), 'SHELL');
  assert.equal(await (await dispatch(worker, navigation('/unknown'))).text(), 'INDEX');
});

test('a server error does not replace a cached shell, and offline without cache returns 503', async () => {
  const failing = createWorker({ stores: { 'ippm-shell-v13': new Map([[ORIGIN + '/', entry('SHELL')]]) }, fetchImpl: async () => new Response('boom', { status: 500 }) });
  assert.equal(await (await dispatch(failing, navigation('/'))).text(), 'SHELL');
  assert.equal(await cacheText(failing, ORIGIN + '/'), 'SHELL');
  const empty = createWorker();
  assert.equal((await dispatch(empty, navigation('/'))).status, 503);
});

test('a missing script or JSON file never falls back to HTML', async () => {
  const worker = createWorker({ stores: { 'ippm-shell-v13': new Map([[ORIGIN + '/index.html', entry('INDEX')]]) } });
  assert.equal((await dispatch(worker, asset('/scripts/isvz-import-worker.js'))).status, 503);
});
