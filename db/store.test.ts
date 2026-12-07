// One contract, three drivers: SQLite (node:sqlite, in memory), Postgres (PGlite, in-process WASM) and files.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { ConflictError, createSqlStore, dumpSql, type PageStore, type Sql } from './index.ts';
import { createFileStore } from './file.ts';
import { openSqlite, positional } from './sqlite.ts';
import { KEEP_VERSIONS } from './sql.ts';

function pglite(db: PGlite): Sql {
  const conn = (c: PGlite | Transaction, inTx: boolean): Sql => ({
    dialect: 'postgres',
    query: async <T>(text: string, params: unknown[] = []) => (await c.query<T>(text, params)).rows,
    exec: async (text) => { await c.exec(text); },
    tx: <T>(fn: (sql: Sql) => Promise<T>) => (inTx ? fn(conn(c, true)) : db.transaction((t) => fn(conn(t, true)))),
    close: async () => {},
  });
  return conn(db, false);
}

const temp = await mkdtemp(join(tmpdir(), 'mk-store-'));
after(() => rm(temp, { recursive: true, force: true }));

const drivers: [string, () => Promise<PageStore>][] = [
  ['sqlite', async () => createSqlStore(openSqlite(':memory:'))],
  ['postgres (PGlite)', async () => createSqlStore(pglite(new PGlite()))],
  ['file', async () => createFileStore(await mkdtemp(join(temp, 'f-')))],
];

const spec = {
  body: [{ c: 'Section', id: 'a', title: 'A', children: [{ c: 'Prose', text: 'x' }] }],
  title: 'Trang thử',
  layout: { main: 'grid' },
  data: { zeta: [{ n: 1 }], alpha: [{ n: 2 }] },
};

for (const [name, open] of drivers) {
  describe(`page store: ${name}`, async () => {
    const store = await open();
    await store.migrate();
    after(() => store.close());

    test('put → get returns the same spec (layout, data order kept), keys in canonical order', async () => {
      const meta = await store.put('P-1', spec);
      assert.equal(meta.title, 'Trang thử');
      const page = await store.get('P-1');
      assert.deepEqual(page?.spec, spec);
      assert.deepEqual(Object.keys(page!.spec), ['title', 'layout', 'data', 'body']);
      assert.deepEqual(Object.keys(page!.spec.data as object), ['zeta', 'alpha']);
      assert.equal(await store.get('missing'), null);
    });

    test('list, optimistic lock, remove', async () => {
      const v1 = (await store.get('P-1'))!.version;
      await assert.rejects(store.put('P-1', spec, { expectVersion: v1 - 1 }), ConflictError);
      await assert.rejects(store.put('NEW', spec, { expectVersion: 3 }), ConflictError);
      if (name === 'file') await new Promise((r) => setTimeout(r, 20)); // mtime-based versions
      const v2 = await store.put('P-1', { ...spec, title: 'Đổi tên' }, { expectVersion: v1 });
      assert.ok(v2.version > v1);
      assert.deepEqual((await store.list()).map((p) => [p.id, p.title]), [['P-1', 'Đổi tên']]);
      assert.equal(await store.remove('P-1'), true);
      assert.equal(await store.remove('P-1'), false);
      assert.deepEqual(await store.list(), []);
    });

    test('rejects ids that could escape the store', async () => {
      await assert.rejects(store.put('../x', spec), /invalid id/);
    });

    test('settings: set, overwrite, delete', async () => {
      await store.setSetting('layout', { main: 'single' });
      await store.setSetting('layout', { main: 'tabs' });
      await store.setSetting('note', 'chuỗi');
      assert.deepEqual(await store.settings(), { layout: { main: 'tabs' }, note: 'chuỗi' });
      await store.setSetting('note', undefined);
      assert.deepEqual(await store.settings(), { layout: { main: 'tabs' } });
    });

    test('assets: put, overwrite, get bytes back, list, removed with the page', async () => {
      await store.put('A-1', spec);
      const png = new Uint8Array([137, 80, 78, 71, 0, 255]);
      await store.putAsset('A-1', 'b.png', png);
      await store.putAsset('A-1', 'a.jpg', new Uint8Array([1]));
      await store.putAsset('A-1', 'a.jpg', new Uint8Array([1, 2, 3]));
      assert.deepEqual(await store.getAsset('A-1', 'b.png'), png);
      assert.equal(await store.getAsset('A-1', 'none.png'), null);
      assert.deepEqual(await store.assets('A-1'), [{ id: 'A-1', file: 'a.jpg', size: 3 }, { id: 'A-1', file: 'b.png', size: 6 }]);
      assert.deepEqual((await store.assets()).map((a) => a.file), ['a.jpg', 'b.png']);
      await assert.rejects(store.putAsset('A-1', '../x.png', png), /invalid asset/);
      await assert.rejects(store.putAsset('A-1', 'x.exe', png), /invalid asset/);
      await store.remove('A-1');
      assert.deepEqual(await store.assets(), []);
    });

    test('skills: put → get (lesson order, story), list, lock, files, remove', async () => {
      const manifest = { title: 'Khoá', tracks: [{ title: 'T', lessons: [{ id: '1.2', title: 'b' }, { id: '1.1', title: 'a' }] }] };
      const lesson = (t: string) => ({ title: t, body: [{ c: 'Prose', text: t }] });
      const meta = await store.putSkill('k1', { manifest, lessons: { '1-2': lesson('b'), '1-1': lesson('a') }, story: '# S' });
      assert.equal(meta.lessons, 2);
      const got = (await store.getSkill('k1'))!;
      assert.deepEqual(got.skill.manifest, manifest);
      assert.deepEqual(Object.keys(got.skill.lessons), ['1-2', '1-1']); // manifest (learning) order
      assert.equal(got.skill.story, '# S');
      assert.deepEqual((await store.listSkills()).map((x) => [x.id, x.title, x.lessons]), [['k1', 'Khoá', 2]]);
      await assert.rejects(store.putSkill('k1', got.skill, { expectVersion: got.version - 1 }), ConflictError);
      if (name === 'file') await new Promise((r) => setTimeout(r, 20));
      await store.putSkill('k1', { manifest, lessons: { '1-1': lesson('a2') } }, { expectVersion: got.version });
      const again = (await store.getSkill('k1'))!;
      assert.deepEqual(Object.keys(again.skill.lessons), ['1-1']); // replaced as a whole
      assert.equal(again.skill.story, undefined);
      await assert.rejects(store.putSkill('k1', { manifest, lessons: { '../x': lesson('x') } }), /invalid lesson slug/);
      const html = new TextEncoder().encode('<html></html>');
      await store.putSkillFile('k1', 'app.html', html);
      assert.deepEqual(await store.getSkillFile('k1', 'app.html'), html);
      assert.deepEqual(await store.skillFiles(), [{ id: 'k1', file: 'app.html', size: html.length }]);
      await assert.rejects(store.putSkillFile('k1', 'x.exe', html), /invalid skill file/);
      assert.equal(await store.removeSkill('k1'), true);
      assert.equal(await store.getSkill('k1'), null);
      assert.deepEqual(await store.skillFiles(), []);
      assert.equal(await store.removeSkill('k1'), false);
    });

    test('builds: numbered per page, newest first, same HTML not stored twice, removed with the page', async () => {
      await store.put('BLD', spec);
      const b1 = await store.putBuild('BLD', { html: '<p>1</p>', spec, specVersion: 1, note: 'first' });
      assert.equal(b1.build, 1);
      assert.equal((await store.putBuild('BLD', { html: '<p>1</p>', spec })).build, 1);
      const b2 = await store.putBuild('BLD', { html: '<p>2</p>', spec: { ...spec, title: 'hai' } });
      assert.equal(b2.build, 2);
      assert.deepEqual((await store.builds('BLD')).map((b) => b.build), [2, 1]);
      const got = (await store.getBuild('BLD', 1))!;
      assert.equal(got.html, '<p>1</p>');
      assert.equal(got.specVersion, 1);
      assert.equal(got.note, 'first');
      assert.deepEqual(got.spec, spec);
      assert.equal((await store.getBuild('BLD', 2))!.spec.title, 'hai');
      assert.equal(await store.getBuild('BLD', 9), null);
      await store.remove('BLD');
      assert.deepEqual(await store.builds('BLD'), []);
    });

    test('project items: put → get, per-kind list, lock, "_" shared templates, remove', async () => {
      const def = { name: 'cq.X', doc: 'x', props: {}, body: [{ c: 'Prose', text: 'x' }], example: {} };
      const c1 = await store.putItem('cq', 'component', 'cq.X', def, { expectVersion: 0, note: 'first' });
      assert.deepEqual((await store.getItem('cq', 'component', 'cq.X'))!.doc, def);
      await store.putItem('cq', 'theme', 'theme', { skins: { a: {} } });
      await store.putItem('cq', 'template', 'flow', spec);
      await store.putItem('_', 'template', 'shared-one', spec);
      assert.deepEqual((await store.listItems({ project: 'cq' })).map((m) => `${m.kind}:${m.name}`).sort((a, b) => a.localeCompare(b)), ['component:cq.X', 'template:flow', 'theme:theme']);
      assert.deepEqual((await store.listItems({ project: 'cq', kind: 'template' })).map((m) => m.name), ['flow']);
      assert.ok((await store.listItems({ kind: 'template' })).some((m) => m.project === '_' && m.name === 'shared-one'));
      await assert.rejects(store.putItem('cq', 'component', 'cq.X', def, { expectVersion: c1.version + 99 }), ConflictError);
      await assert.rejects(store.putItem('Bad Project', 'template', 'x', spec), /invalid project/);
      await assert.rejects(store.putItem('cq', 'nope' as never, 'x', spec), /invalid kind/);
      if (name === 'file') await new Promise((r) => setTimeout(r, 20));
      const c2 = await store.putItem('cq', 'component', 'cq.X', { ...def, doc: 'y' }, { expectVersion: c1.version });
      assert.notEqual(c2.version, c1.version);
      assert.equal(await store.removeItem('cq', 'component', 'cq.X'), true);
      assert.equal(await store.removeItem('cq', 'component', 'cq.X'), false);
      assert.equal(await store.getItem('cq', 'component', 'cq.X'), null);
      await store.removeItem('_', 'template', 'shared-one');
    });

    if (name !== 'file') {
      test('history keeps full specs, newest first, pruned to KEEP_VERSIONS', async () => {
        for (let i = 1; i <= KEEP_VERSIONS + 2; i++) await store.put('H', { ...spec, title: `v${i}` }, { note: i === 1 ? 'first' : undefined });
        const versions = await store.history('H');
        assert.equal(versions.length, KEEP_VERSIONS);
        assert.equal(versions[0].version, KEEP_VERSIONS + 2);
        assert.equal(((await store.getVersion('H', KEEP_VERSIONS + 2))!).title, `v${KEEP_VERSIONS + 2}`);
        assert.equal(await store.getVersion('H', 1), null);
      });

      test('a failed write leaves no partial page', async () => {
        await assert.rejects(store.put('T', { ...spec, data: { bad: 1n } as never }));
        assert.equal(await store.get('T'), null);
      });
    }
  });
}

test('file driver writes readable JSON to tasks/<id>.json', async () => {
  const root = await mkdtemp(join(temp, 'r-'));
  await createFileStore(root).put('F-1', spec);
  assert.deepEqual(JSON.parse(await readFile(join(root, 'tasks', 'F-1.json'), 'utf8')), spec);
});

test('sqlite placeholders: ?n becomes ? with params in order of use', () => {
  assert.deepEqual(positional('a = ?2 AND b = ?1 OR c = ?2', ['x', 'y']), ['a = ? AND b = ? OR c = ?', ['y', 'x', 'y']]);
});

test('SQL dump of any store loads into Postgres, twice (idempotent), with the same pages and skills', async () => {
  const src = createFileStore(await mkdtemp(join(temp, 'd-')));
  await src.put('D-1', { ...spec, title: "O'Brien — \\x" });
  await src.putAsset('D-1', 'a.png', new Uint8Array([0, 1, 2, 255]));
  await src.setSetting('layout', { main: 'tabs' });
  const manifest = { title: 'K', tracks: [{ title: 'T', lessons: [{ id: '0.1', title: 'a' }] }] };
  await src.putSkill('k', { manifest, lessons: { '0-1': { title: 'a', body: [{ c: 'Prose', text: 'x' }] } }, story: "it's" });
  await src.putSkillFile('k', 'app.html', new TextEncoder().encode('<p>'));
  await src.putItem('cq', 'component', 'cq.X', { name: 'cq.X', note: "it's" });
  let text = '';
  for await (const chunk of dumpSql(src, { source: 'test' })) text += chunk;

  const db = new PGlite();
  await db.exec(text);
  await db.exec(text);
  const dst = createSqlStore(pglite(db));
  const page = (await dst.get('D-1'))!;
  assert.deepEqual(page.spec, (await src.get('D-1'))!.spec);
  assert.equal(page.version, 2);
  assert.deepEqual((await dst.history('D-1')).map((v) => v.version), [2, 1]);
  assert.deepEqual(await dst.getAsset('D-1', 'a.png'), new Uint8Array([0, 1, 2, 255]));
  assert.deepEqual(await dst.settings(), { layout: { main: 'tabs' } });
  const skill = (await dst.getSkill('k'))!;
  assert.deepEqual(skill.skill, (await src.getSkill('k'))!.skill);
  assert.equal(skill.version, 2);
  assert.equal(new TextDecoder().decode((await dst.getSkillFile('k', 'app.html'))!), '<p>');
  const item = (await dst.getItem('cq', 'component', 'cq.X'))!;
  assert.deepEqual(item.doc, { name: 'cq.X', note: "it's" });
  assert.equal(item.version, 2);
  await db.close();
});
