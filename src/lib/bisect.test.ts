import { test } from 'node:test';
import assert from 'node:assert/strict';
import { autoBisect, initBisect, isDone, mark, midpoint, optimalTests, suspects, testAt } from './bisect.ts';

test('finds the first failing item within the optimal number of tests', () => {
  for (const n of [3, 8, 33, 64]) {
    for (let firstBad = 1; firstBad < n; firstBad++) {
      const { tested, state } = autoBisect(n, firstBad);
      assert.equal(state.bad, firstBad, `n=${n} firstBad=${firstBad}`);
      assert.ok(tested.length <= optimalTests(n), `n=${n} firstBad=${firstBad}: ${tested.length} tests`);
    }
  }
});

test('skipped items are stepped around and never returned as next', () => {
  const skip = [15, 16, 40];
  const { tested, state } = autoBisect(64, 23, skip);
  assert.equal(state.bad, 23);
  for (const t of tested) if (skip.includes(t.i)) assert.equal(t.result, 'skip');
  assert.equal(new Set(tested.map((t) => t.i)).size, tested.length);
});

test('marks only narrow the range; done when nothing is testable', () => {
  let s = initBisect(5);
  assert.deepEqual(suspects(s), [1, 2, 3, 4]);
  s = mark(s, 2, testAt(2, 3, []));
  assert.equal(s.good, 2);
  s = mark(s, 1, 'bad'); // outside (good, bad): ignored
  assert.equal(s.bad, 4);
  s = mark(s, 3, testAt(3, 3, []));
  assert.ok(isDone(s));
  assert.equal(s.bad, 3);
  assert.equal(midpoint(s), null);
});

test('optimal test count', () => {
  assert.equal(optimalTests(64), 6);
  assert.equal(optimalTests(33), 5);
  assert.equal(optimalTests(6), 3);
});
