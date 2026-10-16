// File access for task specs (tasks/<id>.json, tasks/mock/*.json).
// Shared by the MCP server and scripts/validate-tasks.ts.
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { validatePage, type Validation } from '../src/catalog/index.ts';

export const ROOT = join(import.meta.dirname, '..');
export const TASKS = join(ROOT, 'tasks');

const ID = /^[A-Za-z0-9_-]+$/;

function fileOf(id: string): string {
  if (!ID.test(id)) throw new Error(`invalid id "${id}" (use letters, digits, - or _)`);
  return join(TASKS, `${id}.json`);
}

export async function listTasks(): Promise<string[]> {
  const files = await readdir(TASKS).catch(() => []);
  return files.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

export async function readTask(id: string): Promise<unknown> {
  return JSON.parse(await readFile(fileOf(id), 'utf8'));
}

/** Catalog validation + check that referenced mock files exist. */
export function checkTask(spec: unknown): Validation {
  const result = validatePage(spec);
  if (!result.ok) return result;
  const missing = Object.entries(result.page.data)
    .filter(([, ref]) => typeof ref === 'string' && !existsSync(join(TASKS, 'mock', ref)))
    .map(([name, ref]) => `data.${name}: mock file "tasks/mock/${ref}" not found`);
  return missing.length ? { ok: false, errors: missing } : result;
}

export async function writeTask(id: string, spec: unknown): Promise<void> {
  await mkdir(TASKS, { recursive: true });
  await writeFile(fileOf(id), `${JSON.stringify(spec, null, 2)}\n`);
}
