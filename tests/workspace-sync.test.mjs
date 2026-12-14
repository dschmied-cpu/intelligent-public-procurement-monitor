import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../scripts/tender-state.js', import.meta.url), 'utf8');
const context = { window: {} };
vm.runInNewContext(source, context);
const state = context.window.IPPMTenderState;

const base = (over = {}) => ({
  id: 'isvz-1', source: 'ISVZ', title: 'Sečení trávy', authority: 'Město A', cpv: ['77310000'],
  sourceSnapshot: { title: 'Sečení trávy', authority: 'Město A' },
  createdAt: '2026-12-01T08:00:00.000Z', firstSeenAt: '2026-12-01T08:00:00.000Z',
  lastChangedAt: '2026-12-01T08:00:00.000Z', userStateUpdatedAt: '2026-12-01T08:00:00.000Z',
  ...over
});
const ws = (tenders, extra = {}) => ({ version: 4, tenders, savedFilters: [], settings: {}, settingsUpdatedAt: '', events: [], ...extra });
const ids = db => Array.from(db.tenders, t => t.id);

test('I1: record that exists only locally or only in the cloud is never lost', () => {
  const local = ws([base({ id: 'local-only' })]);
  const remote = ws([base({ id: 'cloud-only' })]);
  assert.deepEqual(ids(state.mergeWorkspace(local, remote)).sort(), ['cloud-only', 'local-only']);
  assert.deepEqual(ids(state.mergeWorkspace(remote, local)).sort(), ['cloud-only', 'local-only']);
});

test('I3: manual rename on device A survives when device B has a newer source version', () => {
  const deviceA = ws([base({
    title: 'Údržba zeleně – moje označení',
    userOverrides: { title: 'Údržba zeleně – moje označení' },
    userStateUpdatedAt: '2026-12-05T10:00:00.000Z'
  })]);
  const deviceB = ws([base({
    authority: 'Město A (nový název zadavatele)',
    sourceSnapshot: { title: 'Sečení trávy', authority: 'Město A (nový název zadavatele)' },
    lastChangedAt: '2026-12-06T08:00:00.000Z'
  })]);
  for (const merged of [state.mergeWorkspace(deviceA, deviceB), state.mergeWorkspace(deviceB, deviceA)]) {
    const t = merged.tenders.find(x => x.id === 'isvz-1');
    assert.equal(t.title, 'Údržba zeleně – moje označení', 'ruční název musí zůstat');
    assert.equal(t.userOverrides.title, 'Údržba zeleně – moje označení');
    assert.equal(t.authority, 'Město A (nový název zadavatele)', 'novější zdrojová hodnota se přenese');
  }
});

test('I3: after sync both devices converge to the renamed title', () => {
  const deviceA = ws([base({ title: 'Nový název', userOverrides: { title: 'Nový název' }, userStateUpdatedAt: '2026-12-05T10:00:00.000Z' })]);
  const deviceB = ws([base()]);
  const onB = state.mergeWorkspace(deviceB, deviceA);
  const onA = state.mergeWorkspace(deviceA, onB);
  assert.equal(onB.tenders[0].title, 'Nový název');
  assert.equal(onA.tenders[0].title, 'Nový název');
  assert.ok(state.workspaceContentEqual(onA, onB));
});

test('I5: repeated merge of the same data is idempotent with stable order', () => {
  const local = ws([base({ id: 'b' }), base({ id: 'a', workNotes: 'x', userStateUpdatedAt: '2026-12-03T00:00:00.000Z' })],
    { savedFilters: [{ id: 'f1', name: 'Jih', updatedAt: '2026-12-02T00:00:00.000Z' }] });
  const remote = ws([base({ id: 'c' }), base({ id: 'a' })]);
  const once = state.mergeWorkspace(local, remote);
  const twice = state.mergeWorkspace(once, remote);
  assert.deepEqual(ids(twice), ids(once), 'pořadí se nesmí měnit');
  assert.equal(twice.tenders.length, 3, 'žádné duplicity');
  assert.ok(state.workspaceContentEqual(once, twice), 'bez změny obsahu se nesmí vytvářet záloha');
  assert.equal(JSON.stringify(twice), JSON.stringify(once));
});

test('I5: merge result does not depend on which side is local', () => {
  const a = ws([base({ id: 'x', workNotes: 'A', userStateUpdatedAt: '2026-12-03T00:00:00.000Z' })]);
  const b = ws([base({ id: 'x', workNotes: 'B', userStateUpdatedAt: '2026-12-04T00:00:00.000Z' }), base({ id: 'y' })]);
  assert.ok(state.workspaceContentEqual(state.mergeWorkspace(a, b), state.mergeWorkspace(b, a)));
});

test('demo records are never synchronized and events stay bounded', () => {
  const local = ws([base({ id: 'd', demo: true }), base({ id: 'r' })]);
  const events = Array.from({ length: 150 }, (_, i) => ({ at: new Date(2026, 11, 1, 0, i).toISOString(), type: 't', message: 'm' + i }));
  const merged = state.mergeWorkspace(local, ws([], { events }));
  assert.ok(merged.events.length <= 100);
  assert.equal(merged.tenders.filter(t => !t.demo).length, 1);
});
