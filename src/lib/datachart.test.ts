import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barPath, chartMax, chartPoints, defaultOrder, fmtValue } from './datachart.ts';

const rows = [
  { day: '2026-12-14', a: 3, b: '2' }, { day: '2026-12-12', a: 10, b: 1 }, { day: '2026-12-13', a: 'x', b: 4 },
];

test('chartPoints: order defaults (bar by value, others by x), numbers coerced, limit = top N / last N', () => {
  assert.equal(defaultOrder('bar'), 'value');
  assert.equal(defaultOrder('stack'), 'x');
  const byX = chartPoints(rows, { kind: 'stack', x: 'day', series: [{ field: 'a' }, { field: 'b' }] });
  assert.deepEqual(byX.map((p) => p.label), ['2026-12-12', '2026-12-13', '2026-12-14']);
  assert.deepEqual(byX[1].values, [0, 4]);
  const ranked = chartPoints(rows, { kind: 'bar', x: 'day', series: [{ field: 'a' }], limit: 2 });
  assert.deepEqual(ranked.map((p) => p.total), [10, 3]);
  const last = chartPoints(rows, { kind: 'line', x: 'day', series: [{ field: 'a' }], limit: 2 });
  assert.deepEqual(last.map((p) => p.label), ['2026-12-13', '2026-12-14']);
  assert.deepEqual(chartPoints(rows, { kind: 'column', x: 'day', series: [{ field: 'a' }], order: 'data' }).map((p) => p.values[0]), [3, 10, 0]);
});

test('chartMax: stacked total for stacks, biggest value otherwise, reaches the target', () => {
  const pts = chartPoints(rows, { kind: 'stack', x: 'day', series: [{ field: 'a' }, { field: 'b' }] });
  assert.equal(chartMax(pts, 'stack'), 11);
  assert.equal(chartMax(pts, 'column'), 10);
  assert.equal(chartMax(pts, 'line', 80), 80);
});

test('barPath: rounded data end, square baseline; radius never exceeds the bar', () => {
  assert.equal(barPath(0, 0, 10, 20, 'top'), 'M0,20V4Q0,0 4,0H6Q10,0 10,4V20Z');
  assert.match(barPath(0, 0, 2, 1, 'top'), /^M0,1V1Q0,0 1,0/);
  assert.equal(barPath(0, 0, 10, 8, 'right', 0), 'M0,0H10Q10,0 10,0V8Q10,8 10,8H0Z');
  assert.equal(fmtValue(80.4, 'pct'), '80%');
  assert.equal(fmtValue(1234567), '1,234,567');
});


test('scatter: points need numeric x and y; size, label and category are optional', async () => {
  const { scatterPoints } = await import('./datachart.ts');
  const pts = scatterPoints([
    { a: 'p', t: 100, e: '70%', s: 4, c: 'claude' }, { a: 'q', t: 'n/a', e: 3 }, { a: 'r', t: 0, e: 0, s: -2 }, { a: 's', t: 5, e: '' },
  ], { x: 't', y: 'e', size: 's', label: 'a', color: 'c' });
  assert.deepEqual(pts, [
    { x: 100, y: 70, label: 'p', row: 0, size: 4, cat: 'claude' },
    { x: 0, y: 0, label: 'r', row: 2, size: 0, cat: '—' },
  ]);
  assert.deepEqual(scatterPoints([{ t: 1, e: 2 }], { x: 't', y: 'e' }), [{ x: 1, y: 2, label: '', row: 0 }]);
});

test('scatter: categories (top 5 + khác past 6), median, extent, bubble radius by area', async () => {
  const { scatterCategories, median, scatterExtent, radiusScale, OTHER } = await import('./datachart.ts');
  const pts = (cats: string[]) => cats.map((cat, row) => ({ x: 0, y: 0, label: '', row, cat }));
  const few = scatterCategories(pts(['b', 'a', 'b']));
  assert.deepEqual(few.cats, ['b', 'a']);
  const many = scatterCategories(pts(['a', 'a', 'b', 'b', 'c', 'd', 'e', 'f', 'g']));
  assert.deepEqual(many.cats, ['a', 'b', 'c', 'd', 'e', OTHER]);
  assert.equal(many.of('g'), OTHER);
  assert.equal(many.of('a'), 'a');
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
  assert.ok(Number.isNaN(median([])));
  assert.deepEqual(scatterExtent([10, 90]), [0, 90]);
  assert.deepEqual(scatterExtent([50, 90]), [50, 90]);
  assert.deepEqual(scatterExtent([-5, 5]), [-5, 5]);
  assert.deepEqual(scatterExtent([7, 7]), [3.5, 10.5]);
  const r = radiusScale([0, 25, 100]);
  assert.deepEqual([r(0), r(25), r(100)], [4, 11, 18]);
  assert.equal(radiusScale([])(5), 7.5);
});
