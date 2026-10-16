// File access for task specs (tasks/<id>.json, tasks/mock/*.json) and page assets (public/tasks/<id>/*).
// Shared by the MCP server and the scripts.
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { validatePage, type Validation } from '../src/catalog/index.ts';
import { extractAssets, outline } from './html.ts';

export const ROOT = join(import.meta.dirname, '..');
export const TASKS = join(ROOT, 'tasks');
const ASSETS = join(ROOT, 'public', 'tasks');

const ID = /^[A-Za-z0-9_-]+$/;

function checkId(id: string): string {
  if (!ID.test(id)) throw new Error(`invalid id "${id}" (use letters, digits, - or _)`);
  return id;
}

const fileOf = (id: string) => join(TASKS, `${checkId(id)}.json`);
const assetDir = (id: string) => join(ASSETS, checkId(id));

export async function listTasks(): Promise<string[]> {
  const files = await readdir(TASKS).catch(() => []);
  return files.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

export async function readTask(id: string): Promise<unknown> {
  return JSON.parse(await readFile(fileOf(id), 'utf8'));
}

/** Catalog validation + referenced mock files and image assets must exist. */
export function checkTask(spec: unknown, id?: string): Validation {
  const result = validatePage(spec);
  if (!result.ok) return result;
  const errors = Object.entries(result.page.data)
    .filter(([, ref]) => typeof ref === 'string' && !existsSync(join(TASKS, 'mock', ref)))
    .map(([name, ref]) => `data.${name}: mock file "tasks/mock/${ref}" not found`);
  if (id) {
    for (const src of assetRefs(result.page.body)) {
      if (/^https?:/.test(src)) continue;
      // "/x.svg" = shared file in public/; "img-01.png" = file of this task in public/tasks/<id>/
      const file = src.startsWith('/') ? join(ROOT, 'public', src) : join(assetDir(id), src);
      if (!existsSync(file)) errors.push(`asset "${src}" not found in ${src.startsWith('/') ? 'public/' : `public/tasks/${id}/`}`);
    }
  }
  return errors.length ? { ok: false, errors } : result;
}

export async function writeTask(id: string, spec: unknown): Promise<void> {
  await mkdir(TASKS, { recursive: true });
  await writeFile(fileOf(id), `${JSON.stringify(spec, null, 2)}\n`);
}

/** Extract data: URI images of an HTML page into public/tasks/<id>/. Returns file names. */
export async function importAssets(id: string, html: string): Promise<string[]> {
  const assets = extractAssets(html);
  await mkdir(assetDir(id), { recursive: true });
  await Promise.all(assets.map((a) => writeFile(join(assetDir(id), a.name), a.bytes)));
  return assets.map((a) => a.name);
}

/** Save the cheap outline of an HTML page to tasks/_import/<id>.outline.html (git-ignored). */
export async function writeOutline(id: string, html: string): Promise<string> {
  const dir = join(TASKS, '_import');
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${checkId(id)}.outline.html`);
  await writeFile(file, outline(html));
  return relative(ROOT, file);
}

/** Every `src` value in the block tree (Gallery items, …). */
function assetRefs(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(assetRefs);
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => (k === 'src' && typeof v === 'string' ? [v] : assetRefs(v)));
  }
  return [];
}
