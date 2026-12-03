// SQLite connection on the built-in node:sqlite (no npm dependency). One file, WAL mode.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Sql } from './sql.ts';

/** node:sqlite skips named parameters when binding positionally, so "?3" → "?" with params reordered. */
export function positional(text: string, params: unknown[]): [string, unknown[]] {
  const out: unknown[] = [];
  const sql = text.replace(/\?(\d+)/g, (_, n: string) => { out.push(params[Number(n) - 1]); return '?'; });
  return [sql, out];
}

export function openSqlite(file: string): Sql {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');

  // One connection: transactions must not interleave across awaits of concurrent requests.
  let queue: Promise<unknown> = Promise.resolve();

  const conn = (inTx: boolean): Sql => ({
    dialect: 'sqlite',
    async query<T>(text: string, params: unknown[] = []) {
      const [q, args] = positional(text, params);
      return db.prepare(q).all(...(args as (string | number | null)[])) as T[];
    },
    async exec(text) { db.exec(text); },
    tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
      if (inTx) return fn(conn(true));
      const run = queue.then(async () => {
        db.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(conn(true));
          db.exec('COMMIT');
          return result;
        } catch (e) {
          db.exec('ROLLBACK');
          throw e;
        }
      });
      queue = run.catch(() => {});
      return run;
    },
    async close() { db.close(); },
  });
  return conn(false);
}
