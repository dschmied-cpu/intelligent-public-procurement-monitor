import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../sw.js', import.meta.url), 'utf8');

function createWorkerContext({ fetchImpl, cached = new Map() } = {}) {
  const handlers = new Map();
  const precached = [];
  const cache = {
    async match(request) {
      const key = typeof request === 'string' ? request : request.url;
      return cached.get(key);
    },
    async put(request, response) {
      cached.set(typeof request === 'string' ? request : request.url, response);
    },
    async addAll(requests) {
      precached.push(...requests.map(request => request.url));
    }
  };
  const context = {
    self: {
      addEventListener(type, handler) { handlers.set(type, handler); },
      skipWaiting() {},
      clients: { claim() {} }
    },
    caches: {
      async open() { return cache; },
      async keys() { return ['ippm-shell-v7']; },
      async delete() { return true; }
    },
    fetch: fetchImpl || (async () => { throw new Error('offline'); }),
    location: { origin: 'https://app.test' },
    URL, Request: class TestRequest { constructor(input, init = {}) { this.url = new URL(input, 'https://app.test').href; Object.assign(this, init); } }, Response, Headers, Promise, JSON,
    AbortSignal
  };
  vm.runInNewContext(source, context);
  return { handlers, precached, cache };
}

test('service worker v12 precaches tender-state and shared ISVZ mapper modules', async () => {
  const { handlers, precached } = createWorkerContext();
  let installPromise;
  handlers.get('install')({ waitUntil(promise) { installPromise = promise; } });
  await installPromise;
  assert.ok(precached.some(url => url.endsWith('/icons/icon-maskable.svg')));
  assert.ok(precached.some(url => url.endsWith('/scripts/tender-state.js')));
  assert.ok(precached.some(url => url.endsWith('/src/app.js')));
  assert.ok(precached.some(url => url.endsWith('/css/app.css')));
  assert.ok(precached.some(url => url.endsWith('/scripts/isvz-tender-mapper.js')));
  assert.ok(source.includes("const CACHE = 'ippm-shell-v12'"));
});

test('offline script request returns exact cached script or 503, never the HTML shell', async () => {
  const { handlers } = createWorkerContext();
  let responsePromise;
  handlers.get('fetch')({
    request: { method: 'GET', mode: 'no-cors', url: 'https://app.test/scripts/tender-state.js' },
    respondWith(promise) { responsePromise = promise; }
  });
  const response = await responsePromise;
  assert.equal(response.status, 503);
  assert.match(response.headers.get('content-type'), /text\/plain/);
  assert.doesNotMatch(await response.text(), /<!doctype html|<html/i);
});

test('offline script request serves its exact cached copy', async () => {
  const cached = new Map([[
    'https://app.test/scripts/tender-state.js',
    new Response('globalThis.IPPMTenderState = {};', { status: 200 })
  ]]);
  const { handlers } = createWorkerContext({ cached });
  let responsePromise;
  handlers.get('fetch')({
    request: { method: 'GET', mode: 'no-cors', url: 'https://app.test/scripts/tender-state.js' },
    respondWith(promise) { responsePromise = promise; }
  });
  const response = await responsePromise;
  assert.equal(response.status, 200);
  assert.match(await response.text(), /IPPMTenderState/);
});
