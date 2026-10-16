// Creates/updates the persistence schema. Idempotent; runs on every Vercel build (see vercel.json).
// No DATABASE_URL → skips, so builds without a database still work (pages fall back to in-memory state).
import postgres from 'postgres';
import { SCHEMA } from '../api/rows.js';

const url = process.env.DATABASE_URL;
if (!url) {
  console.log('• db:migrate skipped (DATABASE_URL not set)');
} else {
  const sql = postgres(url, { max: 1, prepare: false, onnotice: () => {} });
  await sql.unsafe(SCHEMA);
  await sql.end();
  console.log('✓ db:migrate done');
}
