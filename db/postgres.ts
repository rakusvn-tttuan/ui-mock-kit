// Postgres connection on the `postgres` driver (same one api/rows.js uses).
// prepare:false works with transaction poolers (Neon "-pooler" URLs).
import postgres from 'postgres';
import type { Sql } from './sql.ts';

type Client = postgres.Sql | postgres.TransactionSql;

export function openPostgres(url: string): Sql {
  const root = postgres(url, { max: 5, prepare: false, onnotice: () => {} });
  const conn = (c: Client, inTx: boolean): Sql => ({
    dialect: 'postgres',
    // Asset bytes: postgres.js sends a Buffer as bytea (a plain Uint8Array is not recognised).
    query: async <T>(text: string, params: unknown[] = []) => (await c.unsafe(text,
      params.map((v) => (v instanceof Uint8Array && !Buffer.isBuffer(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength) : v)) as postgres.ParameterOrJSON<never>[])) as unknown as T[],
    exec: async (text) => { await c.unsafe(text); },
    tx: <T>(fn: (sql: Sql) => Promise<T>) =>
      (inTx ? fn(conn(c, true)) : (root.begin((t) => fn(conn(t, true))) as Promise<T>)),
    close: () => root.end(),
  });
  return conn(root, false);
}
