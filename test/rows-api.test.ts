// api/rows.js against a real Postgres engine (PGlite, in-process WASM) — no server needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { SCHEMA, createHandler, createRepo } from '../api/rows.js';

const pg = new PGlite();
await pg.exec(SCHEMA);
const handle = createHandler(createRepo(async (text, params) => (await pg.query(text, params)).rows));

const url = (task = 'TASK-002', source = 'customers') => `https://x/api/rows?task=${task}&source=${source}`;
const post = (row: unknown, u = url()) => handle(new Request(u, { method: 'POST', body: JSON.stringify({ row }) }));
const body = async (r: Response) => r.json();

test('503 when persistence is not configured', async () => {
  assert.equal((await createHandler(null)(new Request(url()))).status, 503);
});

test('rejects bad ids, nested rows, oversized bodies, unknown methods', async () => {
  assert.equal((await handle(new Request(url('../etc')))).status, 400);
  assert.equal((await post({ a: { nested: true } })).status, 400);
  assert.equal((await post({ a: 'x'.repeat(5000) })).status, 413);
  assert.equal((await handle(new Request(url(), { method: 'PUT' }))).status, 405);
});

test('add → list newest first, scoped by task+source → clear', async () => {
  assert.equal((await post({ name: 'An', tier: 'Gold' })).status, 201);
  await post({ name: 'Bình', tier: 'Silver' });
  await post({ name: 'Other task' }, url('TASK-999'));

  const { rows } = await body(await handle(new Request(url())));
  assert.deepEqual(rows, [{ name: 'Bình', tier: 'Silver' }, { name: 'An', tier: 'Gold' }]);

  assert.deepEqual(await body(await handle(new Request(url(), { method: 'DELETE' }))), { deleted: 2 });
  assert.deepEqual((await body(await handle(new Request(url())))).rows, []);
  assert.equal((await body(await handle(new Request(url('TASK-999'))))).rows.length, 1);
});
