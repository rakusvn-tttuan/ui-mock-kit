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

test('refresh: re-reads a persisted source, skips equal rows, keeps rows on failure, waits while previewing', async () => {
  const { api, db } = fakeApi();
  let down = false;
  const page = createPageState(mock, { task: 'T', persist: ['customers'], api: { ...api, list: async (...a) => (down ? null : api.list(...a)) } });
  await page.connect();
  const before = page.sources.customers.all.get();
  assert.equal(await page.refresh('customers'), false, 'same rows as connect → not set again');
  assert.equal(page.sources.customers.all.get(), before);
  db[0] = { name: 'Changed' };
  assert.equal(await page.refresh('customers'), true);
  assert.deepEqual(names(page.sources.customers), ['Changed', 'Mock']);
  down = true; db[0] = { name: 'Lost' };
  assert.equal(await page.refresh('customers'), false);
  assert.deepEqual(names(page.sources.customers), ['Changed', 'Mock']);
  down = false;
  page.setView('empty');
  assert.equal(await page.refresh('customers'), false);
  assert.deepEqual(names(page.sources.customers), []);
  page.setView('ready');
  assert.equal(await page.refresh('customers'), true);
  assert.deepEqual(names(page.sources.customers), ['Lost', 'Mock']);
});

test('poll: one timer per source at the shortest interval; not for sources that are not persisted', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  let reads = 0;
  const { api } = fakeApi();
  const page = createPageState({ ...mock, local: [] }, { task: 'T', persist: ['customers'], api: { ...api, list: async (...a) => (reads++, api.list(...a)) } });
  const stopA = page.poll('customers', 10);
  const stopB = page.poll('customers', 5);
  t.mock.timers.tick(5000);
  await new Promise((r) => setImmediate(r));
  assert.equal(reads, 1);
  stopB();
  t.mock.timers.tick(5000);
  await new Promise((r) => setImmediate(r));
  assert.equal(reads, 1, 'back to 10 s after the 5 s caller stopped');
  t.mock.timers.tick(5000);
  await new Promise((r) => setImmediate(r));
  assert.equal(reads, 2);
  stopA();
  t.mock.timers.tick(60000);
  assert.equal(reads, 2);
  page.poll('local', 1)();
  assert.equal(createPageState(mock, { persist: ['customers'], api }).poll('customers', 1) instanceof Function, true);
});
