import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RowsRefused, rowsApi } from './persist.ts';

/** Stubs fetch with one answer per call. */
function stubFetch(t: { after(fn: () => void): void }, answer: () => Response | Promise<Response>) {
  const real = globalThis.fetch;
  globalThis.fetch = (async () => answer()) as typeof fetch;
  t.after(() => { globalThis.fetch = real; });
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('rowsApi.add: saved row; refusal with {error} rejects with RowsRefused; no backend → null', async (t) => {
  let next: () => Response | Promise<Response> = () => json({ row: { id: 1 } }, 201);
  stubFetch(t, () => next());
  assert.deepEqual(await rowsApi.add('T', 's', { id: 1 }), { id: 1 });

  next = () => json({ error: 'Token abc is revoked' }, 409);
  await assert.rejects(rowsApi.add('T', 's', {}), (e) => e instanceof RowsRefused && e.message === 'Token abc is revoked' && e.status === 409);

  for (const answer of [
    () => new Response('<html>Not found</html>', { status: 404 }),
    () => json({ error: 'persistence disabled' }, 503),
    () => json({ error: 'no backend' }, 501),
    () => { throw new TypeError('network'); },
  ]) {
    next = answer;
    assert.equal(await rowsApi.add('T', 's', {}), null);
  }
});

test('rowsApi.list / clear: any failure is null (reads fall back to the spec rows)', async (t) => {
  let next: () => Response = () => json({ error: 'Reload the page.' }, 403);
  stubFetch(t, () => next());
  assert.equal(await rowsApi.list('T', 's'), null);
  assert.equal(await rowsApi.clear('T', 's'), null);
  next = () => json({ rows: [{ a: 1 }] });
  assert.deepEqual(await rowsApi.list('T', 's'), [{ a: 1 }]);
});
