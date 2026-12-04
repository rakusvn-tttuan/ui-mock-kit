// Postgres over WebSocket on port 443 (@neondatabase/serverless), for networks that block 5432: same Sql
// contract as db/postgres.ts. Chosen with PG_TRANSPORT=websocket (Neon only: it needs Neon's WebSocket proxy).
import { neonConfig, Pool, type PoolClient } from '@neondatabase/serverless';
import type { Sql } from './sql.ts';

/** Asset bytes: the pg protocol encodes a Buffer as bytea. */
const params = (values: unknown[]) =>
  values.map((v) => (v instanceof Uint8Array && !Buffer.isBuffer(v) ? Buffer.from(v.buffer, v.byteOffset, v.byteLength) : v));

export function openNeon(url: string): Sql {
  neonConfig.webSocketConstructor ??= WebSocket; // Node ≥ 22 has a global WebSocket
  const pool = new Pool({ connectionString: url, max: 5 });

  const conn = (c: Pool | PoolClient, inTx: boolean): Sql => ({
    dialect: 'postgres',
    query: async <T>(text: string, values: unknown[] = []) => (await c.query(text, params(values))).rows as T[],
    exec: async (text) => { await c.query(text); }, // no parameters → simple protocol, several statements allowed
    async tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
      if (inTx) return fn(conn(c, true));
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(conn(client, true));
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  });
  return conn(pool, false);
}
