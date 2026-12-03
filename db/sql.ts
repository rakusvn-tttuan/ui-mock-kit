// PageStore over SQL, shared by SQLite (node:sqlite) and Postgres (postgres / PGlite).
// Queries are written with $1 placeholders; `p(n, json)` adapts them per dialect.
import { ConflictError, checkAsset, checkId, join, split, type PageDoc, type PageMeta, type PageStore, type PutOptions, type VersionMeta } from './types.ts';

export type Dialect = 'sqlite' | 'postgres';

/** Minimal connection the store needs. `tx` runs fn inside one transaction. */
export type Sql = {
  dialect: Dialect;
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  exec(text: string): Promise<void>;
  tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
};

/** Versions kept per page; older ones are pruned on write. */
export const KEEP_VERSIONS = 50;

export function schema(dialect: Dialect): string {
  const json = dialect === 'postgres' ? 'jsonb' : 'TEXT';
  const time = dialect === 'postgres' ? 'timestamptz' : 'TEXT';
  return `
CREATE TABLE IF NOT EXISTS mk_pages (
  id         text    PRIMARY KEY,
  title      text    NOT NULL,
  settings   ${json} NOT NULL,
  spec       ${json} NOT NULL,
  version    integer NOT NULL,
  updated_at ${time} NOT NULL
);
CREATE TABLE IF NOT EXISTS mk_page_data (
  page_id  text    NOT NULL,
  source   text    NOT NULL,
  position integer NOT NULL,
  rows     ${json} NOT NULL,
  PRIMARY KEY (page_id, source)
);
CREATE TABLE IF NOT EXISTS mk_page_versions (
  page_id    text    NOT NULL,
  version    integer NOT NULL,
  spec       ${json} NOT NULL,
  note       text,
  created_at ${time} NOT NULL,
  PRIMARY KEY (page_id, version)
);
CREATE TABLE IF NOT EXISTS mk_page_assets (
  page_id    text    NOT NULL,
  file       text    NOT NULL,
  bytes      ${dialect === 'postgres' ? 'bytea' : 'BLOB'} NOT NULL,
  size       integer NOT NULL,
  updated_at ${time} NOT NULL,
  PRIMARY KEY (page_id, file)
);
CREATE TABLE IF NOT EXISTS mk_settings (
  key        text    PRIMARY KEY,
  value      ${json} NOT NULL,
  updated_at ${time} NOT NULL
);`;
}

type PageRow = { id: string; title: string; settings: unknown; spec: unknown; version: number; updated_at: unknown };

export function createSqlStore(sql: Sql): PageStore {
  const pg = sql.dialect === 'postgres';
  /** Placeholder n; json → stored as jsonb on Postgres (sent as text so no driver encodes it twice). */
  const p = (n: number, json = false) => (pg ? (json ? `$${n}::text::jsonb` : `$${n}`) : `?${n}`);
  /** Postgres returns jsonb parsed; SQLite returns the TEXT. */
  const dec = (v: unknown) => (pg ? v : JSON.parse(String(v)));
  const time = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));
  const meta = (r: PageRow): PageMeta => ({ id: r.id, title: r.title, version: Number(r.version), updatedAt: time(r.updated_at) });

  async function load(q: Sql, id: string) {
    const [page] = await q.query<PageRow>(`SELECT * FROM mk_pages WHERE id = ${p(1)}`, [id]);
    if (!page) return null;
    const data = await q.query<{ source: string; rows: unknown }>(
      `SELECT source, rows FROM mk_page_data WHERE page_id = ${p(1)} ORDER BY position`, [id]);
    const spec = join(dec(page.spec) as PageDoc, dec(page.settings) as PageDoc, data.map((d) => [d.source, dec(d.rows)]));
    return { ...meta(page), spec };
  }

  return {
    driver: sql.dialect,

    migrate: () => sql.exec(schema(sql.dialect)),

    async list() {
      const rows = await sql.query<PageRow>('SELECT id, title, version, updated_at FROM mk_pages ORDER BY id');
      return rows.map(meta);
    },

    get: (id) => load(sql, checkId(id)),

    put: (id, spec, opts: PutOptions = {}) => sql.tx(async (q) => {
      checkId(id);
      const [cur] = await q.query<{ version: number }>(`SELECT version FROM mk_pages WHERE id = ${p(1)}`, [id]);
      const current = cur ? Number(cur.version) : 0;
      if (opts.expectVersion !== undefined && opts.expectVersion !== current) throw new ConflictError(id, current);

      const version = current + 1;
      const now = new Date().toISOString();
      const parts = split(spec);
      const args = [id, parts.title, JSON.stringify(parts.settings), JSON.stringify(parts.rest), version, now];
      if (cur) {
        await q.query(`UPDATE mk_pages SET title = ${p(2)}, settings = ${p(3, true)}, spec = ${p(4, true)}, version = ${p(5)}, updated_at = ${p(6)} WHERE id = ${p(1)}`, args);
      } else {
        await q.query(`INSERT INTO mk_pages (id, title, settings, spec, version, updated_at) VALUES (${p(1)}, ${p(2)}, ${p(3, true)}, ${p(4, true)}, ${p(5)}, ${p(6)})`, args);
      }
      await q.query(`DELETE FROM mk_page_data WHERE page_id = ${p(1)}`, [id]);
      for (const [i, [source, rows]] of parts.data.entries()) {
        await q.query(`INSERT INTO mk_page_data (page_id, source, position, rows) VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4, true)})`,
          [id, source, i, JSON.stringify(rows)]);
      }
      await q.query(`INSERT INTO mk_page_versions (page_id, version, spec, note, created_at) VALUES (${p(1)}, ${p(2)}, ${p(3, true)}, ${p(4)}, ${p(5)})`,
        [id, version, JSON.stringify(join(parts.rest, parts.settings, parts.data)), opts.note ?? null, now]);
      await q.query(`DELETE FROM mk_page_versions WHERE page_id = ${p(1)} AND version <= ${p(2)}`, [id, version - KEEP_VERSIONS]);
      return { id, title: parts.title, version, updatedAt: now };
    }),

    remove: (id) => sql.tx(async (q) => {
      checkId(id);
      await q.query(`DELETE FROM mk_page_data WHERE page_id = ${p(1)}`, [id]);
      await q.query(`DELETE FROM mk_page_versions WHERE page_id = ${p(1)}`, [id]);
      await q.query(`DELETE FROM mk_page_assets WHERE page_id = ${p(1)}`, [id]);
      return (await q.query(`DELETE FROM mk_pages WHERE id = ${p(1)} RETURNING id`, [id])).length > 0;
    }),

    async history(id) {
      const rows = await sql.query<{ version: number; created_at: unknown; note: string | null }>(
        `SELECT version, created_at, note FROM mk_page_versions WHERE page_id = ${p(1)} ORDER BY version DESC`, [checkId(id)]);
      return rows.map((r): VersionMeta => ({ version: Number(r.version), createdAt: time(r.created_at), ...(r.note ? { note: r.note } : {}) }));
    },

    async getVersion(id, version) {
      const [row] = await sql.query<{ spec: unknown }>(
        `SELECT spec FROM mk_page_versions WHERE page_id = ${p(1)} AND version = ${p(2)}`, [checkId(id), version]);
      return row ? (dec(row.spec) as PageDoc) : null;
    },

    async settings() {
      const rows = await sql.query<{ key: string; value: unknown }>('SELECT key, value FROM mk_settings ORDER BY key');
      return Object.fromEntries(rows.map((r) => [r.key, dec(r.value)]));
    },

    async setSetting(key, value) {
      if (value === undefined) {
        await sql.query(`DELETE FROM mk_settings WHERE key = ${p(1)}`, [key]);
        return;
      }
      await sql.query(
        `INSERT INTO mk_settings (key, value, updated_at) VALUES (${p(1)}, ${p(2, true)}, ${p(3)})
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [key, JSON.stringify(value), new Date().toISOString()]);
    },

    async putAsset(id, file, bytes) {
      await sql.query(
        `INSERT INTO mk_page_assets (page_id, file, bytes, size, updated_at) VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4)}, ${p(5)})
         ON CONFLICT (page_id, file) DO UPDATE SET bytes = excluded.bytes, size = excluded.size, updated_at = excluded.updated_at`,
        [checkId(id), checkAsset(file), bytes, bytes.length, new Date().toISOString()]);
    },

    async getAsset(id, file) {
      const [row] = await sql.query<{ bytes: Uint8Array }>(
        `SELECT bytes FROM mk_page_assets WHERE page_id = ${p(1)} AND file = ${p(2)}`, [checkId(id), checkAsset(file)]);
      return row ? new Uint8Array(row.bytes) : null;
    },

    async assets(id) {
      const rows = id === undefined
        ? await sql.query<{ page_id: string; file: string; size: number }>('SELECT page_id, file, size FROM mk_page_assets ORDER BY page_id, file')
        : await sql.query<{ page_id: string; file: string; size: number }>(
          `SELECT page_id, file, size FROM mk_page_assets WHERE page_id = ${p(1)} ORDER BY file`, [checkId(id)]);
      return rows.map((r) => ({ id: r.page_id, file: r.file, size: Number(r.size) }));
    },

    close: () => sql.close(),
  };
}
