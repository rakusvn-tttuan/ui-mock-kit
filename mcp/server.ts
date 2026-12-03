// MCP server: lets Claude create/edit task pages as small JSON specs instead of writing code.
// Pages live in the page store chosen by .env (PAGE_STORE=file|sqlite|postgres, see db/index.ts).
// Token strategy: compact catalog, path-based errors, JSON Patch edits, terse replies.
import { readFile, readdir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { blocks, blockNames, catalogText, LAYOUT_DEFAULTS, type BlockName } from '../src/catalog/index.ts';
import { describeStore, openStore } from '../db/index.ts';
import { outline } from './html.ts';
import { ASSETS_DIR, buildPages, layoutSettings, patchPage, revertPage, savePage, setDefaultLayout, type SaveResult } from './pages.ts';
import { ROOT, importAssets } from './repo.ts';

const TEMPLATES = join(ROOT, 'templates');
const readLocal = (path: string) => readFile(isAbsolute(path) ? path : join(ROOT, path), 'utf8');

const store = await openStore();
const server = new McpServer({ name: 'mock-kit', version: '0.2.0' }, {
  instructions: [
    'mock-kit builds one consistent static HTML page (report / artifact / app mock) from a small JSON spec; never hand-write HTML/CSS.',
    'Workflow: list_catalog once → get_template (artifact-report for tabbed reports) → create_page(id, spec) → fix the listed paths if invalid',
    '→ import_assets for images (referenced by file name) → build(id) → check the page → patch_page(id, ops, version) for edits; never resend the whole spec.',
    "Keep the source page's block kinds: tables → Table, step-by-step evidence with screenshots → Steps (items[].src), Mermaid → Mermaid,",
    'drafts to paste → Code {copy, wrap}. Tabs = top-level Sections with id plus "layout": {"main": "tabs"}. Link labels cannot contain backticks.',
  ].join(' '),
});

const ok = (text: string) => ({ content: [{ type: 'text' as const, text }] });
const fail = (text: string) => ({ ...ok(text), isError: true });

const id = z.string().describe('Task id, e.g. TASK-123');
const version = z.number().int().optional().describe('Optimistic lock: version from get_page; the write fails if the page changed since');
// Some clients send objects as JSON strings — accept both.
const json = z.union([z.record(z.string(), z.unknown()), z.string()]).transform((v) => (typeof v === 'string' ? JSON.parse(v) : v));

const reply = (r: SaveResult) => (r.ok
  ? ok(`Saved ${r.page.id} v${r.page.version} (${store.driver}). Run build to render it.`)
  : fail(`${r.conflict !== undefined ? 'Conflict' : 'Invalid spec'}, nothing saved:\n${r.errors.join('\n')}`));
type Reply = ReturnType<typeof ok> & { isError?: boolean };
const guard = async (fn: () => Promise<Reply>): Promise<Reply> => {
  try { return await fn(); } catch (e) { return fail((e as Error).message); }
};

server.registerTool('list_catalog', {
  description: 'Compact signatures of every block usable in a page spec. Call once, before writing a spec.',
}, async () => ok(`${catalogText()}\n\npage.layout (artifact frame, optional): ${JSON.stringify(LAYOUT_DEFAULTS)} — tabs = one top-level Section (with id) per tab`));

server.registerTool('get_component', {
  description: 'Full JSON schema of one block. Only needed if the compact signature is unclear.',
  inputSchema: { name: z.enum(blockNames as [BlockName, ...BlockName[]]) },
}, async ({ name }) => ok(JSON.stringify(z.toJSONSchema(blocks[name].props, { io: 'input' }))));

server.registerTool('list_pages', {
  description: 'Existing task pages: id, version, title.',
}, async () => {
  const rows = (await store.list()).map((p) => `${p.id}  v${p.version}  ${p.title}`);
  return ok(rows.join('\n') || `(no pages in ${describeStore()})`);
});

server.registerTool('get_page', {
  description: 'Current spec of a page (minified JSON) and its version. Use before patch_page.',
  inputSchema: { id },
}, async ({ id: taskId }) => guard(async () => {
  const page = await store.get(taskId);
  return page ? ok(`v${page.version} ${JSON.stringify(page.spec)}`) : fail(`page "${taskId}" not found`);
}));

server.registerTool('create_page', {
  description: 'Validate and save a full page spec (replaces an existing one). Add "layout": {} for the artifact frame (tabs / grid / single).',
  inputSchema: { id, spec: json, version },
}, async ({ id: taskId, spec, version: v }) => guard(async () => reply(await savePage(store, taskId, spec, { expectVersion: v }))));

server.registerTool('patch_page', {
  description: 'Edit a page with JSON Patch ops (add|replace|remove), e.g. {"op":"replace","path":"/body/1/cols/0/label","value":"Mã"} or {"op":"replace","path":"/layout/main","value":"grid"}. Validated before saving.',
  inputSchema: {
    id,
    ops: z.array(z.object({ op: z.enum(['add', 'replace', 'remove']), path: z.string(), value: z.unknown().optional() })).min(1),
    version,
  },
}, async ({ id: taskId, ops, version: v }) => guard(async () => reply(await patchPage(store, taskId, ops, v === undefined ? {} : { expectVersion: v }))));

server.registerTool('delete_page', {
  description: 'Delete a task page from the page store.',
  inputSchema: { id },
}, async ({ id: taskId }) => guard(async () => ((await store.remove(taskId)) ? ok(`Deleted ${taskId}.`) : fail(`page "${taskId}" not found`))));

server.registerTool('page_history', {
  description: 'Saved versions of a page (SQLite/Postgres stores). Pass version to revert: it is saved again as a new version.',
  inputSchema: { id, revert: z.number().int().optional().describe('version to restore') },
}, async ({ id: taskId, revert }) => guard(async () => {
  if (revert !== undefined) return reply(await revertPage(store, taskId, revert));
  const rows = (await store.history(taskId)).map((h) => `v${h.version}  ${h.createdAt}${h.note ? `  ${h.note}` : ''}`);
  return ok(rows.join('\n') || (store.driver === 'file' ? '(file store keeps no history: use git)' : '(no versions)'));
}));

server.registerTool('layout_settings', {
  description: 'Default artifact layout for every page with a `layout` key (page.layout still wins). No layout → show the resolved defaults; layout null → reset.',
  inputSchema: { layout: z.union([z.record(z.string(), z.unknown()), z.null()]).optional() },
}, async ({ layout }) => guard(async () => {
  if (layout !== undefined) {
    const r = await setDefaultLayout(store, layout);
    if (!r.ok) return fail(r.errors.join('\n'));
  }
  const { stored, resolved } = await layoutSettings(store);
  return ok(`stored: ${JSON.stringify(stored)}\nresolved: ${JSON.stringify(resolved)}`);
}));

server.registerTool('get_template', {
  description: 'Starter spec for a known page kind (e.g. bug-report, artifact-report). No name → list available templates.',
  inputSchema: { name: z.string().optional() },
}, async ({ name }) => {
  if (!name) return ok((await readdir(TEMPLATES)).map((f) => f.replace(/\.json$/, '')).join('\n'));
  return ok(JSON.stringify(JSON.parse(await readLocal(join(TEMPLATES, `${name}.json`)))));
});

server.registerTool('inspect_html', {
  description: 'Compact outline of an existing HTML page (styles, scripts, base64 removed; images named img-01.png…). Use to rebuild a page with the catalog.',
  inputSchema: { path: z.string().describe('Local HTML file, absolute or relative to the repo') },
}, async ({ path }) => ok(outline(await readLocal(path))));

server.registerTool('import_assets', {
  description: 'Extract the data: URI images of an HTML page into public/tasks/<id>/ (same names as inspect_html). Reference them in specs by file name.',
  inputSchema: { id, path: z.string() },
}, async ({ id: taskId, path }) => {
  const names = await importAssets(taskId, await readLocal(path));
  if (store.driver !== 'file') { // also into the database, so a build elsewhere (Vercel) gets them
    for (const name of names) await store.putAsset(taskId, name, new Uint8Array(await readFile(join(ASSETS_DIR, taskId, name))));
  }
  return ok(`${names.length} image(s) → public/tasks/${taskId}/: ${names.join(', ')}`);
});

server.registerTool('build', {
  description: 'Render pages to static HTML. With id: only that page → out/<id>/tasks/<id>/index.html (fast, dist/ untouched). Without: the whole site → dist/.',
  inputSchema: { id: id.optional() },
}, async ({ id: taskId }) => {
  const r = await buildPages(taskId);
  if (!r.ok) return fail(r.error);
  if (!taskId) return ok(`Built the site into dist/ (${(await store.list()).length} task page(s)).`);
  return ok(`Built ${r.files.join(', ')}${r.standalone ? ' (self-contained: publishable as one artifact with the files beside it)' : ' (hydrated: also needs out/<id>/_astro/)'}`);
});

await server.connect(new StdioServerTransport());
