import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogText, signature, validatePage } from './index.ts';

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
    'DataTable{source, title?, cols:{key, label, format?:text|money|date|badge}[]} — Table of a source rows (filtered); click a row to select it',
  );
  assert.ok(catalogText().split('\n').length > 5);
});
