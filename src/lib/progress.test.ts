import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonKey, missingDeps, parseProgress, reachesPass, serializeProgress } from './progress.ts';

test('progress round-trips and ignores unreadable values', () => {
  const passed = new Set([lessonKey('hf', '0.2'), lessonKey('hf', '0.1')]);
  assert.equal(serializeProgress(passed), '["hf/0.1","hf/0.2"]');
  assert.deepEqual(parseProgress(serializeProgress(passed)), passed);
  assert.deepEqual(parseProgress(null), new Set());
  assert.deepEqual(parseProgress('{oops'), new Set());
  assert.deepEqual(parseProgress('{"a":1}'), new Set());
  assert.deepEqual(parseProgress('["hf/0.1", 3]'), new Set(['hf/0.1']));
});

test('a lesson opens once all its deps of the same skill are passed', () => {
  const passed = parseProgress('["hf/0.K","other/1.3"]');
  assert.deepEqual(missingDeps('hf', [], passed), []);
  assert.deepEqual(missingDeps('hf', ['0.K'], passed), []);
  assert.deepEqual(missingDeps('hf', ['1.3', '1.4', '0.K'], passed), ['1.3', '1.4']);
});

test('pass mark is a percent of the questions answered right', () => {
  assert.equal(reachesPass(4, 5, 80), true);
  assert.equal(reachesPass(3, 5, 80), false);
  assert.equal(reachesPass(5, 6, 80), true);
  assert.equal(reachesPass(1, 1, 100), true);
  assert.equal(reachesPass(0, 0, 0), false);
});
