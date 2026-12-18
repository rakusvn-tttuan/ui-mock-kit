// MCP tools: let Claude create/edit task pages as small JSON specs instead of writing code. One factory, two
// transports: stdio (mcp/server.ts, started by Claude Code from .mcp.json) and Streamable HTTP at /mcp of the
// API server (scripts/api.ts — the container's endpoint for remote agents and the Claude Code plugin).
// Token strategy: compact catalog, path-based errors, JSON Patch edits, terse replies.
import { readFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { blocks, blockNames, catalogText, hiddenBlocks, LAYOUT_DEFAULTS, type BlockName, type Node } from '../src/catalog/index.ts';
import { describeStore, type PageStore } from '../db/index.ts';
import { outline } from './html.ts';
import { ASSETS_DIR, buildAndRecord, buildHome, buildPages, layoutSettings, patchPage, restoreBuild, revertPage, savePage, setDefaultLayout, type SaveResult } from './pages.ts';
import { ROOT, importAssets } from './repo.ts';
import { saveLesson } from './skills.ts';
import {
  exportProject, getComponentDef, getTemplate, importProject, listProjects, listTemplates, projectCatalog,
  saveComponent, saveTemplate, saveTheme, THEME_NAME, type ItemResult, saveWidget, getWidgetDef,
} from './projects.ts';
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
    'Projects: a page with "project": "<key>" may use that project\'s components (blocks composed from the catalog, named <key>.<Name>) and theme (skins: page "skin" or "skin" on a block).',
    'list_catalog(project) shows them; get_template(name, project) prefers the project\'s templates. Define them with save_component / save_template / save_theme,',
    'or push the whole design system generated from the project repo with import_project(project, bundle) (validated as a whole, nothing written on error).',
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

const project = z.string().describe('Project key, e.g. cq (lowercase); its components are named cq.<Name>');

server.registerTool('list_catalog', {
  description: 'Compact signatures of every block usable in a page spec. Call once, before writing a spec. With project: also that project\'s components and theme skins.',
  inputSchema: { project: project.optional() },
}, async ({ project: p }) => guard(async () => ok(`${catalogText()}\n\npage.layout (artifact frame, optional): ${JSON.stringify(LAYOUT_DEFAULTS)} — tabs = one top-level Section (with id) per tab`
  + (p ? await projectCatalog(store, p) : ''))));

server.registerTool('get_component', {
  description: 'Full JSON schema of one catalog block, or a project component (cq.Decision): its definition, signature and its example expanded to catalog blocks (to check what it renders).',
  inputSchema: { name: z.string().describe('Block name (Card) or project component (cq.Decision)'), project: project.optional() },
}, async ({ name, project: p }) => guard(async () => {
  if (name in blocks) return ok(JSON.stringify(z.toJSONSchema(blocks[name as BlockName].props, { io: 'input' })));
  const view = await getComponentDef(store, name, p);
  if (!view) return fail(`"${name}" is neither a catalog block (${blockNames.join('|')}) nor a component of ${p ? `project "${p}"` : 'a project'}`);
  return ok(`v${view.version} ${view.signature}\ndefinition: ${JSON.stringify(view.def)}\nexample expanded: ${JSON.stringify(view.expanded)}`);
}));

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
  description: 'Starter spec for a known page kind (e.g. bug-report, artifact-report). With project: that project\'s template of the name first, then the shared ones. No name → list available templates.',
  inputSchema: { name: z.string().optional(), project: project.optional() },
}, async ({ name, project: p }) => guard(async () => {
  if (!name) return ok((await listTemplates(store, p)).map((t) => `${t.name}  (${t.source}${t.version !== undefined && t.source !== 'kit' ? ` v${t.version}` : ''})`).join('\n'));
  const hit = await getTemplate(store, name, p);
  if (!hit) return fail(`template "${name}" not found${p ? ` (project "${p}", shared, kit)` : ''}`);
  return ok(`${hit.source}${hit.project ? ` ${hit.project}` : ''}${hit.version !== undefined && hit.source !== 'kit' ? ` v${hit.version} (send it to save_template)` : ''}\n${JSON.stringify(hit.spec)}`);
}));

const itemReply = (r: ItemResult, extra = '') => (r.ok
  ? ok(`Saved ${r.item.kind} ${r.item.project}/${r.item.name} v${r.item.version} (${store.driver}). Send version ${r.item.version} on your next write.${extra}`)
  : fail(`${r.precondition ? 'Version required' : r.conflict !== undefined ? 'Conflict' : 'Invalid'}, nothing saved:\n${r.errors.join('\n')}`));

server.registerTool('save_template', {
  description: 'Save a starter page spec as a template of a project (project "_" = shared by every project). Validated like a page, with the project\'s components / theme. Existing template: send the version from get_template.',
  inputSchema: { project: z.string().describe('Project key, or "_" for a shared template'), name: z.string(), spec: json, version },
}, async ({ project: p, name, spec, version: v }) => guard(async () => itemReply(await saveTemplate(store, p, name, spec, { expectVersion: v, requireVersion: true, note: 'mcp' }))));

server.registerTool('save_component', {
  description: [
    'Define (or replace) a project component: a reusable block made of catalog blocks, no code. definition = {name: "<project>.<PascalName>", doc,',
    'props: {key: {type: string|number|boolean|enum|array|object, values? (enum), items? (array), props? (object), optional?, default?, doc?}},',
    'slot?: true (instance takes children, placed at {"$slot": true}), body: Block[] template, example: props of a sample instance}.',
    'In body: "{{key}}" = the value (keeps arrays / numbers), "text {{a.b}}" = inline text; {"$each": "items", "as": "it", "do": X} repeats X in an array;',
    '{"$if": "key", "eq"?: v, "then": X, "else"?: Y}; {"$map": "status", "cases": {"done": "success"}, "default": "neutral"}; {"$join": [..], "sep": "\\n"} → one string (Mermaid code).',
    'The example is expanded and validated before saving; the reply shows the blocks it expands to. Existing component: send the version from get_component.',
  ].join(' '),
  inputSchema: { project, definition: json, version },
}, async ({ project: p, definition, version: v }) => guard(async () => {
  const r = await saveComponent(store, p, definition, { expectVersion: v, requireVersion: true, note: 'mcp' });
  return itemReply(r, r.ok && r.expanded ? `\nexample expanded: ${JSON.stringify(r.expanded)}` : '');
}));

server.registerTool('save_widget', {
  description: [
    'Define (or replace) a project WIDGET: a component with its own HTML / JS (maps, canvas, libraries…) that runs in a sandboxed iframe',
    '(opaque origin: no access to the page, its cookies or token). definition = {name: "<project>.<PascalName>", doc, props (as save_component),',
    'sources?: [prop names whose value is a page data source → the page sends its rows], capabilities?: {net?: ["https://host" …] (CSP: scripts /',
    'styles / images / fonts / fetch), geolocation?: true, write?: [source props it may add rows to], popups?: true}, html: body content only',
    '(markup + <style> + <script>, ≤ 512 KB), height?: px, example: props}. In the html, `window.mk` is the contract: mk.on("init", props => …),',
    'mk.on("rows", ({source, rows}) => …), mk.rows[source], mk.theme.vars (page CSS tokens, also set on :root), mk.select(source, index),',
    'mk.add(source, row), mk.locate() → mk.on("location", {lat, lng, accuracy} | {error}), mk.open(url), mk.resize(px).',
    'A widget with any capability waits for a person\'s approval (pages show "chờ duyệt" until then); saving again drops the approval.',
    'Pages use it like a component: {"c": "<project>.<Name>", ...props} with "project" set. Existing widget: send the version from get_widget.',
  ].join(' '),
  inputSchema: { project, definition: json, version },
}, async ({ project: p, definition, version: v }) => guard(async () => {
  const r = await saveWidget(store, p, definition, { expectVersion: v, requireVersion: true, note: 'mcp' });
  return itemReply(r, r.ok ? `\n${r.approval}\nexample expands to: ${JSON.stringify(r.expanded)}` : '');
}));

server.registerTool('get_widget', {
  description: 'A project widget: its definition (html included), signature, version and whether a person approved it.',
  inputSchema: { name: z.string().describe('<project>.<Name>, e.g. travel.LiveMap') },
}, async ({ name }) => guard(async () => {
  const view = await getWidgetDef(store, name);
  if (!view) return fail(`widget "${name}" not found`);
  return ok(`v${view.version} ${view.signature}\napproved: ${view.approved}\ndefinition: ${JSON.stringify(view.def)}`);
}));

server.registerTool('save_theme', {
  description: [
    'Project theme = design tokens per skin; no theme → show the current one (and its version). theme = {default?: skin, skins: {<skin>: {doc?,',
    'density?: compact|normal|roomy, tokens?: {font, fontMono, fsSm…fs2xl, s1…s6, radius, radiusSm, shadow}, light?: Colors, dark?: Colors}}}.',
    'Colors = {bg, surface, surface2, border, text, textMuted, primary, primaryText, codeBg, danger, dangerBg, warn, warnBg, success, successBg, info, infoBg, neutral, neutralBg}.',
    'Values: #hex / rgb() / hsl() / oklch() colors, px / rem / em lengths, font stacks — no free CSS. Pages pick a skin with "skin" (page or block).',
  ].join(' '),
  inputSchema: { project, theme: json.optional(), version },
}, async ({ project: p, theme, version: v }) => guard(async () => {
  if (theme === undefined) {
    const item = await store.getItem(p, 'theme', THEME_NAME);
    return item ? ok(`v${item.version} ${JSON.stringify(item.doc)}`) : ok(`(project "${p}" has no theme yet)`);
  }
  return itemReply(await saveTheme(store, p, theme, { expectVersion: v, requireVersion: true, note: 'mcp' }));
}));

server.registerTool('list_projects', {
  description: 'Projects in the store (templates, components, theme, pages). With project: its items and versions.',
  inputSchema: { project: project.optional() },
}, async ({ project: p }) => guard(async () => {
  if (!p) return ok((await listProjects(store)).map((s) => `${s.project}  ${s.components} components  ${s.templates} templates  ${s.theme ? 'theme' : 'no theme'}  ${s.pages} pages`).join('\n') || '(no projects yet: import_project or save_component)');
  const items = await store.listItems({ project: p });
  return ok(items.map((m) => `${m.kind}  ${m.name}  v${m.version}  ${m.updatedAt}${m.note ? `  ${m.note}` : ''}`).join('\n') || `(project "${p}" has nothing yet)`);
}));

server.registerTool('import_project', {
  description: 'Push a project\'s design system in one call, generated from the project repo (single source of truth): bundle = {theme?, components?: Definition[], templates?: {name: spec}}. Everything is validated together (components may use each other) and nothing is written unless all is valid; unchanged items keep their version. prune: remove the project\'s items missing from the bundle. dryRun: validate and report only.',
  inputSchema: { project, bundle: json, prune: z.boolean().optional(), dryRun: z.boolean().optional() },
}, async ({ project: p, bundle, prune, dryRun }) => guard(async () => {
  const r = await importProject(store, p, bundle, { prune, dryRun, note: 'mcp import_project' });
  if (!r.ok) return fail(`Invalid bundle, nothing written:\n${r.errors.join('\n')}`);
  const line = (label: string, list: string[]) => (list.length ? `\n${label}: ${list.join(', ')}` : '');
  return ok(`${r.dryRun ? 'Dry run (nothing written)' : 'Imported'} project ${p}.`
    + line('created', r.created) + line('updated', r.updated) + line('unchanged', r.unchanged) + line('removed', r.removed));
}));

server.registerTool('export_project', {
  description: 'A project\'s theme, components and templates as one bundle (the import_project format).',
  inputSchema: { project },
}, async ({ project: p }) => guard(async () => ok(JSON.stringify(await exportProject(store, p)))));

server.registerTool('delete_project_item', {
  description: 'Delete one template, component or the theme of a project.',
  inputSchema: { project: z.string(), kind: z.enum(['template', 'component', 'theme']), name: z.string().optional().describe('not needed for the theme') },
}, async ({ project: p, kind, name }) => guard(async () => {
  const key = kind === 'theme' ? THEME_NAME : name;
  if (!key) return fail('name is required');
  return (await store.removeItem(p, kind, key)) ? ok(`Deleted ${kind} ${p}/${key}.`) : fail(`${kind} ${p}/${key} not found`);
}));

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
  description: 'Render pages to static HTML. With id: only that page → out/<id>/tasks/<id>/index.html (fast, dist/ untouched). home: true → only the home page (gallery of tasks / templates / skills) → out/_home/index.html, swapped into dist/index.html when the site was built there. Neither: the whole site → dist/.',
  inputSchema: { id: id.optional(), home: z.boolean().optional().describe('build only the home page (index.html)') },
}, async ({ id: taskId, home }) => {
  if (home) {
    if (taskId) return fail('give either id or home, not both');
    const r = await buildHome();
    return r.ok ? ok(`Built the home page: ${r.files.join(', ')}.`) : fail(r.error);
  }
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
