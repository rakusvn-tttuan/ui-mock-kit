import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toneOf } from './format.ts';

test('toneOf picks danger before success for mixed labels', () => {
  assert.equal(toneOf('Đã hủy'), 'danger');
  assert.equal(toneOf('Đã thanh toán'), 'success');
  assert.equal(toneOf('Chờ xử lý'), 'warn');
  assert.equal(toneOf('Web'), 'neutral');
});
