import { test } from 'node:test';
import assert from 'node:assert/strict';
import { click, initDo, isFinished, pointersAt, resolveFrames, type Frame } from './algotrace.ts';
import { linearScale, logScale, shortNumber } from './chart.ts';

const frames: Frame[] = [
  { note: 'start', values: [1, 3, 5, 7] },
  { note: 'mid', pick: 1, marks: { 1: 'current' } },
  { note: 'found', pick: 2, values: [1, 3, 5, 9] },
];

test('values and edges carry over until a frame replaces them', () => {
  const r = resolveFrames(frames, [['a', 'b']]);
  assert.deepEqual(r.map((f) => f.values), [[1, 3, 5, 7], [1, 3, 5, 7], [1, 3, 5, 9]]);
  assert.deepEqual(r[2].edges, [['a', 'b']]);
  const g = resolveFrames([{ note: 'x' }, { note: 'y', edges: [['b', 'a']] }, { note: 'z' }], [['a', 'b']]);
  assert.deepEqual(g.map((f) => f.edges), [[['a', 'b']], [['b', 'a']], [['b', 'a']]]);
});

test('do mode: right clicks advance, wrong clicks count and are remembered', () => {
  let s = initDo();
  s = click(s, frames, 0);
  assert.deepEqual(s, { at: 0, mistakes: 1, wrong: 0, streak: 1 });
  s = click(s, frames, '1');
  assert.deepEqual(s, { at: 1, mistakes: 1, wrong: null, streak: 0 });
  s = click(s, frames, 2);
  assert.ok(isFinished(s, frames));
  assert.equal(click(s, frames, 3), s, 'no frame left: clicks are ignored');
});

test('pointers grouped per cell', () => {
  assert.deepEqual(pointersAt({ lo: 0, mid: 3, hi: 3 }), { 0: ['lo'], 3: ['mid', 'hi'] });
});

test('scales: linear ticks are round, log ticks are powers of ten', () => {
  const lin = linearScale(0, 97, 0, 100);
  assert.deepEqual(lin.ticks, [0, 20, 40, 60, 80, 100]);
  assert.equal(lin.map(50), 50);
  const x = linearScale(8, 1024, 0, 100, 5, true);
  assert.deepEqual([x.ticks, x.map(8), x.map(1024)], [[500, 1000], 0, 100]);
  const log = logScale(3, 4000, 0, 100);
  assert.deepEqual(log.ticks, [1, 10, 100, 1000, 10000]);
  assert.equal(log.map(100), 50);
  assert.deepEqual([shortNumber(1200), shortNumber(3e6), shortNumber(42)], ['1.2k', '3M', '42']);
});
