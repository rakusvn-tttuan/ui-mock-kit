import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addCol, addRow, cellAt, fromTsv, makeCell, moveCol, moveRow, removeCol, removeRow, setCell, toTsv, type TableProps } from './table.ts';

const t: TableProps = {
  cols: ['A', { label: 'B', mono: true }, 'C'],
  rows: [['a1', 'b1', 'c1'], [{ t: 'ab2', span: 2 }, 'c2']],
};

test('makeCell drops empty options back to a string', () => {
  assert.equal(makeCell('x', { badge: false, span: 1 }), 'x');
  assert.deepEqual(makeCell('x', { tone: 'danger', badge: true }), { t: 'x', tone: 'danger', badge: true });
});

test('cellAt maps a column to the covering cell, through spans', () => {
  assert.deepEqual(cellAt(t.rows[1], 1), { index: 0, start: 0 });
  assert.deepEqual(cellAt(t.rows[1], 2), { index: 1, start: 2 });
  assert.equal(cellAt(t.rows[1], 3).index, -1);
});

test('rows: add, move, remove (never below one row)', () => {
  let x = addRow(t, 1);
  assert.deepEqual(x.rows[1], ['', '', '']);
  x = moveRow(x, 0, 1);
  assert.deepEqual(x.rows[1], ['a1', 'b1', 'c1']);
  assert.equal(moveRow(x, 0, -1), x);
  assert.deepEqual(removeRow({ cols: ['A'], rows: [['x']] }, 0).rows, [['']]);
});

test('add a column: a new blank cell, or a wider merged cell when inserted inside it', () => {
  const x = addCol(t, 1, 'N');
  assert.deepEqual(x.cols, ['A', 'N', { label: 'B', mono: true }, 'C']);
  assert.deepEqual(x.rows[0], ['a1', '', 'b1', 'c1']);
  assert.deepEqual(x.rows[1], [{ t: 'ab2', span: 3 }, 'c2']);
  assert.deepEqual(addCol(t).rows[0], ['a1', 'b1', 'c1', '']);
});

test('remove a column: the cell goes, a merged cell narrows (span 1 → plain)', () => {
  const x = removeCol(t, 0);
  assert.deepEqual(x.cols, [{ label: 'B', mono: true }, 'C']);
  assert.deepEqual(x.rows, [['b1', 'c1'], ['ab2', 'c2']]);
  assert.equal(removeCol({ cols: ['A'], rows: [['x']] }, 0).cols.length, 1);
});

test('move a column swaps cells, rows with merged cells there stay', () => {
  const x = moveCol(t, 1, 1);
  assert.deepEqual(x.cols, ['A', 'C', { label: 'B', mono: true }]);
  assert.deepEqual(x.rows[0], ['a1', 'c1', 'b1']);
  assert.deepEqual(x.rows[1], t.rows[1]);
});

test('setCell pads short rows; TSV round trip', () => {
  assert.deepEqual(setCell({ cols: ['A', 'B'], rows: [['x']] }, 0, 1, 'y').rows, [['x', 'y']]);
  const parsed = fromTsv('Tên\tTrạng thái\r\nA\tOK\nB\n')!;
  assert.deepEqual(parsed, { cols: ['Tên', 'Trạng thái'], rows: [['A', 'OK'], ['B', '']] });
  assert.equal(toTsv(parsed), 'Tên\tTrạng thái\nA\tOK\nB\t');
  assert.equal(fromTsv('only header'), null);
});
