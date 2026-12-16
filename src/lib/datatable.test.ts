import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  COL_MAX, COL_MIN, addSort, clampPage, pageCount, pageOf, rowKeys, compareValues, decodeView, describeSort, encodeView, flipSort, freezeWidths, initialView, removeSort, resetWidth, setWidth, shownCols, sortRows, toggleCol, toggleSort,
  type SortKey,
} from './datatable.ts';

const cols = [{ key: 'name', label: 'Tên' }, { key: 'n', label: 'Số' }, { key: 'day', label: 'Ngày', format: 'date' }, { key: 'st', label: 'TT' }];

test('toggleSort: click cycles one column asc → desc → off; another column replaces it', () => {
  let s: SortKey[] = [];
  s = toggleSort(s, 'n'); assert.deepEqual(s, [{ key: 'n', dir: 'asc' }]);
  s = toggleSort(s, 'n'); assert.deepEqual(s, [{ key: 'n', dir: 'desc' }]);
  s = toggleSort(s, 'n'); assert.deepEqual(s, []);
  s = toggleSort(toggleSort([], 'n'), 'name'); assert.deepEqual(s, [{ key: 'name', dir: 'asc' }]);
});

test('toggleSort: shift adds secondary keys, cycles them in place, removes them; plain click on a multi-sort resets', () => {
  let s = toggleSort([], 'st');
  s = toggleSort(s, 'n', true); assert.deepEqual(s, [{ key: 'st', dir: 'asc' }, { key: 'n', dir: 'asc' }]);
  s = toggleSort(s, 'n', true); assert.deepEqual(s, [{ key: 'st', dir: 'asc' }, { key: 'n', dir: 'desc' }]);
  s = toggleSort(s, 'st', true); assert.deepEqual(s, [{ key: 'st', dir: 'desc' }, { key: 'n', dir: 'desc' }]);
  assert.deepEqual(toggleSort(s, 'st', true), [{ key: 'n', dir: 'desc' }]);
  assert.deepEqual(toggleSort(s, 'n'), [{ key: 'n', dir: 'asc' }]);
  assert.deepEqual(toggleSort(s, 'st'), [{ key: 'st', dir: 'asc' }]);
});

test('flipSort / removeSort / addSort keep priorities', () => {
  const s: SortKey[] = [{ key: 'a', dir: 'asc' }, { key: 'b', dir: 'desc' }];
  assert.deepEqual(flipSort(s, 'b'), [{ key: 'a', dir: 'asc' }, { key: 'b', dir: 'asc' }]);
  assert.deepEqual(removeSort(s, 'a'), [{ key: 'b', dir: 'desc' }]);
  assert.deepEqual(addSort(s, 'c', 'desc'), [...s, { key: 'c', dir: 'desc' }]);
  assert.equal(addSort(s, 'a'), s);
});

test('compareValues: numbers (also numeric strings), ISO / format date, Vietnamese text with numbers inside', () => {
  assert.ok(compareValues(9, 10) < 0);
  assert.ok(compareValues('9', '10') < 0);
  assert.ok(compareValues('2,5', '10%') < 0);
  assert.ok(compareValues('2026-12-09 10:00', '2026-12-10') < 0);
  assert.ok(compareValues('2026-12-10', '2026-12-10 05:00') < 0, 'a date alone is the start of that local day');
  assert.ok(compareValues('2026-02-01', '2026-10-01', 'date') < 0);
  assert.ok(compareValues('agent 2', 'agent 10') < 0);
  assert.ok(compareValues('Đà Nẵng', 'Huế') < 0);
  assert.equal(compareValues('abc', 'ABC'), 0);
});

test('sortRows: multi-key, stable, empty cells last in both directions, same array when unsorted', () => {
  const rows = [
    { name: 'b', n: 2, st: 'on' }, { name: 'a', n: 10, st: 'off' }, { name: 'c', n: '', st: 'on' },
    { name: 'd', n: 2, st: 'off' }, { name: 'e', n: null, st: 'on' },
  ];
  assert.equal(sortRows(rows, []), rows);
  assert.deepEqual(sortRows(rows, [{ key: 'n', dir: 'asc' }]).map((r) => r.name), ['b', 'd', 'a', 'c', 'e']);
  assert.deepEqual(sortRows(rows, [{ key: 'n', dir: 'desc' }]).map((r) => r.name), ['a', 'b', 'd', 'c', 'e']);
  assert.deepEqual(sortRows(rows, [{ key: 'st', dir: 'asc' }, { key: 'n', dir: 'desc' }]).map((r) => r.name), ['a', 'd', 'b', 'c', 'e']);
  assert.deepEqual(rows.map((r) => r.name), ['b', 'a', 'c', 'd', 'e'], 'input untouched');
});

test('shownCols / toggleCol: hide and show, never hide the last column', () => {
  assert.deepEqual(shownCols(cols, ['n', 'day']).map((c) => c.key), ['name', 'st']);
  let h = toggleCol(cols, [], 'n'); assert.deepEqual(h, ['n']);
  h = toggleCol(cols, h, 'n'); assert.deepEqual(h, []);
  const all3 = ['name', 'n', 'day'];
  assert.equal(toggleCol(cols, all3, 'st'), all3);
  assert.deepEqual(shownCols(cols, cols.map((c) => c.key)).map((c) => c.key), ['name']);
});

test('initialView: spec defaults with unknown / duplicate keys dropped; at least one column shown', () => {
  assert.deepEqual(initialView(cols, [{ key: 'n', dir: 'desc' }, { key: 'zz' }, { key: 'name' }, { key: 'n' }], ['day', 'zz']),
    { sort: [{ key: 'n', dir: 'desc' }, { key: 'name', dir: 'asc' }], hidden: ['day'], widths: {} });
  assert.equal(initialView(cols, [], cols.map((c) => c.key)).hidden.length, cols.length - 1);
});

test('encodeView / decodeView round-trip and reject bad input', () => {
  const v = { sort: [{ key: 'n', dir: 'desc' as const }], hidden: ['st'], widths: {} };
  assert.deepEqual(decodeView(encodeView(v), cols), v);
  assert.equal(decodeView(null, cols), null);
  assert.equal(decodeView('{oops', cols), null);
  assert.equal(decodeView('{"v":2,"sort":[],"hidden":[]}', cols), null);
  assert.deepEqual(decodeView('{"v":1,"sort":[{"key":"gone","dir":"asc"},{"key":"n","dir":"up"}],"hidden":["gone",3]}', cols), { sort: [], hidden: [], widths: {} });
});

test('describeSort names columns and directions', () => {
  assert.equal(describeSort([{ key: 'n', dir: 'desc' }, { key: 'name', dir: 'asc' }], cols), 'Số giảm dần, Tên tăng dần');
});

test('column widths: set (clamped), reset one / all, freeze measured widths, survive encode / decode', () => {
  let w = setWidth({}, 'name', 260.4);
  assert.deepEqual(w, { name: 260 });
  assert.deepEqual(setWidth(w, 'n', 3), { name: 260, n: COL_MIN });
  assert.deepEqual(setWidth(w, 'n', 1e6), { name: 260, n: COL_MAX });
  assert.equal(setWidth(w, 'n', Number.NaN), w);
  w = freezeWidths(w, { name: 100, n: 80.6, day: 0 });
  assert.deepEqual(w, { name: 260, n: 81 }, 'set widths win; zero / missing measurements skipped');
  assert.deepEqual(resetWidth(w, 'name'), { n: 81 });
  assert.deepEqual(resetWidth(w), {});

  const v = { sort: [], hidden: [], widths: { name: 300, gone: 90 } };
  const enc = encodeView(v);
  assert.deepEqual(decodeView(enc, cols)?.widths, { name: 300 }, 'unknown columns dropped on read');
  assert.ok(!encodeView({ sort: [], hidden: [], widths: {} }).includes('widths'), 'no widths → same value as before resizing existed');
  assert.deepEqual(decodeView('{"v":1,"sort":[],"hidden":[],"widths":{"name":"wide","n":10}}', cols)?.widths, { n: COL_MIN });
  assert.deepEqual(decodeView('{"v":1,"sort":[],"hidden":[],"widths":[1,2]}', cols)?.widths, {});
  assert.deepEqual(initialView(cols, [], [], { name: 5000 }).widths, { name: COL_MAX });
});

test('paging: page count, clamping, slice and row numbers', () => {
  assert.equal(pageCount(0, 50), 1);
  assert.equal(pageCount(101, 50), 3);
  assert.equal(clampPage(9, 101, 50), 2);
  assert.equal(clampPage(-1, 101, 50), 0);
  const rows = Array.from({ length: 101 }, (_, i) => i);
  assert.deepEqual(pageOf(rows, 2, 50), { rows: [100], page: 2, pages: 3, from: 101, to: 101 });
  assert.deepEqual(pageOf(rows, 7, 50).page, 2, 'out of range → last page');
  assert.deepEqual(pageOf([], 0, 50), { rows: [], page: 0, pages: 1, from: 0, to: 0 });
});

test('rowKeys: the same object keeps its key across calls; repeats get a suffix', () => {
  const ids = new WeakMap<object, number>(); const n = { n: 0 };
  const a = { x: 1 }; const b = { x: 2 }; const c = { x: 3 };
  const first = rowKeys([a, b], ids, n);
  const second = rowKeys([c, a, b], ids, n);
  assert.deepEqual(second.slice(1), first, 'prepending keeps the keys of the old rows');
  assert.deepEqual(rowKeys([a, a], ids, n), [first[0], `${first[0]}#1`]);
});
