import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY, clear, compare, initial, isDirty, plainText, setFilter, sortMark, summary, toggleColumn, toggleSort, valuesOf, view,
} from './tablekit.ts';

const rows = [
  ['V-012', 'Khẩn cấp', 'XSS', '12'],
  ['V-008', 'Định kỳ', 'IDOR', '8'],
  ['V-120', 'Khẩn cấp', 'IDOR', '120'],
  ['V-030', 'Khẩn cấp', '', '30'],
];

test('no state: every row in spec order', () => {
  assert.deepEqual(view(rows, initial()), [0, 1, 2, 3]);
});

test('plain click cycles one column asc → desc → off and replaces other sorts', () => {
  let s = toggleSort(initial(), 3);
  assert.deepEqual(view(rows, s), [1, 0, 3, 2]); // numeric, not "120" < "30"
  s = toggleSort(s, 3);
  assert.deepEqual(view(rows, s), [2, 3, 0, 1]);
  s = toggleSort(s, 3);
  assert.deepEqual(s.sorts, []);
  s = toggleSort(toggleSort(initial(), 3), 0);
  assert.deepEqual(s.sorts, [{ col: 0, dir: 1 }]);
});

test('shift click adds secondary sorts; ties fall back to the next column, then spec order', () => {
  let s = toggleSort(initial(), 1);
  s = toggleSort(s, 3, true);
  s = toggleSort(s, 3, true); // secondary now descending
  assert.deepEqual(s.sorts, [{ col: 1, dir: 1 }, { col: 3, dir: -1 }]);
  assert.deepEqual(view(rows, s), [1, 2, 3, 0]);
  assert.equal(sortMark(s, 1), '▲1');
  assert.equal(sortMark(s, 3), '▼2');
  assert.equal(sortMark(s, 0), '');
  s = toggleSort(s, 3, true); // third shift click removes it
  assert.deepEqual(s.sorts, [{ col: 1, dir: 1 }]);
  assert.equal(sortMark(s, 1), '▲');
});

test('empty cells sort last in both directions of the comparison', () => {
  assert.ok(compare('', 'a') > 0 && compare('a', '') < 0 && compare('—', null) === 0);
  assert.deepEqual(view(rows, toggleSort(initial(), 2)), [1, 2, 0, 3]);
});

test('filters on several columns combine with AND; empty cells filter as (trống)', () => {
  assert.deepEqual(valuesOf(rows, 2), [['IDOR', 2], ['XSS', 1], [EMPTY, 1]]);
  let s = setFilter(initial(), 1, ['Khẩn cấp']);
  s = setFilter(s, 2, ['IDOR', EMPTY]);
  assert.deepEqual(view(rows, s), [2, 3]);
  assert.equal(summary(s, 2, 4), 'Đang hiện 2 / 4 dòng · lọc 2 cột');
  s = setFilter(s, 2, ['IDOR', 'XSS', EMPTY], 3); // every value picked = no filter
  assert.deepEqual(Object.keys(s.filters), ['1']);
  assert.deepEqual(view(rows, setFilter(s, 1, null)), [0, 1, 2, 3]);
});

test('search matches any cell, case-insensitive, together with filters and sorts', () => {
  const s = toggleSort({ ...initial(), query: ' idor ' }, 3);
  assert.deepEqual(view(rows, s), [1, 2]);
  assert.ok(isDirty(s));
});

test('sort values can differ from the shown text', () => {
  const shown = [['1.200.000 ₫'], ['90.000 ₫'], ['300.000 ₫']];
  const raw = [[1200000], [90000], [300000]];
  assert.deepEqual(view(shown, toggleSort(initial(), 0), raw), [1, 2, 0]);
});

test('hidden columns survive clear; clear drops search, filters and sorts', () => {
  let s = toggleColumn(toggleColumn(initial([1]), 3), 1);
  assert.deepEqual(s.hidden, [3]);
  s = clear(setFilter(toggleSort({ ...s, query: 'x' }, 0), 1, ['a']));
  assert.deepEqual(s, { query: '', sorts: [], filters: {}, hidden: [3] });
  assert.ok(!isDirty(s));
});

test('plainText strips inline markup', () => {
  assert.equal(plainText('**V-008** `a.php` [chi tiết](#v-008)'), 'V-008 a.php chi tiết');
});
