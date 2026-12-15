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

