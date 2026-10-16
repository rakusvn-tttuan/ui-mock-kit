import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPageState } from './page.ts';
import type { RowsApi } from './persist.ts';
import type { Row } from './source.ts';

/** In-memory fake of /api/rows; `down` simulates an unavailable backend (null responses). */
function fakeApi(down = false) {
  const db: Row[] = [{ name: 'Saved' }];
  const api: RowsApi = {
    list: async () => (down ? null : [...db]),
    add: async (_t, _s, row) => (down ? null : (db.unshift(row), row)),
    clear: async () => (down ? null : db.splice(0).length),
  };
  return { api, db };
}
const names = (s: { all: { get(): Row[] } }) => s.all.get().map((r) => r.name);
const mock = { customers: [{ name: 'Mock' }] };

test('connect: saved rows on top of mock rows; add is saved; reset clears', async () => {
  const { api, db } = fakeApi();
  const page = createPageState(mock, { task: 'T', persist: ['customers'], api });
  await page.connect();
  assert.equal(page.storage.get(), 'db');
  assert.deepEqual(names(page.sources.customers), ['Saved', 'Mock']);

  await page.addRow('customers', { name: 'New' });
  assert.deepEqual(names(page.sources.customers), ['New', 'Saved', 'Mock']);
  assert.deepEqual(db.map((r) => r.name), ['New', 'Saved']);
  assert.equal(page.notice.get(), 'Đã lưu');

  await page.resetSaved();
  assert.deepEqual(names(page.sources.customers), ['Mock']);
  assert.equal(db.length, 0);
});

test('backend unavailable → memory mode, rows still added locally', async () => {
  const page = createPageState(mock, { task: 'T', persist: ['customers'], api: fakeApi(true).api });
  await page.connect();
  assert.equal(page.storage.get(), 'memory');
  await page.addRow('customers', { name: 'Local' });
  assert.deepEqual(names(page.sources.customers), ['Local', 'Mock']);
  assert.match(page.notice.get()!, /tạm/);
});

test('save failure after connect → optimistic row rolled back', async () => {
  const { api } = fakeApi();
  const page = createPageState(mock, { task: 'T', persist: ['customers'], api: { ...api, add: async () => null } });
  await page.connect();
  await page.addRow('customers', { name: 'Lost' });
  assert.deepEqual(names(page.sources.customers), ['Saved', 'Mock']);
  assert.match(page.notice.get()!, /Không lưu được/);
});
