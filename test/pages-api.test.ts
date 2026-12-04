// mcp/http.ts (pages API) over an in-memory SQLite store; the Astro build is stubbed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSqlStore } from '../db/index.ts';
import { openSqlite } from '../db/sqlite.ts';
import { createPagesApi } from '../mcp/http.ts';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const store = createSqlStore(openSqlite(':memory:'));
await store.migrate();
const builds: (string | undefined)[] = [];
const assetsDir = await mkdtemp(join(tmpdir(), 'mk-assets-'));
const api = createPagesApi(store, { token: 'secret', assetsDir, build: async (id) => { builds.push(id); return { ok: true, files: [id ? `out/${id}/tasks/${id}/index.html` : 'dist/'], standalone: true }; } });

const call = (method: string, path: string, body?: unknown, token = 'secret') => api(new Request(`http://x${path}`, {
  method, headers: { authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body),
}));
const spec = {
  title: 'Báo cáo', layout: { main: 'tabs' },
  body: [{ c: 'Section', id: 'a', title: 'A', children: [{ c: 'Card', id: 'c', title: 'C', children: [{ c: 'Prose', text: 'x' }] }] }],
};

test('401 without the bearer token', async () => {
  assert.equal((await call('GET', '/api/pages', undefined, 'wrong')).status, 401);
});

test('create → read → patch → conflict → history → revert → delete', async () => {
  let r = await call('PUT', '/api/pages/R-1', { spec });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).page.version, 1);

  const page = await (await call('GET', '/api/pages/R-1')).json();
  assert.deepEqual(page.spec, spec);

  r = await call('PATCH', '/api/pages/R-1', { ops: [{ op: 'replace', path: '/layout/main', value: 'grid' }], version: 1 });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).page.version, 2);

  r = await call('PATCH', '/api/pages/R-1', { ops: [{ op: 'replace', path: '/title', value: 'cũ' }], version: 1 });
  assert.equal(r.status, 409);
  assert.equal((await r.json()).version, 2);

  assert.deepEqual((await (await call('GET', '/api/pages/R-1/history')).json()).versions.map((v: { version: number }) => v.version), [2, 1]);
  r = await call('POST', '/api/pages/R-1/revert', { version: 1 });
  assert.equal((await r.json()).page.version, 3);
  assert.equal((await (await call('GET', '/api/pages/R-1')).json()).spec.layout.main, 'tabs');

  assert.deepEqual((await (await call('GET', '/api/pages')).json()).map((p: { id: string }) => p.id), ['R-1']);
  assert.deepEqual(await (await call('DELETE', '/api/pages/R-1')).json(), { deleted: true });
});

test('invalid specs and patches return path errors, nothing saved', async () => {
  const r = await call('PUT', '/api/pages/R-2', { spec: { title: 'x', layout: {}, body: [{ c: 'Prose', text: 'x' }] } });
  assert.equal(r.status, 422);
  assert.match((await r.json()).errors[0], /tabs needs top-level Section/);
  assert.equal((await call('GET', '/api/pages/R-2')).status, 404);
  assert.equal((await call('PATCH', '/api/pages/R-2', { ops: [] })).status, 400);
  assert.equal((await call('GET', '/api/pages/..%2Fx')).status, 400);
});

test('layout settings: validate, store, reset', async () => {
  assert.equal((await call('PUT', '/api/settings/layout', { layout: { main: 'nope' } })).status, 422);
  const set = await (await call('PUT', '/api/settings/layout', { layout: { main: 'grid', toc: false } })).json();
  assert.deepEqual(set.stored, { main: 'grid', toc: false });
  assert.equal(set.resolved.scrollTop, true);
  const reset = await (await call('PUT', '/api/settings/layout', { layout: null })).json();
  assert.deepEqual(reset.stored, {});
});

test('build one page (404 if unknown) or the whole site', async () => {
  await call('PUT', '/api/pages/B-1', { spec });
  assert.equal((await call('POST', '/api/pages/NOPE/build')).status, 404);
  assert.deepEqual((await (await call('POST', '/api/pages/B-1/build')).json()).files, ['out/B-1/tasks/B-1/index.html']);
  assert.equal((await call('POST', '/api/build')).status, 200);
  assert.deepEqual(builds, ['B-1', undefined]);
});

test('templates: list and read a starter spec', async () => {
  const names = await (await call('GET', '/api/templates')).json();
  assert.ok(names.includes('artifact-report'));
  const tpl = await (await call('GET', '/api/templates/artifact-report')).json();
  assert.equal(tpl.layout.main, 'tabs');
  assert.equal((await call('GET', '/api/templates/nope')).status, 404);
});

test('assets: upload page images by file name, list them; bad names are refused', async () => {
  const put = (name: string, bytes: Uint8Array) => api(new Request(`http://x/api/pages/A-1/assets/${name}`, { method: 'PUT', headers: { authorization: 'Bearer secret' }, body: bytes }));
  const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
  const r = await put('step-01.png', png);
  assert.equal(r.status, 201);
  assert.deepEqual(await readFile(join(assetsDir, 'A-1', 'step-01.png')), Buffer.from(png));
  assert.deepEqual(await (await call('GET', '/api/pages/A-1/assets')).json(), [{ file: 'step-01.png', size: 7 }]);
  assert.deepEqual(await store.getAsset('A-1', 'step-01.png'), png); // kept in the store (builds elsewhere), mirrored above
  assert.equal((await put('x.exe', png)).status, 400);
  assert.equal((await put('..%2Fx.png', png)).status, 400);
  assert.equal((await put('empty.png', new Uint8Array())).status, 400);
});

test('guide: served without a token at /api and /api/guide; errors point to it', async () => {
  for (const path of ['/api', '/api/guide']) {
    const r = await api(new Request(`http://x${path}`));
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') ?? '', /markdown/);
    assert.match(await r.text(), /PUT \/api\/pages/);
  }
  const denied = await api(new Request('http://x/api/pages'));
  assert.equal(denied.status, 401);
  assert.match((await denied.json()).help, /api\/guide/);
});

test('deploy: 501 without a hook; with one, POSTs it and returns the job', async () => {
  assert.equal((await call('POST', '/api/deploy')).status, 501);
  const hits: string[] = [];
  const hooked = createPagesApi(store, {
    token: 'secret', deployHook: 'https://hook.test/deploy',
    fetch: (async (url: string, init?: RequestInit) => { hits.push(`${init?.method} ${url}`); return Response.json({ job: { id: 'j1', state: 'PENDING' } }); }) as typeof fetch,
  });
  const r = await hooked(new Request('http://x/api/deploy', { method: 'POST', headers: { authorization: 'Bearer secret' } }));
  assert.equal(r.status, 202);
  assert.deepEqual((await r.json()).job, { id: 'j1', state: 'PENDING' });
  assert.deepEqual(hits, ['POST https://hook.test/deploy']);
});
