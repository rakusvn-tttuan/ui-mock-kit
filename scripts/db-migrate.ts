// Prepares the database before a build. Idempotent; runs on every Vercel build (see vercel.json).
//   - /api/rows table (mock_rows) when DATABASE_URL is set; skipped otherwise, so builds without a
//     database still work (pages fall back to in-memory state).
//   - page store tables (mk_*) when PAGE_STORE=sqlite|postgres; an empty store is seeded from tasks/*.json
//     and public/tasks/ (MOCKKIT_SEED=0 to skip), then the stored page images are written to public/tasks/
//     so the build ships images uploaded through the API.
import postgres from 'postgres';
import { SCHEMA } from '../api/rows.js';
import { describeStore, loadEnv, openStore, storeConfig } from '../db/index.ts';
import { exportAssets, seedStore } from '../mcp/pages.ts';

loadEnv();
const url = process.env.DATABASE_URL;
if (!url) {
  console.log('• db:migrate rows skipped (DATABASE_URL not set)');
} else {
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  await sql.unsafe(SCHEMA);
  await sql.end();
  console.log('✓ db:migrate rows done');
}

const config = storeConfig();
if (config.driver !== 'file') {
  const store = await openStore(config); // openStore runs the page store migration
  try {
    const seeded = process.env.MOCKKIT_SEED === '0' ? 0 : await seedStore(store);
    const files = await exportAssets(store);
    console.log(`✓ db:migrate page store done (${describeStore(config)}: ${(await store.list()).length} page(s)`
      + `${seeded ? `, ${seeded} seeded` : ''}, ${files} image(s) → public/tasks/)`);
  } finally {
    await store.close();
  }
}
