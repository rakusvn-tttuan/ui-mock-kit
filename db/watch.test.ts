import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSqlStore, debounced, watchStore, type StoreWrite } from './index.ts';
import { openSqlite } from './sqlite.ts';

test('watchStore reports writes (not reads, not failed removes); debounced coalesces bursts', async () => {
  const seen: StoreWrite[] = [];
  const store = watchStore(createSqlStore(openSqlite(':memory:')), (op) => seen.push(op));
  await store.migrate();
  await store.put('W', { title: 'w', body: [] });
  await store.get('W');
  await store.list();
  assert.equal(await store.remove('nope'), false);
  await store.putItem('cq', 'theme', 'theme', { skins: {} });
  await store.remove('W');
  assert.deepEqual(seen, ['put', 'putItem', 'remove']);
  assert.equal(store.driver, 'sqlite');

  let runs = 0;
  const schedule = debounced(async () => { runs++; }, 20);
  schedule(); schedule(); schedule();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(runs, 1);
  await store.close();
});
