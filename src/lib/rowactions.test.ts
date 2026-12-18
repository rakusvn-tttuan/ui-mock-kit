import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionPayload, actionValues, actionsFor, confirmText, dialogTitle, failureOf, matchesWhen, type RowAction } from './rowactions.ts';

test('matchesWhen: equals / notEquals / empty, all must hold; bare key = non-empty; no when = always', () => {
  const row = { status: 'active', revoked: '', tags: ['a'] };
  assert.equal(matchesWhen(row), true);
  assert.equal(matchesWhen(row, { key: 'status', equals: 'active' }), true);
  assert.equal(matchesWhen(row, { key: 'status', equals: 'revoked' }), false);
  assert.equal(matchesWhen(row, { key: 'status', notEquals: 'revoked' }), true);
  assert.equal(matchesWhen(row, { key: 'revoked', empty: true }), true);
  assert.equal(matchesWhen(row, { key: 'revoked', empty: false }), false);
  assert.equal(matchesWhen(row, { key: 'revoked' }), false);
  assert.equal(matchesWhen(row, { key: 'tags' }), true);
  assert.equal(matchesWhen(row, { key: 'missing', empty: true }), true);
  assert.equal(matchesWhen(row, { key: 'status', notEquals: 'revoked', empty: true }), false);
});

test('actionsFor keeps spec order and drops actions whose when does not match', () => {
  const acts: RowAction[] = [
    { label: 'Sửa', source: 'ops' },
    { label: 'Thu hồi', source: 'ops', confirm: 'x', when: { key: 'revoked', empty: true } },
    { label: 'Khôi phục', source: 'ops', confirm: 'y', when: { key: 'revoked', empty: false } },
  ];
  assert.deepEqual(actionsFor({ revoked: '' }, acts).map((a) => a.label), ['Sửa', 'Thu hồi']);
  assert.deepEqual(actionsFor({ revoked: '2026-12-01' }, acts).map((a) => a.label), ['Sửa', 'Khôi phục']);
});

test('dialog texts and payload: placeholders from the row; confirm-only sends the row id; fields send their values', () => {
  const row = { id: 'tok_1', name: 'ci-bot', scopes: 'tasks' };
  assert.equal(dialogTitle({ label: 'Sửa', title: 'Sửa token {name}' }, row), 'Sửa token ci-bot');
  assert.equal(dialogTitle({ label: 'Thêm token' }), 'Thêm token');
  assert.equal(confirmText({ confirm: 'Thu hồi {name}?' }, row), 'Thu hồi ci-bot?');
  assert.equal(confirmText({}, row), '');
  assert.deepEqual(actionPayload(undefined, {}, row), { id: 'tok_1' });
  assert.deepEqual(actionPayload([], {}, { name: 'no id' }), {});
  const fields = [{ name: 'id', label: 'id', hidden: true, value: '{id}' }, { name: 'scopes', label: 'Quyền', type: 'multiselect' as const }];
  const values = actionValues(fields, row);
  assert.deepEqual(values, { id: 'tok_1', scopes: 'tasks' });
  assert.deepEqual(actionPayload(fields, { ...values, scopes: 'tasks,memory:read' }, row), { id: 'tok_1', scopes: 'tasks, memory:read' });
});

test('failureOf: JSON {error} = refused with its message; no backend (HTML 404, 501, 503, no error text) = unavailable', () => {
  assert.deepEqual(failureOf(409, { error: 'Token abc is revoked' }), { unavailable: false, status: 409, message: 'Token abc is revoked' });
  assert.deepEqual(failureOf(400, { error: 'Unknown scope "x"' }), { unavailable: false, status: 400, message: 'Unknown scope "x"' });
  assert.deepEqual(failureOf(500, { error: 'database error' }), { unavailable: false, status: 500, message: 'database error' });
  assert.deepEqual(failureOf(404, { error: 'No such token' }), { unavailable: false, status: 404, message: 'No such token' });
  assert.deepEqual(failureOf(404, null), { unavailable: true });
  assert.deepEqual(failureOf(501, { error: 'no backend' }), { unavailable: true });
  assert.deepEqual(failureOf(503, { error: 'persistence disabled (DATABASE_URL not set)' }), { unavailable: true });
  assert.deepEqual(failureOf(400, { error: '  ' }), { unavailable: true });
  assert.deepEqual(failureOf(400, { message: 'x' }), { unavailable: true });
});
