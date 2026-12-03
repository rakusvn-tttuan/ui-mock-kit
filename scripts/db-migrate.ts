// Creates/updates the database schemas. Idempotent; runs on every Vercel build (see vercel.json).
//   - /api/rows table (mock_rows) when DATABASE_URL is set; skipped otherwise, so builds without a
//     database still work (pages fall back to in-memory state).
//   - page store tables (mk_*) when PAGE_STORE=sqlite|postgres.
import postgres from 'postgres';
import { SCHEMA } from '../api/rows.js';
import { describeStore, loadEnv, openStore, storeConfig } from '../db/index.ts';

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
  await store.close();
  console.log(`✓ db:migrate page store done (${describeStore(config)})`);
}
