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

test('reuseRows / sourceParams: unchanged rows keep their object across a poll; params go to every read', async () => {
  const { reuseRows } = await import('./page.ts');
  const { rowsUrl } = await import('./persist.ts');
  const a = { id: 1 }; const b = { id: 2 }; const dupA = { id: 1 };
  const next = reuseRows([a, b, dupA], [{ id: 3 }, { id: 1 }, { id: 2 }, { id: 1 }, { id: 1 }]);
  assert.equal(next[1], a); assert.equal(next[2], b); assert.equal(next[3], dupA);
  assert.notEqual(next[4], a, 'each old object used once');
  assert.deepEqual(next[0], { id: 3 });

  assert.equal(rowsUrl('T', 'activity', { days: 7, limit: 2000, all: true, source: 'x' }), '/api/rows?task=T&source=activity&days=7&limit=2000&all=true');
  const calls: unknown[] = [];
  const { api } = fakeApi();
  const page = createPageState(mock, { task: 'T', persist: ['customers'], params: { customers: { days: 7 } }, api: { ...api, list: async (t, s, p) => (calls.push(p), api.list(t, s)) } });
  await page.connect();
  await page.refresh('customers');
  assert.deepEqual(calls, [{ days: 7 }, { days: 7 }]);
});

test('refresh: a poll that prepends rows keeps the old row objects (keyed lists move, selection stays)', async () => {
  const db: Row[] = [{ id: 2 }, { id: 1 }];
  const api: RowsApi = { list: async () => structuredClone(db), add: async () => null, clear: async () => null };
  const page = createPageState({ log: [{ id: 0 }] }, { task: 'T', persist: ['log'], api });
  await page.connect();
  const [two, one, zero] = page.sources.log.all.get();
  page.sources.log.select(one);
  db.unshift({ id: 3 });
  assert.equal(await page.refresh('log'), true);
  const now = page.sources.log.all.get();
  assert.deepEqual(now.map((r) => r.id), [3, 2, 1, 0]);
  assert.equal(now[1], two); assert.equal(now[2], one); assert.equal(now[3], zero);
  assert.equal(page.sources.log.selected.get(), now[2]);
});

test('addRow refused by the backend → row not kept, message in the result and the toast; result says ok / saved', async () => {
  const { RowsRefused } = await import('./persist.ts');
  const { api, db } = fakeApi();
  const page = createPageState(mock, {
    task: 'T', persist: ['customers'],
    api: { ...api, add: async (t, s, row) => { if (row.name === 'Bad') throw new RowsRefused('Token abc is revoked', 409); return api.add(t, s, row); } },
  });
  await page.connect();
  const bad = await page.addRow('customers', { name: 'Bad' });
  assert.deepEqual(bad, { ok: false, error: 'Token abc is revoked' });
  assert.deepEqual(names(page.sources.customers), ['Saved', 'Mock']);
  assert.equal(page.notice.get(), 'Không lưu được: Token abc is revoked');
  assert.equal(db.length, 1);

  const good = await page.addRow('customers', { name: 'Good' });
  assert.deepEqual(good, { ok: true, saved: true, row: { name: 'Good' } });

  const down = createPageState(mock, { task: 'T', persist: ['customers'], api: { ...api, add: async () => null } });
  await down.connect();
  assert.deepEqual(await down.addRow('customers', { name: 'X' }), { ok: false, error: 'Không lưu được, vui lòng thử lại' });

  const memory = createPageState(mock, {});
  assert.deepEqual(await memory.addRow('customers', { name: 'M' }), { ok: true, saved: false, row: { name: 'M' } });
});

test('addRow replace: merged in place (selection follows); without a backend the merge stays, refused → original back', async () => {
  const memory = createPageState({ t: [{ id: 'a', name: 'A', scopes: 'x' }, { id: 'b', name: 'B' }] });
  const [a] = memory.sources.t.all.get();
  memory.sources.t.select(a);
  const r = await memory.addRow('t', { id: 'a', scopes: 'x, y' }, { replace: a });
  assert.equal(r.ok, true);
  assert.deepEqual(memory.sources.t.all.get(), [{ id: 'a', name: 'A', scopes: 'x, y' }, { id: 'b', name: 'B' }]);
  assert.equal(memory.sources.t.selected.get(), memory.sources.t.all.get()[0]);
  assert.match(memory.notice.get()!, /cập nhật/);

  const { RowsRefused } = await import('./persist.ts');
  const api: RowsApi = { list: async () => [], add: async () => { throw new RowsRefused('nope', 400); }, clear: async () => 0 };
  const page = createPageState({ t: [{ id: 'a', name: 'A' }] }, { task: 'T', persist: ['t'], api });
  await page.connect();
  const [row] = page.sources.t.all.get();
  page.sources.t.select(row);
  assert.deepEqual(await page.addRow('t', { id: 'a', name: 'Z' }, { replace: row }), { ok: false, error: 'nope' });
  assert.equal(page.sources.t.all.get()[0], row);
  assert.equal(page.sources.t.selected.get(), row);
});

test('reload: re-reads now even when rows equal the last read (drops an optimistic row) and waits for a read in flight', async () => {
  const db: Row[] = [{ id: 1 }];
  let gate: (() => void) | null = null;
  let reads = 0;
  const api: RowsApi = {
    list: async () => { reads++; if (gate === null && reads === 2) await new Promise<void>((r) => { gate = r; }); return structuredClone(db); },
    add: async (_t, _s, row) => row,
    clear: async () => 0,
  };
  const page = createPageState({ log: [] }, { task: 'T', persist: ['log'], api });
  await page.connect();
  await page.addRow('log', { id: 'optimistic' });
  assert.equal(page.sources.log.all.get().length, 2);
  const polling = page.refresh('log'); // read #2 hangs until gate opens
  const reloading = page.reload('log');
  await new Promise((r) => setImmediate(r));
  assert.equal(reads, 2, 'reload waits for the read in flight');
  gate!();
  await polling;
  assert.equal(await reloading, true);
  assert.equal(reads, 3);
  assert.deepEqual(page.sources.log.all.get(), [{ id: 1 }]);
  assert.equal(await page.reload('nope'), false);
});
