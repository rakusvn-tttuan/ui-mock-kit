// Container entrypoint (Dockerfile): prepare the page store, rebuild the site from it, then run
// the agent API (scripts/api.ts, :8790) and the password-gated site (scripts/serve-local.ts, :8787).
//   MOCKKIT_SEED=0           don't import tasks/*.json and skills/ into an empty SQL store
//   MOCKKIT_BUILD_ON_START=0 serve the dist/ baked into the image instead of rebuilding from the store
//   MOCKKIT_SITE_REBUILD=0   don't rebuild the site after store changes (default on with a SQL store)
import { spawn } from 'node:child_process';
import { describeStore, openStore, storeConfig, type PageStore } from '../db/index.ts';
import { buildPages, exportAssets, seedStore } from '../mcp/pages.ts';
import { exportSkillFiles, importSkills } from '../mcp/skills.ts';
import { ROOT } from '../mcp/repo.ts';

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
  if (process.env.MOCKKIT_SEED !== '0') { await seedStore(store); await importSkills(store, undefined, console.log, true); }
  const files = await exportAssets(store); // images kept in the database → public/tasks/ for the build
  const apps = await exportSkillFiles(store); // prebuilt skill apps → public/skills/
  console.log(`✓ page store ${describeStore(config)} · ${(await store.list()).length} page(s), ${files} image(s), ${(await store.listSkills()).length} skill(s), ${apps} app file(s)`);
} finally {
  await store.close();
}

if (config.driver !== 'file' && process.env.MOCKKIT_BUILD_ON_START !== '0') {
  const r = await buildPages();
  if (!r.ok) { console.error(`✗ build from the store failed:\n${r.error}`); process.exit(1); }
  console.log('✓ site rebuilt from the page store');
}

// /api/rows of the local site speaks TCP Postgres: when the store goes over WebSocket (5432 blocked), the
// site keeps its rows in the embedded PGlite instead.
const siteEnv = { ...process.env };
if (config.pgTransport === 'websocket') { delete siteEnv.DATABASE_URL; siteEnv.PAGE_STORE = 'file'; } // its db:migrate: rows only
const apiEnv = { ...process.env, MOCKKIT_SITE_REBUILD: process.env.MOCKKIT_SITE_REBUILD ?? (config.driver === 'file' ? '0' : '1') };
const children = [['scripts/api.ts', apiEnv], ['scripts/serve-local.ts', siteEnv]].map(([script, env]) =>
  spawn(process.execPath, [script as string], { cwd: ROOT, stdio: 'inherit', env: env as NodeJS.ProcessEnv }));
const stop = (code: number) => { for (const c of children) c.kill('SIGTERM'); process.exit(code); };
for (const c of children) c.on('exit', (code) => stop(code ?? 1));
process.on('SIGTERM', () => stop(0));
process.on('SIGINT', () => stop(0));
