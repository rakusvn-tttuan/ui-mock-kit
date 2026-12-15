// Page service shared by the MCP server, the HTTP API (mcp/http.ts) and the CLI (scripts/page.ts):
// validate → save to the page store → build. Every entry point gets the same path-style errors.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { hiddenCount, issues, layoutSchema, resolveLayout, unhiddenBlocks, type Layout, type LayoutInput, type Node } from '../src/catalog/index.ts';
import { ASSET, ConflictError, type BuildMeta, type PageDoc, type PageMeta, type PageStore, type PutOptions } from '../db/index.ts';
import { applyPatch, type PatchOp } from './patch.ts';
import { ROOT, TASKS, checkTask } from './repo.ts';
import { contextOf } from './projects.ts';

export const ASSETS_DIR = join(ROOT, 'public', 'tasks');

export type SaveResult =
  | { ok: true; page: PageMeta }
  | { ok: false; errors: string[]; conflict?: number; precondition?: boolean; unhidden?: string[] };

/**
 * Writes from agents and the builder (API, MCP) are checked both ways, so a human edit in the builder and an
 * agent edit never overwrite each other unseen:
 * - requireVersion: an existing page is only replaced / patched against the version the writer read
 *   (missing → refused with the current version; stale → conflict).
 * - unhide: a write that would publish blocks marked hidden (dropping "hidden": true, e.g. a spec regenerated
 *   from an old copy) is refused unless the writer says so (unhide: true, or a patch op on a …/hidden path).
 */
export type WriteOptions = PutOptions & { requireVersion?: boolean; unhide?: boolean };

const nodesOf = (spec: unknown): Node[] => (spec && typeof spec === 'object' && Array.isArray((spec as { body?: unknown }).body) ? (spec as { body: Node[] }).body : []);

async function guardWrite(store: PageStore, id: string, next: unknown, opts: WriteOptions): Promise<SaveResult | null> {
  if (!opts.requireVersion && opts.unhide !== false) return null;
  const current = await store.get(id);
  if (!current) return null;
  if (opts.requireVersion && opts.expectVersion === undefined) {
    return { ok: false, precondition: true, conflict: current.version, errors: [`page "${id}" exists (v${current.version}): read it first and send that version — someone (the page builder, another agent) may have changed it since your copy`] };
  }
  // A stale copy is the first thing to fix (re-read), before what it would change.
  if (opts.expectVersion !== undefined && opts.expectVersion !== current.version) {
    return { ok: false, conflict: current.version, errors: [`conflict: page "${id}" is at v${current.version}, you sent v${opts.expectVersion} — read it again (someone, e.g. the page builder, changed it)`] };
  }
  if (opts.unhide) return null;
  const unhidden = unhiddenBlocks(nodesOf(current.spec), nodesOf(next));
  if (!unhidden.length) return null;
  return { ok: false, unhidden, errors: [`this write would publish ${unhidden.length} block(s) marked hidden (someone hid them, e.g. in the page builder): ${unhidden.join('; ')}. Keep "hidden": true on them, or pass unhide: true if showing them is intended`] };
}

/**
 * Validate and store a full spec. On the SQL drivers "file.json" data refs are inlined from tasks/mock/,
 * so the database holds the page's data and needs no repo files to build.
 */
export async function savePage(store: PageStore, id: string, spec: unknown, opts: WriteOptions = {}): Promise<SaveResult> {
  const result = checkTask(spec, id, await contextOf(store, spec));
  if (!result.ok) return { ok: false, errors: result.errors };
  const refused = await guardWrite(store, id, spec, opts);
  if (refused) return refused;
  // Keep what the author wrote (no zod defaults such as an empty `data`), minus mock refs on SQL drivers.
  const doc = structuredClone(spec) as PageDoc;
  if (store.driver !== 'file' && doc.data && typeof doc.data === 'object') {
    const data = doc.data as Record<string, unknown>;
    for (const [name, ref] of Object.entries(data)) {
      if (typeof ref === 'string') data[name] = JSON.parse(await readFile(join(TASKS, 'mock', ref), 'utf8'));
    }
  }
  try {
    return { ok: true, page: await store.put(id, doc, { expectVersion: opts.expectVersion, note: opts.note }) };
  } catch (e) {
    if (e instanceof ConflictError) return { ok: false, errors: [e.message], conflict: e.current };
    throw e;
  }
}

export async function patchPage(store: PageStore, id: string, ops: PatchOp[], opts: WriteOptions = {}): Promise<SaveResult> {
  const current = await store.get(id);
  if (!current) return { ok: false, errors: [`page "${id}" not found`] };
  // Paths such as /body/2/children/1 point at whatever is there now: patch only the version they were read from.
  if (opts.requireVersion && opts.expectVersion === undefined) {
    return { ok: false, precondition: true, conflict: current.version, errors: [`patch "${id}" against the version you read (now v${current.version}): JSON Patch paths are positions, and the page builder may have moved blocks since`] };
  }
  // Touching …/hidden on purpose is an explicit show / hide.
  const explicit = ops.some((o) => /\/hidden$/.test(o.path));
  let next: unknown;
  try {
    next = applyPatch(current.spec, ops);
  } catch (e) {
    return { ok: false, errors: [(e as Error).message] };
  }
  // Without an explicit lock, patch against the version just read (no lost update between read and write).
  return savePage(store, id, next, { expectVersion: current.version, ...opts, requireVersion: false, unhide: opts.unhide || explicit });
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

const DIST = join(ROOT, 'dist');
const NEXT = join(ROOT, '.dist-next');
const OLD = join(ROOT, '.dist-old');

/** Builds run one at a time (one queue for site, page and home builds). */
function queue(job: () => Promise<BuildResult>): Promise<BuildResult> {
  const run = running.then(job);
  running = run.catch(() => {});
  return run;
}

/** `astro build` into outDir with extra env; undefined = ok, else the tail of its output. */
async function astroBuild(outDir: string, env: Record<string, string>): Promise<string | undefined> {
  try {
    await promisify(execFile)(process.execPath, [astroBin, 'build', '--silent', '--outDir', outDir], { cwd: ROOT, env: { ...process.env, ...env }, maxBuffer: 1 << 24 });
    return undefined;
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message: string };
    return (err.stderr || err.stdout || err.message).split('\n').slice(-15).join('\n');
  }
}

/**
 * No id: the whole site → dist/, built beside it (.dist-next) and swapped in when done, so a site served from
 * dist/ (container) never answers 404 while it rebuilds. With an id: only that task page → out/<id>/tasks/<id>/index.html
 * (dist/ untouched). A static page's folder there is self-contained (CSS inlined, images beside it),
 * ready to publish as one artifact; a hydrated page also needs out/<id>/_astro/.
 * Builds run one at a time.
 */
export function buildPages(id?: string): Promise<BuildResult> {
  return queue(async (): Promise<BuildResult> => {
    if (!id) await rm(NEXT, { recursive: true, force: true });
    const error = await astroBuild(id ? join('out', id) : NEXT, id ? { MOCKKIT_ONLY: id } : {});
    if (error) return { ok: false, error };
    if (!id) {
      await rm(OLD, { recursive: true, force: true });
      // overlayfs (container image layer) cannot rename a directory of the image: EXDEV. Then delete it instead;
      // the dist/ renamed in below lives in the writable layer, so later swaps rename.
      if (existsSync(DIST)) await rename(DIST, OLD).catch(async (e: NodeJS.ErrnoException) => {
        if (e.code !== 'EXDEV') throw e;
        await rm(DIST, { recursive: true, force: true });
      });
      await rename(NEXT, DIST);
      await rm(OLD, { recursive: true, force: true });
      return { ok: true, files: ['dist/'] };
    }
    const file = join(ROOT, 'out', id, 'tasks', id, 'index.html');
    if (!existsSync(file)) return { ok: false, error: `page "${id}" was not built (not in the page store?)` };
    const html = await readFile(file, 'utf8');
    return { ok: true, files: [relative(ROOT, file).replaceAll('\\', '/')], standalone: !html.includes('/_astro/') };
  });
}

const HOME = join(ROOT, 'out', '_home');

/**
 * Only the home page (the gallery of tasks / templates / skills): rendered from the current store into
 * out/_home/index.html (MOCKKIT_HOME, no task / lesson page is rendered), then swapped into dist/index.html when a
 * site was built there, so the served home page shows new / renamed pages and project changes without a full build.
 */
export function buildHome(): Promise<BuildResult> {
  return queue(async (): Promise<BuildResult> => {
    await rm(HOME, { recursive: true, force: true });
    const error = await astroBuild(HOME, { MOCKKIT_HOME: '1' });
    if (error) return { ok: false, error };
    const file = join(HOME, 'index.html');
    if (!existsSync(file)) return { ok: false, error: 'the home page was not built' };
    const html = await readFile(file, 'utf8');
    const files = [relative(ROOT, file).replaceAll('\\', '/')];
    if (existsSync(join(DIST, 'index.html'))) {
      const tmp = join(DIST, '.index.html.next');
      await writeFile(tmp, html);
      await rename(tmp, join(DIST, 'index.html'));
      files.push('dist/index.html');
    }
    // Keep only the page: the build also copied public/ (every task image) beside it.
    await rm(HOME, { recursive: true, force: true });
    await mkdir(HOME, { recursive: true });
    await writeFile(file, html);
    return { ok: true, files, standalone: !html.includes('/_astro/') };
  });
}

export type RecordedBuild = BuildResult & { build?: BuildMeta; hidden?: number };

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
  return { ...r, build, hidden: hiddenCount(nodesOf(page.spec)) };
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
