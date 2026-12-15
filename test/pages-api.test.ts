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
  buildHome: async () => { builds.push('home'); return { ok: true, files: ['out/_home/index.html'] }; },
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
  assert.deepEqual((await (await call('POST', '/api/build/home')).json()).files, ['out/_home/index.html']);
  assert.equal((await call('POST', '/api/build/nope')).status, 404);
  assert.deepEqual(builds, ['B-1', undefined, 'home']);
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

  // Shared templates go to the store (project "_"), version-checked like pages.
  const put = (spec: unknown, version?: number) => call('PUT', '/api/templates/my-kind', { spec, version });
  assert.equal((await put({ title: 't', body: [] })).status, 422);
  assert.equal((await put(lesson)).status, 201);
  assert.equal((await put(lesson)).status, 428);
  assert.equal((await put(lesson, 7)).status, 409);
  assert.equal((await put({ ...lesson, title: 'v2' }, 1)).status, 200);
  r = await call('GET', '/api/templates/my-kind');
  assert.equal(r.headers.get('x-mockkit-version'), '2');
  assert.equal((await r.json()).title, 'v2');
  assert.ok((await (await call('GET', '/api/templates')).json()).includes('my-kind'));
  assert.equal((await store.history('my-kind')).length, 0); // not a page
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
  await call('PATCH', '/api/pages/H-1', { ops: [{ op: 'replace', path: '/title', value: 'Mới' }], version: 1 });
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

// Two-way checks between people in the page builder and agents (API / MCP) editing the same page.
test('two-way: an existing page is only written against the version read (428 without, 409 stale)', async () => {
  await call('PUT', '/api/pages/TW-1', { spec });
  let r = await call('PUT', '/api/pages/TW-1', { spec: { ...spec, title: 'agent, no version' } });
  assert.equal(r.status, 428);
  assert.equal((await r.json()).version, 1);
  r = await call('PATCH', '/api/pages/TW-1', { ops: [{ op: 'replace', path: '/title', value: 'x' }] });
  assert.equal(r.status, 428);
  // the builder saves v2 (moves / edits); an agent still holding v1 is refused, re-reads, succeeds
  const moved = { ...spec, body: [{ ...spec.body[0], title: 'Sửa trong builder' }] };
  assert.equal((await call('PUT', '/api/pages/TW-1', { spec: moved, version: 1, note: 'page builder', unhide: true })).status, 200);
  r = await call('PATCH', '/api/pages/TW-1', { ops: [{ op: 'replace', path: '/body/0/title', value: 'agent' }], version: 1 });
  assert.equal(r.status, 409);
  assert.equal((await r.json()).version, 2);
  assert.equal((await call('PATCH', '/api/pages/TW-1', { ops: [{ op: 'add', path: '/summary', value: 's' }], version: 2 })).status, 200);
  const history = (await (await call('GET', '/api/pages/TW-1/history')).json()).versions;
  assert.equal(history.find((v: { version: number }) => v.version === 2).note, 'page builder');
});

test('two-way: blocks hidden in the builder stay hidden unless the writer says so', async () => {
  const card = spec.body[0].children[0];
  const withHidden = { ...spec, body: [{ ...spec.body[0], children: [{ ...card, hidden: true }, { ...card, id: 'c2', title: 'C2' }] }] };
  await call('PUT', '/api/pages/TW-2', { spec: withHidden });
  // an agent regenerates the whole spec from an old copy (no hidden flag) → refused, names the block
  const regenerated = { ...spec, body: [{ ...spec.body[0], children: [card, { ...card, id: 'c2', title: 'C2' }] }] };
  let r = await call('PUT', '/api/pages/TW-2', { spec: regenerated, version: 1 });
  assert.equal(r.status, 409);
  assert.match((await r.json()).unhidden[0], /body\[0\]\.children\[0\] \(Card:c\)/);
  // a stale copy is reported as a version conflict first (re-read), not as the hidden blocks
  r = await call('PUT', '/api/pages/TW-2', { spec: regenerated, version: 9 });
  assert.equal(r.status, 409);
  const stale = await r.json();
  assert.equal(stale.unhidden, undefined);
  assert.equal(stale.version, 1);
  // a patch replacing the hidden block with one without the flag → refused too
  r = await call('PATCH', '/api/pages/TW-2', { ops: [{ op: 'replace', path: '/body/0/children/0', value: card }], version: 1 });
  assert.equal(r.status, 409);
  // moving the hidden block (builder drag and drop) is not a loss; editing beside it is fine
  const swapped = { ...spec, body: [{ ...spec.body[0], children: [{ ...card, id: 'c2', title: 'C2' }, { ...card, hidden: true }] }] };
  assert.equal((await call('PUT', '/api/pages/TW-2', { spec: swapped, version: 1 })).status, 200);
  // explicit show: a patch on …/hidden, or unhide: true
  assert.equal((await call('PATCH', '/api/pages/TW-2', { ops: [{ op: 'remove', path: '/body/0/children/1/hidden' }], version: 2 })).status, 200);
  assert.equal((await call('PUT', '/api/pages/TW-2', { spec: withHidden, version: 3 })).status, 200);
  assert.equal((await call('PUT', '/api/pages/TW-2', { spec: regenerated, version: 4, unhide: true })).status, 200);
});

test('two-way: /html serves only a build of the current version (a later builder edit → 409 until rebuilt)', async () => {
  await call('PUT', '/api/pages/TW-3', { spec: { ...spec, body: [{ ...spec.body[0], children: [{ ...spec.body[0].children[0], hidden: true }, { c: 'Prose', text: 'y' }] }] } });
  const built = await (await call('POST', '/api/pages/TW-3/build')).json();
  assert.equal(built.hidden, 1);
  let r = await call('GET', '/api/pages/TW-3/html');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-mockkit-version'), '1');
  await call('PATCH', '/api/pages/TW-3', { ops: [{ op: 'replace', path: '/title', value: 'builder' }], version: 1 });
  r = await call('GET', '/api/pages/TW-3/html');
  assert.equal(r.status, 409);
  assert.deepEqual((({ version, buildVersion }) => ({ version, buildVersion }))(await r.json()), { version: 2, buildVersion: 1 });
  await call('POST', '/api/pages/TW-3/build');
  r = await call('GET', '/api/pages/TW-3/html');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('x-mockkit-version'), '2');
});

test('two-way over MCP: create_page / patch_page need the version; get_page shows hidden blocks and a stale build', async () => {
  const rpc = async (name: string, args: unknown) => (await (await api(new Request('http://x/mcp', {
    method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
    headers: { authorization: 'Bearer secret', 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
  }))).json()).result;
  let r = await rpc('patch_page', { id: 'TW-3', ops: [{ op: 'replace', path: '/title', value: 'm' }] });
  assert.ok(r.isError);
  assert.match(r.content[0].text, /^Version required/);
  r = await rpc('patch_page', { id: 'TW-3', ops: [{ op: 'replace', path: '/title', value: 'm' }], version: 2 });
  assert.ok(!r.isError, r.content[0].text);
  r = await rpc('get_page', { id: 'TW-3' });
  assert.match(r.content[0].text, /^v3 · hidden \(not published\): body\[0\]\.children\[0\] · last build #2 from v2 \(stale/);
  r = await rpc('create_page', { id: 'TW-3', spec, version: 3 });
  assert.match(r.content[0].text, /^Would publish hidden blocks/);
});
