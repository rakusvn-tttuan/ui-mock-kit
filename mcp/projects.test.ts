// Project scope service (issue #23) over an in-memory SQLite store: import_project, templates, components, theme,
// pages that use them, and the HTTP routes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createSqlStore } from '../db/index.ts';
import { openSqlite } from '../db/sqlite.ts';
import {
  exportProject, getComponentDef, getTemplate, importProject, listProjects, listStoreTemplates, listTemplates, projectCatalog, saveComponent, saveTemplate, saveTheme,
} from './projects.ts';
import { patchPage, savePage } from './pages.ts';
import { createPagesApi } from './http.ts';

const bundle = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'docs', 'examples', 'cq.bundle.json'), 'utf8'));
const store = createSqlStore(openSqlite(':memory:'));
await store.migrate();

test('import_project: validated as a whole, nothing written on error', async () => {
  const broken = structuredClone(bundle);
  broken.components[0].body[0].children[0].then.c = 'Nope';
  broken.templates.flow.body[0].steps = 'x';
  broken.theme.skins.game.light.bg = 'red;}';
  const r = await importProject(store, 'cq', broken);
  assert.ok(!r.ok);
  if (!r.ok) {
    assert.ok(r.errors.some((e) => e.startsWith('bundle.theme.skins.game.light.bg:')));
    assert.ok(r.errors.some((e) => e.startsWith('bundle.components[0] (cq.Decision).example<cq.Decision>[0].children[0].c:')), r.errors.join('\n'));
    assert.ok(r.errors.some((e) => e.startsWith('bundle.templates.flow.body[0].steps:')));
  }
  assert.deepEqual(await store.listItems({ project: 'cq' }), []);
  assert.ok(!(await importProject(store, 'CQ', bundle)).ok);
  assert.ok(!(await importProject(store, 'cq', { theme: bundle.theme, extra: 1 })).ok);
});

test('import_project: dry run, create, unchanged on re-import, prune', async () => {
  const dry = await importProject(store, 'cq', bundle, { dryRun: true });
  assert.ok(dry.ok && dry.created.length === 10 && dry.dryRun);
  assert.deepEqual(await store.listItems({ project: 'cq' }), []);
  const r = await importProject(store, 'cq', bundle);
  assert.ok(r.ok && r.created.length === 10);
  const again = await importProject(store, 'cq', bundle);
  assert.ok(again.ok && again.unchanged.length === 10 && again.created.length === 0);
  const smaller = { ...bundle, components: bundle.components.filter((c: { name: string }) => c.name !== 'cq.Milestone') };
  const pruned = await importProject(store, 'cq', smaller, { prune: true });
  assert.ok(pruned.ok);
  if (pruned.ok) assert.deepEqual(pruned.removed, ['component cq.Milestone']);
  await importProject(store, 'cq', bundle);
  assert.deepEqual(await exportProject(store, 'cq'), {
    theme: bundle.theme,
    components: [...bundle.components].sort((a, b) => a.name.localeCompare(b.name)),
    templates: Object.fromEntries(Object.keys(bundle.templates).sort().map((k) => [k, bundle.templates[k]])),
  });
});

test('catalog and get_component: signatures, skins, example expanded', async () => {
  const text = await projectCatalog(store, 'cq');
  assert.match(text, /skins: doc\|game/);
  assert.match(text, /^cq\.FlowCard\{id, title, actor, trigger, result, steps:\{from, to, msg\}\[\]/m);
  const view = (await getComponentDef(store, 'cq.FlowCard'))!;
  assert.equal(view.version, 1);
  assert.equal((view.expanded[0] as { c: string }).c, 'Card');
  assert.match(JSON.stringify(view.expanded), /sequenceDiagram\\n {2}Client->>Server/);
  assert.equal(await getComponentDef(store, 'cq.FlowCard', 'other'), null);
});

test('save_component: prefix, example validated, version lock (428 / 409)', async () => {
  const def = { name: 'cq.Note', doc: 'n', props: { text: { type: 'string' } }, body: [{ c: 'Callout', tone: 'info', text: '{{text}}' }], example: { text: 'x' } };
  assert.ok(!(await saveComponent(store, 'xx', def)).ok);
  const bad = await saveComponent(store, 'cq', { ...def, example: {} });
  assert.ok(!bad.ok && bad.errors[0] === 'example.text: Invalid input: expected string, received undefined');
  const ok = await saveComponent(store, 'cq', def, { requireVersion: true });
  assert.ok(ok.ok && ok.item.version === 1 && JSON.stringify(ok.expanded) === '[{"c":"Callout","tone":"info","text":"x"}]');
  const missing = await saveComponent(store, 'cq', def, { requireVersion: true });
  assert.ok(!missing.ok && missing.precondition && missing.conflict === 1);
  const stale = await saveComponent(store, 'cq', def, { requireVersion: true, expectVersion: 5 });
  assert.ok(!stale.ok && stale.conflict === 1);
  // a component may use another one of the project
  const outer = { name: 'cq.Notes', doc: 'n', props: { items: { type: 'array', items: { type: 'string' } } }, body: [{ $each: 'items', as: 't', do: { c: 'cq.Note', text: '{{t}}' } }], example: { items: ['a', 'b'] } };
  const r = await saveComponent(store, 'cq', outer);
  assert.ok(r.ok && r.expanded!.length === 2);
});

test('data-bound component: its example may name any source; a page using it must still declare the source', async () => {
  const def = {
    name: 'dq.Browse', doc: 'table + detail of one source',
    props: { source: { type: 'string' }, cols: { type: 'array', items: { type: 'object', props: { key: { type: 'string' }, label: { type: 'string' } } } } },
    body: [{ c: 'FilterBar', source: '{{source}}' }, { c: 'DataTable', source: '{{source}}', cols: '{{cols}}' }],
    example: { source: 'tasks', cols: [{ key: 'title', label: 'Title' }] },
  };
  const saved = await saveComponent(store, 'dq', def);
  assert.ok(saved.ok, saved.ok ? '' : saved.errors.join('\n'));
  const use = { c: 'dq.Browse', source: 'tasks', cols: [{ key: 'title', label: 'Title' }] };
  const bad = await saveTemplate(store, 'dq', 'board', { title: 'b', project: 'dq', body: [use] });
  assert.ok(!bad.ok && bad.errors.some((e) => e.includes('unknown source "tasks"')), JSON.stringify(bad));
  const ok = await saveTemplate(store, 'dq', 'board', { title: 'b', project: 'dq', data: { tasks: [] }, body: [use] });
  assert.ok(ok.ok, ok.ok ? '' : ok.errors.join('\n'));
});

test('templates: project first, then shared, then the kit; validated with the project context', async () => {
  assert.equal((await getTemplate(store, 'flow', 'cq'))!.source, 'project');
  assert.equal((await getTemplate(store, 'bug-report', 'cq'))!.source, 'kit');
  assert.equal(await getTemplate(store, 'flow'), null);
  const names = (await listTemplates(store, 'cq')).map((t) => `${t.name}:${t.source}`);
  assert.ok(names.includes('flow:project') && names.includes('artifact-report:kit'));
  const shared = await saveTemplate(store, '_', 'bug-report', { title: 'shadow', body: [{ c: 'Prose', text: 'x' }] });
  assert.ok(shared.ok);
  assert.equal((await getTemplate(store, 'bug-report', 'cq'))!.source, 'shared');
  const wrong = await saveTemplate(store, 'cq', 'x', { title: 'x', project: 'other', body: [{ c: 'Prose', text: 'x' }] });
  assert.ok(!wrong.ok && /declares "other"/.test(wrong.errors[0]));
  const comp = await saveTemplate(store, 'cq', 'x', { title: 'x', project: 'cq', body: [{ c: 'cq.Note' }] });
  assert.ok(!comp.ok && comp.errors[0].startsWith('body[0].text:'));
});

test('pages use the project: components expanded on validation, spec stored as written; theme keeps used skins', async () => {
  const spec = { title: 'Trang', project: 'cq', skin: 'doc', body: [{ c: 'cq.Decision', q: 'Q?' }, { c: 'Prose', text: 'x', skin: 'game' }] };
  const r = await savePage(store, 'CQ-1', spec);
  assert.ok(r.ok, r.ok ? '' : r.errors.join('\n'));
  assert.deepEqual((await store.get('CQ-1'))!.spec.body, spec.body);
  const p = await patchPage(store, 'CQ-1', [{ op: 'add', path: '/body/0/status', value: 'maybe' }]);
  assert.ok(!p.ok && p.errors[0].startsWith('body[0].status:'), JSON.stringify(p));
  const noGame = { ...bundle.theme, skins: { doc: bundle.theme.skins.doc } };
  const t = await saveTheme(store, 'cq', noGame, { expectVersion: 1 });
  assert.ok(!t.ok && /"game" is used by page CQ-1/.test(t.errors[0]), t.ok ? '' : t.errors.join('\n'));
  assert.deepEqual((await listProjects(store)).find((s) => s.project === 'cq'), { project: 'cq', templates: 4, components: 7, theme: true, pages: 1 });
});

test('listStoreTemplates: every stored template of every project, shared ones as "_", with title; HTTP ?store=1', async () => {
  const s = createSqlStore(openSqlite(':memory:'));
  await s.migrate();
  assert.ok((await saveTemplate(s, '_', 'weekly', { title: 'Báo cáo tuần', body: [{ c: 'Prose', text: 'x' }] })).ok);
  assert.ok((await saveTemplate(s, 'zz', 'board', { title: 'Bảng', summary: 'tóm tắt', project: 'zz', body: [{ c: 'Prose', text: 'y' }] })).ok);
  assert.ok((await saveTemplate(s, 'aa', 'note', { title: 'Ghi chú', body: [{ c: 'Prose', text: 'z' }] })).ok);
  const list = await listStoreTemplates(s);
  assert.deepEqual(list.map((t) => [t.project, t.name, t.version, t.title]), [['_', 'weekly', 1, 'Báo cáo tuần'], ['aa', 'note', 1, 'Ghi chú'], ['zz', 'board', 1, 'Bảng']]);
  assert.equal(list[2].summary, 'tóm tắt');
  const api = createPagesApi(s, { token: 't' });
  const r = await api(new Request('http://x/api/templates?store=1', { headers: { authorization: 'Bearer t' } }));
  assert.deepEqual((await r.json()).map((t: { project: string; name: string }) => `${t.project}/${t.name}`), ['_/weekly', 'aa/note', 'zz/board']);
  await s.close();
});

test('HTTP: /api/projects routes, catalog with project, template PUT note', async () => {
  const api = createPagesApi(store, { token: 't' });
  const call = (method: string, path: string, body?: unknown) => api(new Request(`http://x${path}`, {
    method, headers: { authorization: 'Bearer t' }, body: body === undefined ? undefined : JSON.stringify(body),
  }));
  assert.ok((await (await call('GET', '/api/projects')).json()).some((s: { project: string }) => s.project === 'cq'));
  assert.match(await (await call('GET', '/api/catalog?project=cq')).text(), /cq\.Decision\{/);
  assert.match(await (await call('GET', '/api/projects/cq/catalog')).text(), /# project cq/);
  const comp = await (await call('GET', '/api/projects/cq/components/cq.Decision')).json();
  assert.equal(comp.definition.name, 'cq.Decision');
  assert.equal((await call('PUT', '/api/projects/cq/components/cq.Other', { definition: comp.definition })).status, 400);
  assert.equal((await call('PUT', '/api/projects/cq/components/cq.Decision', { definition: comp.definition })).status, 428);
  assert.equal((await call('PUT', '/api/projects/cq/components/cq.Decision', { definition: comp.definition, version: comp.version })).status, 200);
  const theme = await (await call('GET', '/api/projects/cq/theme')).json();
  assert.equal((await call('PUT', '/api/projects/cq/theme', { theme: { skins: { doc: { light: { bg: 'javascript:x' } } } }, version: theme.version })).status, 422);
  const tpl = await (await call('GET', '/api/projects/cq/templates/flow')).json();
  assert.equal(tpl.source, 'project');
  let r = await call('PUT', '/api/projects/cq/bundle', { bundle, dryRun: true });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).dryRun, true);
  r = await call('PUT', '/api/projects/cq/bundle', { bundle: { components: [{}] } });
  assert.equal(r.status, 422);
  assert.ok((await r.json()).errors.length > 0);
  assert.equal((await call('GET', '/api/projects/Bad')).status, 400);
  assert.ok((await (await call('GET', '/api/projects/cq')).json()).length >= 10);
  assert.deepEqual(await (await call('DELETE', '/api/projects/cq/components/cq.Notes')).json(), { deleted: true });
  await call('PUT', '/api/pages/API-1', { spec: { title: 'x', body: [{ c: 'Prose', text: 'x' }] } });
  assert.equal((await store.history('API-1'))[0].note, 'api');
});
