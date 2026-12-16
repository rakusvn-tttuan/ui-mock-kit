import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toneOf } from './format.ts';

test('toneOf picks danger before success for mixed labels', () => {
  assert.equal(toneOf('Đã hủy'), 'danger');
  assert.equal(toneOf('Đã thanh toán'), 'success');
  assert.equal(toneOf('Chờ xử lý'), 'warn');
  assert.equal(toneOf('Web'), 'neutral');
});

test('format code: objects and JSON text pretty-printed, other text kept', async () => {
  const { codeText, format } = await import('./format.ts');
  assert.equal(codeText({ a: 1, b: [2] }), '{\n  "a": 1,\n  "b": [\n    2\n  ]\n}');
  assert.equal(codeText(' {"a":1} '), '{\n  "a": 1\n}');
  assert.equal(codeText('{not json}'), '{not json}');
  assert.equal(codeText('line 1\n  line 2'), 'line 1\n  line 2');
  assert.equal(codeText(null), '');
  assert.equal(format({ a: 1 }), '{"a":1}', 'text format of an object is its JSON, not [object Object]');
  assert.equal(format('{"a":1}', 'code'), '{\n  "a": 1\n}');
});
