import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changed, cont, stepInto, stepOut, stepOver, watchValue, type TraceEvent } from './debugtrace.ts';

// main(2) → f(5,6) → g(9) → back in f(7) → main(3)
const ev = (line: number, ...fns: [string, Record<string, string>][]): TraceEvent => ({ line, stack: fns.map(([fn, vars]) => ({ fn, vars })) });
const trace: TraceEvent[] = [
  ev(2, ['main', {}]),
  ev(5, ['main', {}], ['f', { a: '[1, 2]' }]),
  ev(6, ['main', {}], ['f', { a: '[1, 2]', x: '1' }]),
  ev(9, ['main', {}], ['f', { a: '[1, 2]', x: '1' }], ['g', { list: '[1, 2]' }]),
  ev(7, ['main', {}], ['f', { a: '[2]', x: '1' }]),
  ev(3, ['main', { r: '3' }]),
];

test('step into / over / out follow the stack depth', () => {
  assert.deepEqual(stepInto(trace, 2), { at: 3, reason: 'step' });
  assert.deepEqual(stepOver(trace, 2), { at: 4, reason: 'step' });
  assert.deepEqual(stepOut(trace, 3), { at: 4, reason: 'step' });
  assert.deepEqual(stepOut(trace, 1), { at: 5, reason: 'step' });
  assert.deepEqual(stepInto(trace, 5), { at: 5, reason: 'end' });
});

test('continue stops at breakpoints, then at the end', () => {
  assert.deepEqual(cont(trace, 0, [7]), { at: 4, reason: 'breakpoint' });
  assert.deepEqual(cont(trace, 4, [7]), { at: 5, reason: 'end' });
});

test('watchpoint stops right after the line that changed the value, in the watched frame only', () => {
  const w = { depth: 2, fn: 'f', name: 'a' };
  assert.equal(watchValue(trace[1], w), '[1, 2]');
  assert.equal(watchValue(trace[0], w), undefined);
  // a changes between event 3 (line 9) and event 4: line 9 did it.
  assert.deepEqual(cont(trace, 1, [], [w]), { at: 4, reason: 'watch' });
  assert.equal(trace[4 - 1].line, 9);
  assert.deepEqual(changed(trace, 4), [{ depth: 2, name: 'a' }]);
  assert.deepEqual(changed(trace, 2), [{ depth: 2, name: 'x' }]);
});
