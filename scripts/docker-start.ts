// Container entrypoint (Dockerfile): prepare the page store, rebuild the site from it, then run
// the agent API (scripts/api.ts, :8790) and the password-gated site (scripts/serve-local.ts, :8787).
//   MOCKKIT_SEED=0           don't import tasks/*.json into an empty SQL store
//   MOCKKIT_BUILD_ON_START=0 serve the dist/ baked into the image instead of rebuilding from the store
import { spawn } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describeStore, openStore, storeConfig, type PageStore } from '../db/index.ts';
import { buildPages, savePage } from '../mcp/pages.ts';
import { ROOT, TASKS } from '../mcp/repo.ts';

const config = storeConfig();

/** Postgres may still be starting (compose has no ordering across profiles): retry for ~60 s. */
async function connect(): Promise<PageStore> {
  for (let i = 1; ; i++) {
    try { return await openStore(config); } catch (e) {
      if (i >= 30) throw e;
      console.log(`… waiting for ${describeStore(config)} (${(e as Error).message})`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

const store = await connect();
try {
  const count = (await store.list()).length;
  if (config.driver !== 'file' && count === 0 && process.env.MOCKKIT_SEED !== '0') {
    const ids = (await readdir(TASKS)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
    for (const id of ids) {
      const r = await savePage(store, id, JSON.parse(await readFile(join(TASKS, `${id}.json`), 'utf8')), { note: 'seed from image' });
      console.log(r.ok ? `✓ seeded ${id}` : `✗ ${id}: ${r.errors.join('; ')}`);
    }
  }
  console.log(`✓ page store ${describeStore(config)} · ${(await store.list()).length} page(s)`);
} finally {
  await store.close();
}

if (config.driver !== 'file' && process.env.MOCKKIT_BUILD_ON_START !== '0') {
  const r = await buildPages();
  if (!r.ok) { console.error(`✗ build from the store failed:\n${r.error}`); process.exit(1); }
  console.log('✓ site rebuilt from the page store');
}

const children = ['scripts/api.ts', 'scripts/serve-local.ts'].map((script) =>
  spawn(process.execPath, [script], { cwd: ROOT, stdio: 'inherit', env: process.env }));
const stop = (code: number) => { for (const c of children) c.kill('SIGTERM'); process.exit(code); };
for (const c of children) c.on('exit', (code) => stop(code ?? 1));
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
