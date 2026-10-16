// @ts-check
// Vercel Function — rows added from app mocks, persisted in Postgres.
//   GET    /api/rows?task=<id>&source=<name>   → { rows }   (newest first)
//   POST   /api/rows?task=…&source=…  {row}    → { row }    (201)
//   DELETE /api/rows?task=…&source=…           → { deleted }
// 503 when DATABASE_URL is not set: the page then falls back to in-memory state.
//
// Deploy entrypoint: plain JS and no local imports on purpose — Vercel compiles /api files
// one by one and relative ".ts" imports break at runtime. Auth is done by middleware.js.
import postgres from 'postgres';

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS mock_rows (
  id         bigserial   PRIMARY KEY,
  task       text        NOT NULL,
  source     text        NOT NULL,
  data       jsonb       NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mock_rows_task_source_idx ON mock_rows (task, source, id DESC);
`;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_BODY = 4096; // bytes; a mock row is a handful of form fields
const MAX_ROWS = 500;

/** @typedef {Record<string, string | number | boolean | null>} Row */
/** @typedef {(text: string, params?: unknown[]) => Promise<any[]>} Query */
/** @typedef {{ list(t: string, s: string): Promise<Row[]>, add(t: string, s: string, r: Row): Promise<Row>, clear(t: string, s: string): Promise<number> }} Repo */

/** @param {Query} query @returns {Repo} */
export function createRepo(query) {
  return {
    list: async (task, source) =>
      (await query('SELECT data FROM mock_rows WHERE task = $1 AND source = $2 ORDER BY id DESC LIMIT $3', [task, source, MAX_ROWS]))
        .map((r) => r.data),
    add: async (task, source, row) => {
      // $3::text::jsonb — send JSON as text so no driver JSON-encodes it a second time.
      await query('INSERT INTO mock_rows (task, source, data) VALUES ($1, $2, $3::text::jsonb)', [task, source, JSON.stringify(row)]);
      return row;
    },
    clear: async (task, source) =>
      (await query('DELETE FROM mock_rows WHERE task = $1 AND source = $2 RETURNING id', [task, source])).length,
  };
}

/** @param {unknown} v @returns {v is Row} */
const isFlatRow = (v) =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length <= 50 &&
  Object.values(v).every((x) => x === null || ['string', 'number', 'boolean'].includes(typeof x));

/** @param {unknown} body @param {number} [status] */
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** @param {Repo | null} repo */
export function createHandler(repo) {
  /** @param {Request} request */
  return async (request) => {
    if (!repo) return json({ error: 'persistence disabled (DATABASE_URL not set)' }, 503);
    const params = new URL(request.url).searchParams;
    const task = params.get('task') ?? '';
    const source = params.get('source') ?? '';
    if (!ID.test(task) || !ID.test(source)) return json({ error: 'invalid task or source' }, 400);
    try {
      if (request.method === 'GET') return json({ rows: await repo.list(task, source) });
      if (request.method === 'DELETE') return json({ deleted: await repo.clear(task, source) });
      if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405);

      const text = await request.text();
      if (text.length > MAX_BODY) return json({ error: 'row too large' }, 413);
      let row;
      try { row = JSON.parse(text).row; } catch { return json({ error: 'invalid JSON' }, 400); }
      if (!isFlatRow(row)) return json({ error: 'row must be a flat object of strings/numbers/booleans' }, 400);
      return json({ row: await repo.add(task, source, row) }, 201);
    } catch (error) {
      console.error('[api/rows]', error);
      return json({ error: 'database error' }, 500);
    }
  };
}

// One pooled client per function instance. prepare:false works with transaction poolers (Neon "-pooler" URLs).
/** @type {ReturnType<typeof postgres> | undefined} */
let sql;
const url = process.env.DATABASE_URL;
const handle = createHandler(url ? createRepo((text, params) => (sql ??= postgres(url, { max: 5, prepare: false })).unsafe(text, /** @type {any} */ (params))) : null);

export { handle as GET, handle as POST, handle as DELETE };
