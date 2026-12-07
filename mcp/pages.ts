// Page service shared by the MCP server, the HTTP API (mcp/http.ts) and the CLI (scripts/page.ts):
// validate → save to the page store → build. Every entry point gets the same path-style errors.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { issues, layoutSchema, resolveLayout, type Layout, type LayoutInput } from '../src/catalog/index.ts';
import { ASSET, ConflictError, type BuildMeta, type PageDoc, type PageMeta, type PageStore, type PutOptions } from '../db/index.ts';
import { applyPatch, type PatchOp } from './patch.ts';
import { ROOT, TASKS, checkTask } from './repo.ts';

export const ASSETS_DIR = join(ROOT, 'public', 'tasks');

export type SaveResult = { ok: true; page: PageMeta } | { ok: false; errors: string[]; conflict?: number };

/**
 * Validate and store a full spec. On the SQL drivers "file.json" data refs are inlined from tasks/mock/,
 * so the database holds the page's data and needs no repo files to build.
 */
export async function savePage(store: PageStore, id: string, spec: unknown, opts: PutOptions = {}): Promise<SaveResult> {
  const result = checkTask(spec, id);
  if (!result.ok) return { ok: false, errors: result.errors };
  // Keep what the author wrote (no zod defaults such as an empty `data`), minus mock refs on SQL drivers.
  const doc = structuredClone(spec) as PageDoc;
  if (store.driver !== 'file' && doc.data && typeof doc.data === 'object') {
    const data = doc.data as Record<string, unknown>;
    for (const [name, ref] of Object.entries(data)) {
      if (typeof ref === 'string') data[name] = JSON.parse(await readFile(join(TASKS, 'mock', ref), 'utf8'));
    }
  }
  try {
    return { ok: true, page: await store.put(id, doc, opts) };
  } catch (e) {
    if (e instanceof ConflictError) return { ok: false, errors: [e.message], conflict: e.current };
    throw e;
  }
}

export async function patchPage(store: PageStore, id: string, ops: PatchOp[], opts: PutOptions = {}): Promise<SaveResult> {
  const current = await store.get(id);
  if (!current) return { ok: false, errors: [`page "${id}" not found`] };
  let next: unknown;
  try {
    next = applyPatch(current.spec, ops);
  } catch (e) {
    return { ok: false, errors: [(e as Error).message] };
  }
  // Without an explicit lock, patch against the version just read (no lost update between read and write).
  return savePage(store, id, next, { expectVersion: current.version, ...opts });
}

/** Restore an older version as a new version (SQL drivers keep the last versions). */
export async function revertPage(store: PageStore, id: string, version: number): Promise<SaveResult> {
  const old = await store.getVersion(id, version);
  if (!old) return { ok: false, errors: [`page "${id}" has no version ${version}${store.driver === 'file' ? ' (the file driver keeps no history: use git)' : ''}`] };
  return savePage(store, id, old, { note: `revert to v${version}` });
}

/** Default layout for every artifact page (stored setting "layout"); page.layout still wins. */
export async function setDefaultLayout(store: PageStore, layout: unknown): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  if (layout === null || layout === undefined) {
    await store.setSetting('layout', undefined);
    return { ok: true };
  }
  const parsed = layoutSchema.safeParse(layout);
  if (!parsed.success) return { ok: false, errors: issues(parsed.error, 'layout') };
  await store.setSetting('layout', parsed.data);
  return { ok: true };
}

/** Stored default layout and what it resolves to. */
export async function layoutSettings(store: PageStore): Promise<{ stored: LayoutInput; resolved: Layout }> {
  const stored = ((await store.settings()).layout ?? {}) as LayoutInput;
  return { stored, resolved: resolveLayout(stored) };
}

export type BuildResult = { ok: true; files: string[]; standalone?: boolean } | { ok: false; error: string };

const astroBin = join(ROOT, 'node_modules', 'astro', 'bin', 'astro.mjs');
let running: Promise<unknown> = Promise.resolve();

/**
 * No id: the whole site → dist/. With an id: only that task page → out/<id>/tasks/<id>/index.html
 * (dist/ untouched). A static page's folder there is self-contained (CSS inlined, images beside it),
 * ready to publish as one artifact; a hydrated page also needs out/<id>/_astro/.
 * Builds run one at a time.
 */
export function buildPages(id?: string): Promise<BuildResult> {
  const run = running.then(async (): Promise<BuildResult> => {
    const args = [astroBin, 'build', '--silent', ...(id ? ['--outDir', join('out', id)] : [])];
    const env = { ...process.env, ...(id ? { MOCKKIT_ONLY: id } : {}) };
    try {
      await promisify(execFile)(process.execPath, args, { cwd: ROOT, env, maxBuffer: 1 << 24 });
    } catch (e) {
      const err = e as { stderr?: string; stdout?: string; message: string };
      return { ok: false, error: (err.stderr || err.stdout || err.message).split('\n').slice(-15).join('\n') };
    }
    if (!id) return { ok: true, files: ['dist/'] };
    const file = join(ROOT, 'out', id, 'tasks', id, 'index.html');
    if (!existsSync(file)) return { ok: false, error: `page "${id}" was not built (not in the page store?)` };
    const html = await readFile(file, 'utf8');
    return { ok: true, files: [relative(ROOT, file).replaceAll('\\', '/')], standalone: !html.includes('/_astro/') };
  });
  running = run.catch(() => {});
  return run;
}

export type RecordedBuild = BuildResult & { build?: BuildMeta };

/**
 * Build one page and keep the result in the store (mk_page_builds / data/builds): the HTML and the spec it
 * came from, numbered per page. Rebuilding unchanged HTML reuses the latest build number.
 * `build` is injectable (tests); defaults to the Astro build.
 */
export async function buildAndRecord(store: PageStore, id: string, opts: { note?: string; build?: (id?: string) => Promise<BuildResult>; html?: (id: string) => Promise<string> } = {}): Promise<RecordedBuild> {
  const page = await store.get(id);
  if (!page) return { ok: false, error: `page "${id}" not found` };
  const r = await (opts.build ?? buildPages)(id);
  if (!r.ok) return r;
  const html = await (opts.html ?? ((i: string) => readFile(join(ROOT, 'out', i, 'tasks', i, 'index.html'), 'utf8')))(id);
  const build = await store.putBuild(id, { html, spec: page.spec, specVersion: store.driver === 'file' ? undefined : page.version, note: opts.note });
  return { ...r, build };
}

/** Save the spec of an old build as the page's next version. */
export async function restoreBuild(store: PageStore, id: string, build: number): Promise<SaveResult> {
  const b = await store.getBuild(id, build);
  if (!b) return { ok: false, errors: [`page "${id}" has no build ${build}`] };
  return savePage(store, id, b.spec, { note: `restore build #${build}` });
}

/**
 * First run against an empty SQL store (Docker, Vercel + Neon): import tasks/*.json, validated, and the
 * images beside them in public/tasks/<id>/. Returns how many pages were imported.
 */
export async function seedStore(store: PageStore, log: (line: string) => void = console.log): Promise<number> {
  if (store.driver === 'file' || (await store.list()).length > 0) return 0;
  let count = 0;
  for (const id of (await readdir(TASKS)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort()) {
    const r = await savePage(store, id, JSON.parse(await readFile(join(TASKS, `${id}.json`), 'utf8')), { note: 'seed from repo' });
    if (!r.ok) { log(`✗ ${id}: ${r.errors.join('; ')}`); continue; }
    count++;
    const dir = join(ASSETS_DIR, id);
    for (const file of (await readdir(dir).catch(() => [] as string[])).filter((f) => ASSET.test(f))) {
      await store.putAsset(id, file, new Uint8Array(await readFile(join(dir, file))));
    }
    log(`✓ seeded ${id}`);
  }
  return count;
}

/**
 * SQL store → public/tasks/<id>/<file>, before a build on a machine that only has the database (Vercel):
 * images uploaded through the API then ship with the site. Returns how many files were written.
 */
export async function exportAssets(store: PageStore, dir = ASSETS_DIR): Promise<number> {
  if (store.driver === 'file') return 0;
  let count = 0;
  for (const asset of await store.assets()) {
    const bytes = await store.getAsset(asset.id, asset.file);
    if (!bytes) continue;
    await mkdir(join(dir, asset.id), { recursive: true });
    await writeFile(join(dir, asset.id, asset.file), bytes);
    count++;
  }
  return count;
}
