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
const api = createPagesApi(store, { token: 'secret', assetsDir, build: async (id) => { builds.push(id); return { ok: true, files: [id ? `out/${id}/tasks/${id}/index.html` : 'dist/'], standalone: true }; },
  builtHtml: async (id) => `<html>${id} #${builds.length}</html>` });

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

test('skills: list, read, replace one lesson (validated, version lock), whole skill; templates PUT', async () => {
  const manifest = { title: 'Khoá', tracks: [{ title: 'T', lessons: [{ id: '1.1', title: 'a' }, { id: '1.2', title: 'b', ready: false }] }] };
  const lesson = { title: 'a', body: [{ c: 'Prose', text: 'x' }] };
  let r = await call('PUT', '/api/skills/demo', { skill: { manifest, lessons: { '1-1': lesson } } });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).skill.version, 1);
  assert.deepEqual((await (await call('GET', '/api/skills')).json()).map((s: { id: string }) => s.id), ['demo']);
  r = await call('PUT', '/api/skills/demo', { skill: { manifest: { ...manifest, tracks: [] }, lessons: {} } });
  assert.equal(r.status, 422);

  r = await call('GET', '/api/skills/demo/lessons/1-1');
  assert.deepEqual((await r.json()).spec, lesson);
  r = await call('PUT', '/api/skills/demo/lessons/1-2', { spec: { title: 'b', body: [{ c: 'Nope' }] } });
  assert.equal(r.status, 422);
  r = await call('PUT', '/api/skills/demo/lessons/9-9', { spec: lesson });
  assert.equal(r.status, 422);
  r = await call('PUT', '/api/skills/demo/lessons/1-2', { spec: { ...lesson, title: 'b' }, version: 1 });
  assert.equal(r.status, 200);
  r = await call('PUT', '/api/skills/demo/lessons/1-2', { spec: lesson, version: 1 });
  assert.equal(r.status, 409);
  assert.deepEqual(Object.keys((await (await call('GET', '/api/skills/demo')).json()).skill.lessons), ['1-1', '1-2']);
  assert.deepEqual(await (await call('DELETE', '/api/skills/demo')).json(), { deleted: true });

  const templatesDir = await mkdtemp(join(tmpdir(), 'mk-tpl-'));
  const withTpl = createPagesApi(store, { token: 'secret', templatesDir });
  const put = (spec: unknown) => withTpl(new Request('http://x/api/templates/my-kind', { method: 'PUT', headers: { authorization: 'Bearer secret' }, body: JSON.stringify({ spec }) }));
  assert.equal((await put({ title: 't', body: [] })).status, 422);
  assert.equal((await put(lesson)).status, 201);
  assert.deepEqual(JSON.parse(await readFile(join(templatesDir, 'my-kind.json'), 'utf8')), lesson);
});

test('CORS: preflight and headers only for the allowed origins', async () => {
  const cors = createPagesApi(store, { token: 'secret', cors: ['http://localhost:4321'] });
  const pre = (origin: string) => cors(new Request('http://x/api/pages/X', { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'PUT' } }));
  const ok = await pre('http://localhost:4321');
  assert.equal(ok.status, 204);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:4321');
  assert.match(ok.headers.get('access-control-allow-headers') ?? '', /authorization/);
  assert.equal((await pre('https://evil.test')).status, 403);
  const get = (origin: string) => cors(new Request('http://x/api/pages', { headers: { origin, authorization: 'Bearer secret' } }));
  assert.equal((await get('http://localhost:4321')).headers.get('access-control-allow-origin'), 'http://localhost:4321');
  assert.equal((await get('https://evil.test')).headers.get('access-control-allow-origin'), null);
});

test('builds: every single-page build is stored with its spec version; identical HTML is not stored twice; restore', async () => {
  await call('PUT', '/api/pages/H-1', { spec });
  let r = await (await call('POST', '/api/pages/H-1/build')).json();
  assert.equal(r.build.build, 1);
  assert.equal(r.build.specVersion, 1);
  await call('PATCH', '/api/pages/H-1', { ops: [{ op: 'replace', path: '/title', value: 'Mới' }] });
  r = await (await call('POST', '/api/pages/H-1/build')).json();
  assert.equal(r.build.build, 2);
  assert.equal(r.build.specVersion, 2);
  const list = await (await call('GET', '/api/pages/H-1/builds')).json();
  assert.deepEqual(list.map((b: { build: number }) => b.build), [2, 1]);
  const html = await call('GET', '/api/pages/H-1/builds/1');
  assert.match(html.headers.get('content-type') ?? '', /html/);
  assert.match(await html.text(), /H-1/);
  const one = await (await call('GET', '/api/pages/H-1/builds/1/spec')).json();
  assert.equal(one.spec.title, 'Báo cáo');
  assert.equal(one.html, undefined);
  assert.equal((await call('GET', '/api/pages/H-1/builds/9')).status, 404);
  assert.equal((await call('GET', '/api/pages/H-1/builds/x')).status, 400);
  assert.equal((await (await call('GET', '/api/pages/H-1/versions/1')).json()).spec.title, 'Báo cáo');
  assert.equal((await call('GET', '/api/pages/H-1/versions/99')).status, 404);
  r = await (await call('POST', '/api/pages/H-1/builds/1/restore')).json();
  assert.equal(r.page.version, 3);
  assert.equal((await (await call('GET', '/api/pages/H-1')).json()).spec.title, 'Báo cáo');
});

test('hidden blocks: kept in the spec, a non-boolean flag is refused', async () => {
  const withHidden = { ...spec, body: [{ ...spec.body[0], children: [{ ...spec.body[0].children[0], hidden: true }] }] };
  assert.equal((await call('PUT', '/api/pages/HD-1', { spec: withHidden })).status, 201);
  assert.equal((await (await call('GET', '/api/pages/HD-1')).json()).spec.body[0].children[0].hidden, true);
  const bad = { ...spec, body: [{ ...spec.body[0], hidden: 'yes' }] };
  const r = await call('PUT', '/api/pages/HD-2', { spec: bad });
  assert.equal(r.status, 422);
  assert.match((await r.json()).errors.join(' '), /hidden: must be true or false/);
});

test('setup guide (no token) has this server URL; /mcp speaks MCP behind the token', async () => {
  const setup = await api(new Request('http://mk.test:8790/api/setup'));
  assert.equal(setup.status, 200);
  const text = await setup.text();
  assert.ok(text.includes('claude mcp add --transport http mock-kit http://mk.test:8790/mcp --header "Authorization: Bearer $MOCKKIT_API_TOKEN"'), text);
  assert.ok(!text.includes('{{'));
  const proxied = await (await api(new Request('http://internal/api/setup', { headers: { 'x-forwarded-proto': 'https', 'x-forwarded-host': 'mk.example' } }))).text();
  assert.ok(proxied.includes('https://mk.example/mcp'));

  const rpc = (body: unknown, token = 'secret') => api(new Request('http://x/mcp', {
    method: 'POST', body: JSON.stringify(body),
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
  }));
  assert.equal((await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'wrong')).status, 401);
  const init = await rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
  assert.equal(init.status, 200);
  assert.equal((await init.json()).result.serverInfo.name, 'mock-kit');
  const tools = await (await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json();
  const names = tools.result.tools.map((t: { name: string }) => t.name);
  for (const n of ['create_page', 'patch_page', 'build', 'page_builds', 'save_lesson']) assert.ok(names.includes(n), n);
  const listed = await (await rpc({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'list_pages', arguments: {} } })).json();
  assert.match(listed.result.content[0].text, /H-1/);
});

test('setup.sh: the plugin for this server (URL baked in), no token needed; odd hosts fall back', async () => {
  const sh = await (await api(new Request('http://mk.test:8790/api/setup.sh'))).text();
  assert.match(sh, /^#!\/bin\/sh/);
  for (const f of ['.claude-plugin/marketplace.json', 'mock-kit/.claude-plugin/plugin.json', 'mock-kit/.mcp.json', 'mock-kit/skills/pages/SKILL.md']) assert.ok(sh.includes(`"$DIR/${f}"`), f);
  assert.ok(sh.includes('${MOCKKIT_URL:-http://mk.test:8790}/mcp'));
  assert.ok(sh.includes('claude plugin install mock-kit@mock-kit'));
  assert.match(sh, /needs a token/);
  const odd = await (await api(new Request('http://x/api/setup.sh', { headers: { 'x-forwarded-host': 'a"; rm -rf ~; "' } }))).text();
  assert.ok(!odd.includes('rm -rf'));
  assert.ok(odd.includes('${MOCKKIT_URL:-http://127.0.0.1:8790}/mcp'));
});
