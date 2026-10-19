import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { catalogText, signature, tocOf, validatePage } from './index.ts';

const page = (body: unknown[], data: Record<string, unknown> = { orders: [] }) => ({ title: 'T', data, body });

test('valid spec passes', () => {
  const r = validatePage(page([{ c: 'DataTable', source: 'orders', cols: [{ key: 'id', label: 'ID' }] }]));
  assert.equal(r.ok, true);
});

test('errors are short and path-based', () => {
  const r = validatePage(page([{ c: 'Callout', text: 'x' }, { c: 'DataTable', source: 'orders' }]));
  assert.equal(r.ok, false);
  assert.ok(!r.ok && r.errors.some((e) => e.startsWith('body[1].cols')), JSON.stringify(r));
});

test('unknown block and unknown source are rejected, including inside Grid', () => {
  const r = validatePage(page([{ c: 'Grid', children: [{ c: 'Nope' }, { c: 'DataTable', source: 'x', cols: [{ key: 'a', label: 'A' }] }] }]));
  assert.ok(!r.ok && r.errors.length === 2, JSON.stringify(r));
  assert.ok(!r.ok && r.errors[0].startsWith('body[0].children[0].c'));
  assert.ok(!r.ok && r.errors[1].includes('unknown source "x"'));
});

test('unknown props are rejected (strict)', () => {
  const r = validatePage(page([{ c: 'Callout', text: 'x', color: 'red' }]));
  assert.equal(r.ok, false);
});

test('compact signature', () => {
  assert.equal(
    signature('DataTable'),
    'DataTable{source, title?, cols:{key, label, format?:Format}[]} — Table of a source rows (filtered); click a row to select it',
  );
  assert.ok(signature('Table').includes('cols:(string|{label, mono?:boolean})[]'));
  assert.ok(catalogText().split('\n').length > 5);
});

test('containers validate their children recursively', () => {
  const r = validatePage(page([{ c: 'Ticket', ref: 'BUG-01', title: 'T', severity: { label: 'must', tone: 'danger' },
    children: [{ c: 'Part', label: 'L', children: [{ c: 'Prose' }] }] }]));
  assert.ok(!r.ok && r.errors[0].startsWith('body[0].children[0].children[0].text'), JSON.stringify(r));
});

test('Diagram edges and Matrix cells must reference declared ids', () => {
  const r = validatePage(page([
    { c: 'Diagram', width: 400, height: 200, nodes: [{ id: 'a', x: 50, y: 50, label: 'A' }], edges: [{ from: 'a', to: 'b' }] },
    { c: 'Matrix', rows: ['a'], cols: ['b'], cells: [['a', 'b', 2, 1], ['a', 'z', 1, 0]] },
  ]));
  assert.ok(!r.ok);
  assert.deepEqual(!r.ok && r.errors, ['body[0].edges[0]: unknown node "b"', 'body[1].cells[1]: "a → z" not in rows/cols']);
});

test('every template is a valid spec (templates must never drift from the catalog)', () => {
  const dir = join(import.meta.dirname, '../../templates');
  for (const f of readdirSync(dir)) {
    const r = validatePage(JSON.parse(readFileSync(join(dir, f), 'utf8')));
    assert.ok(r.ok, `${f}: ${!r.ok && r.errors.join('; ')}`);
  }
});

test('toc: header entry + grouped by block type', () => {
  const r = validatePage({
    title: 'T', toc: 'Bối cảnh',
    body: [
      { c: 'Section', id: 'list', toc: 'Danh sách', title: 'L', children: [{ c: 'Prose', text: 'x' }] },
      { c: 'Ticket', ref: 'BUG-01', toc: 'Lỗi 1', title: 'B', severity: { label: 'must', tone: 'danger' }, children: [{ c: 'Prose', text: 'x' }] },
      { c: 'Section', id: 'q', toc: 'Câu hỏi', title: 'Q', children: [{ c: 'Prose', text: 'x' }] },
    ],
  });
  assert.ok(r.ok);
  assert.deepEqual(r.ok && tocOf(r.page).map((e) => `${e.group}:${e.tag}:${e.href}`), ['0:—:#top', '0:—:#list', '1:BUG-01:#bug-01', '2:—:#q']);
});
