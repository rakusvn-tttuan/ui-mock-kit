import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lessonKey, missingDeps, normalizeCode, parseProgress, passCode, reachesPass, serializeProgress, unlockByCode } from './progress.ts';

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

test('pass codes are stable, distinct per lesson and forgiving to type', () => {
  const code = passCode('hf', '0.K');
  assert.match(code, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(passCode('hf', '0.K'), code);
  assert.notEqual(passCode('hf', '1.K'), code);
  assert.notEqual(passCode('other', '0.K'), code);
  assert.equal(normalizeCode(` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)} `), code);
});

test('a pass code opens its lesson and everything it depends on', () => {
  const deps = new Map([['0.1', []], ['0.2', ['0.1']], ['0.K', ['0.2']], ['1.1', ['0.K']], ['x', []]]);
  assert.deepEqual(unlockByCode('hf', passCode('hf', '0.K'), deps).sort(), ['hf/0.1', 'hf/0.2', 'hf/0.K']);
  assert.deepEqual(unlockByCode('hf', passCode('hf', '0.1').toLowerCase(), deps), ['hf/0.1']);
  assert.deepEqual(unlockByCode('hf', 'WRONG1', deps), []);
  assert.deepEqual(unlockByCode('hf', passCode('other', '0.K'), deps), []);
});
