// Page store entry: picks the driver from the environment (.env at the repo root is loaded if present).
//   PAGE_STORE   file (default) | sqlite | postgres
//   SQLITE_FILE  SQLite database file (default data/mock-kit.db, relative to the repo root)
//   DATABASE_URL Postgres connection string (also used by /api/rows)
import { existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { createFileStore } from './file.ts';
import { createSqlStore } from './sql.ts';
import type { Driver, PageStore } from './types.ts';

export * from './types.ts';
export { createSqlStore, schema, type Sql } from './sql.ts';

// When Astro bundles this module for the build, import.meta.dirname is the bundle's folder: fall back to cwd.
const here = join(import.meta.dirname, '..');
export const ROOT = existsSync(join(here, 'db', 'index.ts')) ? here : process.cwd();

export type StoreConfig = { driver: Driver; sqliteFile: string; databaseUrl?: string };

let envLoaded = false;
/** Loads <root>/.env once; variables already set in the environment win. */
export function loadEnv(): void {
  if (envLoaded) return;
  envLoaded = true;
  try { process.loadEnvFile(join(ROOT, '.env')); } catch { /* no .env: environment only */ }
}

export function storeConfig(env: Record<string, string | undefined> = (loadEnv(), process.env)): StoreConfig {
  const driver = (env.PAGE_STORE || 'file').toLowerCase();
  if (driver !== 'file' && driver !== 'sqlite' && driver !== 'postgres') {
    throw new Error(`PAGE_STORE="${env.PAGE_STORE}": use file, sqlite or postgres`);
  }
  const file = env.SQLITE_FILE || 'data/mock-kit.db';
  const config: StoreConfig = { driver, sqliteFile: file === ':memory:' || isAbsolute(file) ? file : join(ROOT, file), databaseUrl: env.DATABASE_URL };
  if (driver === 'postgres' && !config.databaseUrl) throw new Error('PAGE_STORE=postgres needs DATABASE_URL');
  return config;
}

/** Opens the configured store and creates its tables. Callers close() it when done. */
export async function openStore(config: StoreConfig = storeConfig()): Promise<PageStore> {
  let store: PageStore;
  if (config.driver === 'sqlite') {
    const { openSqlite } = await import('./sqlite.ts');
    store = createSqlStore(openSqlite(config.sqliteFile));
  } else if (config.driver === 'postgres') {
    const { openPostgres } = await import('./postgres.ts');
    store = createSqlStore(openPostgres(config.databaseUrl!));
  } else {
    store = createFileStore(ROOT);
  }
  await store.migrate();
  return store;
}

/** Human-readable target, for logs ("sqlite data/mock-kit.db"). Never prints credentials. */
export function describeStore(config: StoreConfig = storeConfig()): string {
  if (config.driver === 'sqlite') return `sqlite ${config.sqliteFile}`;
  if (config.driver === 'postgres') {
    try { const u = new URL(config.databaseUrl!); return `postgres ${u.hostname}${u.pathname}`; } catch { return 'postgres'; }
  }
  return 'file tasks/*.json';
}
