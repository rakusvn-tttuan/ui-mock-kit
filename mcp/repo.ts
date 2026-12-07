// Repo files around task pages: validation against mock files (tasks/mock/*.json) and page assets
// (public/tasks/<id>/*), HTML import helpers. The specs themselves live in the page store (db/).
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { validatePage, type ProjectContext, type Validation } from '../src/catalog/index.ts';
import { extractAssets, outline } from './html.ts';

export const ROOT = join(import.meta.dirname, '..');
export const TASKS = join(ROOT, 'tasks');
const ASSETS = join(ROOT, 'public', 'tasks');

const ID = /^[A-Za-z0-9_-]+$/;

function checkId(id: string): string {
  if (!ID.test(id)) throw new Error(`invalid id "${id}" (use letters, digits, - or _)`);
  return id;
}

const assetDir = (id: string) => join(ASSETS, checkId(id));

/**
 * Catalog validation + referenced mock files and image assets must exist. A page of a project (`"project"`)
 * needs that project's context (components, theme: mcp/projects.ts projectContext) to validate.
 */
export function checkTask(spec: unknown, id?: string, context: ProjectContext = {}): Validation {
  const result = validatePage(spec, context);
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
