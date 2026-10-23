import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ddmin, failsWith, isOneMinimal } from './ddmin.ts';

const ids = Array.from({ length: 16 }, (_, i) => `l${i + 1}`);

test('ddmin finds a 1-minimal failing subset', () => {
  for (const culprits of [[['l4', 'l13']], [['l7']], [['l9', 'l12', 'l14']], [['l2', 'l3'], ['l15']]]) {
    const fails = (set: string[]) => failsWith(set, culprits);
    const { result, runs } = ddmin(ids, fails);
    assert.ok(isOneMinimal(result, fails), `${JSON.stringify(culprits)} → ${result}`);
    assert.ok(runs > 1 && runs < 64, `${runs} runs`);
  }
});

test('the two-line culprit of the 16-line example', () => {
  const fails = (set: string[]) => failsWith(set, [['l4', 'l13']]);
  const { result } = ddmin(ids, fails);
  assert.deepEqual(result, ['l4', 'l13']);
});

test('failsWith and isOneMinimal', () => {
  assert.equal(failsWith(['a', 'b'], [['a', 'c']]), false);
  assert.equal(failsWith(['a', 'b', 'c'], [['a', 'c']]), true);
  const fails = (set: string[]) => failsWith(set, [['a', 'c']]);
  assert.equal(isOneMinimal(['a', 'b', 'c'], fails), false);
  assert.equal(isOneMinimal(['a', 'c'], fails), true);
  assert.equal(isOneMinimal(['a'], fails), false);
});
