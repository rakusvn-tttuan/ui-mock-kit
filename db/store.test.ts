// One contract, three drivers: SQLite (node:sqlite, in memory), Postgres (PGlite, in-process WASM) and files.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PGlite, type Transaction } from '@electric-sql/pglite';
import { ConflictError, createSqlStore, type PageStore, type Sql } from './index.ts';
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
