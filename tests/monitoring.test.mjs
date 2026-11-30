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
