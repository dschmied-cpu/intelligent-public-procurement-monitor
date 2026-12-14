import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import vm from 'node:vm';

const source = await readFile(new URL('../scripts/tender-state.js', import.meta.url), 'utf8');
const context = { window: {} };
vm.runInNewContext(source, context);
const state = context.window.IPPMTenderState;

function record(id, overrides = {}) {
  return {
    id: 'perf-' + id,
    title: 'Zakázka na údržbu zeleně ' + id,
    authority: 'Město ' + (id % 137),
    description: 'Pravidelná údržba veřejné zeleně, sečení a péče o výsadby.',
    source: 'ISVZ Open Data',
    sourceStatus: 'Vyžaduje kontrolu',
    verificationStatus: 'Neověřeno',
    deadline: '2027-06-30',
    cpv: ['77310000-6', '77300000-3'],
    userOverrides: {},
    workNotes: '',
    workChecklist: {},
    firstSeenAt: '2026-12-01T08:00:00.000Z',
    lastChangedAt: '2026-12-02T08:00:00.000Z',
    userStateUpdatedAt: '2026-12-02T08:00:00.000Z',
    ...overrides
  };
}

test('workspace merge handles 5,000 tender records within the regression budget', () => {
  const local = Array.from({ length: 5000 }, (_, i) => record(i, {
    workNotes: i % 10 === 0 ? 'Poznámka z lokálního zařízení' : ''
  }));
  const remote = Array.from({ length: 5000 }, (_, i) => record(i, {
    workNotes: i % 10 === 0 ? 'Poznámka z cloudového zařízení' : '',
    userStateUpdatedAt: '2026-12-03T08:00:00.000Z'
  }));
  const started = performance.now();
  const merged = state.mergeWorkspace(
    { version: 4, tenders: local, savedFilters: [], events: [] },
    { version: 4, tenders: remote, savedFilters: [], events: [] }
  );
  const elapsedMs = performance.now() - started;
  assert.equal(merged.tenders.length, 5000);
  assert.equal(new Set(merged.tenders.map(item => item.id)).size, 5000);
  assert.equal(merged.tenders[0].id, 'perf-0');
  assert.equal(merged.tenders[0].workNotes, 'Poznámka z cloudového zařízení');
  assert.ok(elapsedMs < 5000, '5,000-record merge exceeded 5,000 ms: ' + elapsedMs.toFixed(1) + ' ms');
  console.log('5,000-record merge: ' + elapsedMs.toFixed(1) + ' ms');
});
