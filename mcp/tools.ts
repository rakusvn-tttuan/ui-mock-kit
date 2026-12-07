// MCP tools: let Claude create/edit task pages as small JSON specs instead of writing code. One factory, two
// transports: stdio (mcp/server.ts, started by Claude Code from .mcp.json) and Streamable HTTP at /mcp of the
// API server (scripts/api.ts — the container's endpoint for remote agents and the Claude Code plugin).
// Token strategy: compact catalog, path-based errors, JSON Patch edits, terse replies.
import { readFile, readdir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { blocks, blockNames, catalogText, hiddenBlocks, LAYOUT_DEFAULTS, type BlockName, type Node } from '../src/catalog/index.ts';
import { describeStore, type PageStore } from '../db/index.ts';
import { outline } from './html.ts';
import { ASSETS_DIR, buildAndRecord, buildPages, layoutSettings, patchPage, restoreBuild, revertPage, savePage, setDefaultLayout, type SaveResult } from './pages.ts';
import { ROOT, importAssets } from './repo.ts';
import { saveLesson } from './skills.ts';

const TEMPLATES = join(ROOT, 'templates');
const readLocal = (path: string) => readFile(isAbsolute(path) ? path : join(ROOT, path), 'utf8');

/**
 * localFiles: tools may read HTML files on this machine by path (stdio, the user's own repo). Off for the HTTP
 * endpoint (/mcp): a remote client sends the HTML itself and cannot read files of the server.
 */
export function createMcpServer(store: PageStore, opts: { localFiles?: boolean } = {}): McpServer {
const localFiles = opts.localFiles ?? true;
const htmlOf = async (path: string | undefined, html: string | undefined): Promise<string> => {
  if (html !== undefined) return html;
  if (!path) throw new Error('give html (the page itself) or path');
  if (!localFiles) throw new Error('this server is remote: send the HTML itself in "html" (path reads files of the server and is off here)');
  return readLocal(path);
};
const server = new McpServer({ name: 'mock-kit', version: '0.2.0' }, {
  instructions: [
    'mock-kit builds one consistent static HTML page (report / artifact / app mock) from a small JSON spec; never hand-write HTML/CSS.',
    'Workflow: list_catalog once → get_template (artifact-report for tabbed reports) → create_page(id, spec) → fix the listed paths if invalid',
    '→ import_assets for images (referenced by file name) → build(id) → check the page → patch_page(id, ops, version) for edits; never resend the whole spec.',
    "Keep the source page's block kinds: tables → Table, step-by-step evidence with screenshots → Steps (items[].src), Mermaid → Mermaid,",
    'drafts to paste → Code {copy, wrap}. Tabs = top-level Sections with id plus "layout": {"main": "tabs"}. Link labels cannot contain backticks.',
    'Any block may carry "hidden": true: kept in the spec, left out of the published build. Every build(id) is kept with its spec (page_builds).',
    'People edit the same pages in the page builder: before every write call get_page and send its version (writes without it, or that would publish hidden blocks, are refused);',
    'publish only the HTML of build(id) made from the current version (never an older local file or a spec regenerated from an old copy).',
    'Skills (lesson series) live in the same store: list_skills, get_lesson, save_lesson. Humans edit visually at <site>/builder/.',
  ].join(' '),
});

const ok = (text: string) => ({ content: [{ type: 'text' as const, text }] });
const fail = (text: string) => ({ ...ok(text), isError: true });

const id = z.string().describe('Task id, e.g. TASK-123');
const version = z.number().int().optional().describe('Optimistic lock: version from get_page; the write fails if the page changed since');
// Some clients send objects as JSON strings — accept both.
const json = z.union([z.record(z.string(), z.unknown()), z.string()]).transform((v) => (typeof v === 'string' ? JSON.parse(v) : v));

const reply = (r: SaveResult) => (r.ok
  ? ok(`Saved ${r.page.id} v${r.page.version} (${store.driver}). Send version ${r.page.version} on your next write; run build to render it.`)
  : fail(`${r.precondition ? 'Version required' : r.unhidden ? 'Would publish hidden blocks' : r.conflict !== undefined ? 'Conflict' : 'Invalid spec'}, nothing saved:\n${r.errors.join('\n')}`
    + (r.conflict !== undefined ? `\nRe-read with get_page (now v${r.conflict}), re-apply your change on that spec, send version ${r.conflict}.` : '')));
const unhide = z.boolean().optional().describe('true only to publish blocks someone marked "hidden": true (otherwise such a write is refused)');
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
  description: 'Current spec of a page (minified JSON), its version (send it on every write), the blocks marked hidden (kept, not published) and whether the last build is stale. Read right before every write: the page builder may have changed the page.',
  inputSchema: { id },
}, async ({ id: taskId }) => guard(async () => {
  const page = await store.get(taskId);
  if (!page) return fail(`page "${taskId}" not found`);
  const hidden = hiddenBlocks((page.spec.body ?? []) as Node[]);
  const [last] = await store.builds(taskId);
  const stale = last && last.specVersion !== undefined && last.specVersion !== page.version;
  return ok(`v${page.version}${hidden.length ? ` · hidden (not published): ${hidden.map((h) => h.path).join(', ')}` : ''}`
    + `${last ? ` · last build #${last.build}${stale ? ` from v${last.specVersion} (stale: build again before publishing)` : ''}` : ''}\n${JSON.stringify(page.spec)}`);
}));

server.registerTool('create_page', {
  description: 'Validate and save a full page spec. New page: no version. Existing page: the version from get_page is required, and blocks marked hidden must stay hidden (unhide: true to publish them). Prefer patch_page for edits. Add "layout": {} for the artifact frame (tabs / grid / single).',
  inputSchema: { id, spec: json, version, unhide },
}, async ({ id: taskId, spec, version: v, unhide: u }) => guard(async () => reply(await savePage(store, taskId, spec, { expectVersion: v, requireVersion: true, unhide: u === true, note: 'mcp' }))));

server.registerTool('patch_page', {
  description: 'Edit a page with JSON Patch ops (add|replace|remove) against the version you read (required: paths are positions and the page builder may move blocks), e.g. {"op":"replace","path":"/body/1/cols/0/label","value":"Mã"}; hide / show: {"op":"add","path":"/body/2/hidden","value":true} / {"op":"remove","path":"/body/2/hidden"}. Validated before saving.',
  inputSchema: {
    id,
    ops: z.array(z.object({ op: z.enum(['add', 'replace', 'remove']), path: z.string(), value: z.unknown().optional() })).min(1),
    version,
    unhide,
  },
}, async ({ id: taskId, ops, version: v, unhide: u }) => guard(async () => reply(await patchPage(store, taskId, ops, { expectVersion: v, requireVersion: true, unhide: u === true, note: 'mcp' }))));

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
  inputSchema: {
    path: z.string().optional().describe('HTML file on the server, absolute or relative to the repo'),
    html: z.string().optional().describe('The HTML itself (remote clients: the file is on your machine, not the server)'),
  },
}, async ({ path, html }) => guard(async () => ok(outline(await htmlOf(path, html)))));

server.registerTool('import_assets', {
  description: 'Extract the data: URI images of an HTML page into public/tasks/<id>/ (same names as inspect_html). Reference them in specs by file name.',
  inputSchema: { id, path: z.string().optional(), html: z.string().optional().describe('The HTML itself instead of a server path') },
}, async ({ id: taskId, path, html }) => guard(async () => {
  const names = await importAssets(taskId, await htmlOf(path, html));
  if (store.driver !== 'file') { // also into the database, so a build elsewhere (Vercel) gets them
    for (const name of names) await store.putAsset(taskId, name, new Uint8Array(await readFile(join(ASSETS_DIR, taskId, name))));
  }
  return ok(`${names.length} image(s) → public/tasks/${taskId}/: ${names.join(', ')}`);
}));

server.registerTool('build', {
  description: 'Render pages to static HTML. With id: only that page → out/<id>/tasks/<id>/index.html (fast, dist/ untouched). Without: the whole site → dist/.',
  inputSchema: { id: id.optional() },
}, async ({ id: taskId }) => {
  if (!taskId) {
    const r = await buildPages();
    return r.ok ? ok(`Built the site into dist/ (${(await store.list()).length} task page(s)).`) : fail(r.error);
  }
  const r = await buildAndRecord(store, taskId);
  if (!r.ok) return fail(r.error);
  return ok(`Built ${r.files.join(', ')}${r.standalone ? ' (self-contained: publishable as one artifact with the files beside it)' : ' (hydrated: also needs out/<id>/_astro/)'}`
    + `${r.build ? ` — kept as build #${r.build.build}${r.build.specVersion !== undefined ? ` (spec v${r.build.specVersion})` : ''}` : ''}`
    + `${r.hidden ? `; ${r.hidden} hidden block(s) left out` : ''}. Publish this HTML (GET /api/pages/${taskId}/html), not an older file.`);
});

server.registerTool('page_builds', {
  description: 'Builds kept for a page (newest first): number, spec version, date. spec = the spec a build came from; restore = save that build\'s spec as the next version.',
  inputSchema: {
    id,
    spec: z.number().int().optional().describe('build number whose spec to return (JSON)'),
    restore: z.number().int().optional().describe('build number to restore'),
  },
}, async ({ id: taskId, spec, restore }) => guard(async () => {
  if (restore !== undefined) return reply(await restoreBuild(store, taskId, restore));
  if (spec !== undefined) {
    const b = await store.getBuild(taskId, spec);
    return b ? ok(JSON.stringify(b.spec)) : fail(`page "${taskId}" has no build ${spec}`);
  }
  const rows = (await store.builds(taskId)).map((b) => `#${b.build}  ${b.createdAt}${b.specVersion !== undefined ? `  spec v${b.specVersion}` : ''}  ${b.size} B${b.note ? `  ${b.note}` : ''}`);
  return ok(rows.join('\n') || '(no builds yet: run build with this id)');
}));

server.registerTool('list_skills', {
  description: 'Skills (lesson series) in the page store; with id: its tracks and lessons (slug, title, has page).',
  inputSchema: { id: z.string().optional() },
}, async ({ id: skillId }) => guard(async () => {
  if (!skillId) return ok((await store.listSkills()).map((s) => `${s.id}  v${s.version}  ${s.lessons} lessons  ${s.title}`).join('\n') || '(no skills)');
  const s = await store.getSkill(skillId);
  if (!s) return fail(`skill "${skillId}" not found`);
  const tracks = (s.skill.manifest.tracks ?? []) as { title: string; lessons: { id: string; title: string }[] }[];
  return ok(`v${s.version} ${s.title}\n` + tracks.map((t) => `## ${t.title}\n` + t.lessons.map((l) => {
    const slug = l.id.replace(/[^A-Za-z0-9_-]/g, '-');
    return `  ${slug}  ${l.title}${s.skill.lessons[slug] ? '' : '  (no page)'}`;
  }).join('\n')).join('\n'));
}));

server.registerTool('get_lesson', {
  description: 'Page spec of one lesson (minified JSON) and the skill version (lock for save_lesson).',
  inputSchema: { skill: z.string(), slug: z.string().describe('lesson slug, e.g. 1-2 for lesson 1.2') },
}, async ({ skill, slug }) => guard(async () => {
  const s = await store.getSkill(skill);
  const spec = s?.skill.lessons[slug];
  return spec ? ok(`v${s!.version} ${JSON.stringify(spec)}`) : fail(`lesson "${skill}/${slug}" not found`);
}));

server.registerTool('save_lesson', {
  description: 'Validate and save one lesson page of a skill (same rules as npm run check: gated skills need a Quiz with pass…).',
  inputSchema: { skill: z.string(), slug: z.string(), spec: json, version },
}, async ({ skill, slug, spec, version: v }) => guard(async () => {
  const r = await saveLesson(store, skill, slug, spec, v === undefined ? {} : { expectVersion: v });
  return r.ok ? ok(`Saved ${skill}/${slug} (skill v${r.skill.version}). Rebuild the site to publish it.`) : fail(r.errors.join('\n'));
}));

return server;
}
