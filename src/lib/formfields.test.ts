import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  distinctValues, fieldText, fillTemplate, initialValues, joinList, mergeOptions, missingRequired, splitList, submitValues, toggleListValue,
  type FieldSpec,
} from './formfields.ts';

test('splitList / joinList: ", "-joined strings or arrays, trimmed, no empties, no repeats', () => {
  assert.deepEqual(splitList('memory:read, memory:write,  ,tasks'), ['memory:read', 'memory:write', 'tasks']);
  assert.deepEqual(splitList(['a', ' b ', 'a', '']), ['a', 'b']);
  assert.deepEqual(splitList(''), []);
  assert.deepEqual(splitList(null), []);
  assert.equal(joinList(['b', 'a', 'b', ' ']), 'b, a');
  assert.equal(fieldText(['x', 'y']), 'x, y');
  assert.equal(fieldText(undefined), '');
  assert.equal(fieldText(3), '3');
});

test('distinctValues: list cells split, empty dropped, sorted; mergeOptions keeps static options first', () => {
  const rows = [{ p: 'web, api' }, { p: 'api' }, { p: '' }, { p: null }, { p: 'item10' }, { p: 'item9' }];
  assert.deepEqual(distinctValues(rows, 'p'), ['api', 'item9', 'item10', 'web']);
  assert.deepEqual(mergeOptions(['web', 'mobile'], ['api', 'web']), ['web', 'mobile', 'api']);
  assert.deepEqual(mergeOptions(undefined, ['a']), ['a']);
});

test('fillTemplate: {key} from the row, missing → empty, other braces kept', () => {
  assert.equal(fillTemplate('Token {name} ({id})', { name: 'ci', id: 7 }), 'Token ci (7)');
  assert.equal(fillTemplate('{missing}-{ x }', {}), '-{ x }');
  assert.equal(fillTemplate('{scopes}', { scopes: ['a', 'b'] }), 'a, b');
});

test('initialValues: row value of the name, else value with placeholders, else empty', () => {
  const fields: FieldSpec[] = [
    { name: 'name', label: 'Tên' },
    { name: 'scopes', label: 'Quyền', type: 'multiselect', value: 'memory:read' },
    { name: 'token_id', label: 'id', hidden: true, value: '{id}' },
    { name: 'note', label: 'Ghi chú' },
  ];
  assert.deepEqual(initialValues(fields), { name: '', scopes: 'memory:read', token_id: '', note: '' });
  assert.deepEqual(initialValues(fields, { id: 't1', name: 'ci', scopes: ['tasks', 'memory:write'] }),
    { name: 'ci', scopes: 'tasks, memory:write', token_id: 't1', note: '' });
  assert.deepEqual(initialValues(fields, { id: 't2', name: 'x', scopes: '' }).scopes, 'memory:read', 'empty row value → default');
});

test('missingRequired skips hidden / readonly; submitValues sends every field, trims, normalises lists', () => {
  const fields: FieldSpec[] = [
    { name: 'a', label: 'A', required: true },
    { name: 'b', label: 'B', type: 'multiselect', required: true },
    { name: 'id', label: 'id', hidden: true, required: true },
    { name: 'c', label: 'C', readonly: true, required: true },
    { name: 't', label: 'T', type: 'textarea' },
  ];
  assert.deepEqual(missingRequired(fields, { a: ' ', b: '' }).map((f) => f.name), ['a', 'b']);
  assert.deepEqual(missingRequired(fields, { a: 'x', b: 'y' }), []);
  assert.deepEqual(submitValues(fields, { a: ' x ', b: 'p,q, p', t: ' keep \n' }), { a: 'x', b: 'p, q', id: '', c: '', t: ' keep \n' });
});

test('toggleListValue: adds in pick order, removes, forced on / off is idempotent', () => {
  let v = '';
  v = toggleListValue(v, 'b'); assert.equal(v, 'b');
  v = toggleListValue(v, 'a'); assert.equal(v, 'b, a');
  v = toggleListValue(v, 'b'); assert.equal(v, 'a');
  assert.equal(toggleListValue('a', 'a', true), 'a');
  assert.equal(toggleListValue('a', 'z', false), 'a');
  assert.equal(toggleListValue('a', 'new one', true), 'a, new one');
});
