// HTTP API over the page service, for agents and tools that do not speak MCP (served by scripts/api.ts).
// Pure Web Request → Response, unit-tested in test/pages-api.test.ts.
//
//   GET    /api  or /api/guide              how to use this API (docs/agent-guide.md, Markdown; no token needed)
//   GET    /api/catalog                     compact block signatures (text)
//   GET    /api/pages                       [{ id, title, version, updatedAt }]
//   GET    /api/pages/:id                   { id, version, updatedAt, spec }
//   PUT    /api/pages/:id      {spec, version, unhide?}  create / replace → { page }
//   PATCH  /api/pages/:id      {ops, version, unhide?}   JSON Patch       → { page }
//          existing page: version required (428 without, 409 if stale); a write that would publish blocks
//          marked hidden is refused (409 { unhidden }) unless unhide: true or a patch op on …/hidden
//   DELETE /api/pages/:id                                            → { deleted }
//   GET    /api/pages/:id/history                                    → { versions }
//   POST   /api/pages/:id/revert  {version}                          → { page }
//   POST   /api/pages/:id/build                                      → { files, standalone, build } (kept in the store)
//   GET    /api/pages/:id/builds                 [{ build, specVersion, hash, size, createdAt }] newest first
//   GET    /api/pages/:id/builds/:n              HTML of build n (text/html)
//   GET    /api/pages/:id/builds/:n/spec         { build, …, spec } the spec the build came from
//   POST   /api/pages/:id/builds/:n/restore      save that spec as the next version → { page }
//   GET    /api/pages/:id/versions/:v            { version, spec } (SQL stores keep the last 50)
//   GET    /api/pages/:id/html                  HTML to publish: the last build, 409 if it is older than the page
//   GET    /api/pages/:id/assets                [{ file, size }] images of the page (stored with it)
//   PUT    /api/pages/:id/assets/:file  <bytes> upload a png/jpg/gif/webp/svg (≤ 16 MiB) → { file, size }
//   POST   /api/deploy                          trigger the production build (Vercel deploy hook) → { job }
//   GET    /api/templates[?project=p]           [names];  GET /api/templates/:name[?project=p] → starter spec
//   GET    /api/templates?store=1               [{ project, name, version, updatedAt, title?, summary? }] every stored template ("_" = shared)
//          (project template first, then shared; header x-mockkit-version when stored, for PUT)
//   PUT    /api/templates/:name  {spec, version?}  save a shared template (project "_": store, validated; page builder)
//          existing: version required (428 without, 409 if stale)
//   GET    /api/projects                        [{ project, templates, components, theme, pages }]
//   GET    /api/projects/:p                     [{ kind, name, version, updatedAt }] items of the project
//   GET    /api/projects/:p/catalog             catalog text + the project's components and skins
//   GET    /api/projects/:p/bundle              { theme?, components?, templates? } (export)
//   PUT    /api/projects/:p/bundle  {bundle, prune?, dryRun?}  import, validated as a whole → { created, updated, unchanged, removed }
//   GET    /api/projects/:p/theme               { version, theme };  PUT {theme, version?}
//   GET    /api/projects/:p/components          [{ name, version }];  GET …/:name → { version, signature, definition, expanded }
//   PUT    /api/projects/:p/components/:name  {definition, version?};  DELETE …/:name
//   GET    /api/projects/:p/widgets             [{ name, version }];  GET …/:name → { version, signature, approved, definition }
//   PUT    /api/projects/:p/widgets/:name     {definition, version?} (approval: page CLI widget-approve only);  DELETE …/:name
//   GET    /api/projects/:p/templates           [{ name, source, version }];  GET …/:name → { source, version, spec }
//   PUT    /api/projects/:p/templates/:name  {spec, version?};  DELETE …/:name
//   GET    /api/skills                          [{ id, title, version, updatedAt, lessons }]
//   GET    /api/skills/:id                      { id, version, …, skill: { manifest, lessons, story? } }
//   PUT    /api/skills/:id     {skill, version?}     create / replace a whole skill (validated like npm run check)
//   DELETE /api/skills/:id
//   GET    /api/skills/:id/lessons/:slug        { skill, version, slug, spec }
//   PUT    /api/skills/:id/lessons/:slug  {spec, version?}  replace one lesson page → { skill }
//   POST   /api/build                           whole site → dist/
//   POST   /api/build/home                      only the home page → out/_home/index.html (+ dist/index.html if built)
//   GET    /api/settings/layout                 { stored, resolved }
//   PUT    /api/settings/layout  {layout|null}  set / reset the default layout
//   POST   /mcp                                 the MCP tools (mcp/tools.ts) over Streamable HTTP, stateless
//   GET    /api/setup                           how to connect Claude Code / other agents to THIS server (no token)
//   GET    /api/setup.sh                        shell script: installs the Claude Code plugin for THIS server (no token)
//
// Auth: `Authorization: Bearer $MOCKKIT_API_TOKEN` when the token is set (scripts/api.ts refuses to listen
// beyond localhost without one). CORS: only the origins in `cors` (MOCKKIT_API_CORS; the page builder on the site).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { catalogText } from '../src/catalog/index.ts';
import { ASSET, ID, SLUG, type PageStore } from '../db/index.ts';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { setupScript } from './plugin.ts';
import { createMcpServer } from './tools.ts';
import { saveLesson, saveSkill, type SkillSaveResult } from './skills.ts';
import { buildAndRecord, buildHome, buildPages, layoutSettings, patchPage, restoreBuild, revertPage, savePage, setDefaultLayout, type BuildResult, type SaveResult } from './pages.ts';
import { ROOT } from './repo.ts';
import {
  exportProject, getComponentDef, getTemplate, importProject, listProjects, listStoreTemplates, listTemplates, projectCatalog,
  saveComponent, saveTemplate, saveTheme, THEME_NAME, type ItemResult, saveWidget, getWidgetDef,
} from './projects.ts';

const MAX_BODY = 4 << 20; // 4 MiB: a page spec with inline data
const MAX_ASSET = 16 << 20;
const GUIDE = join(ROOT, 'docs', 'agent-guide.md');
const HELP = { help: 'GET /api/guide: how to use this API (no token needed)' };

export type ApiOptions = {
  token?: string;
  /** Injected in tests; defaults to the real Astro build. */
  build?: (id?: string) => Promise<BuildResult>;
  /** Injected in tests; defaults to the real home-page build. */
  buildHome?: () => Promise<BuildResult>;
  /** HTML of the last single-page build (tests); defaults to out/<id>/tasks/<id>/index.html. */
  builtHtml?: (id: string) => Promise<string>;
  /** Local copy of page images for builds on this machine (public/tasks); a temp dir in tests. */
  assetsDir?: string;
  /** Vercel deploy hook URL (MOCKKIT_DEPLOY_HOOK): POST /api/deploy rebuilds production from the store. */
  deployHook?: string;
  /** Injected in tests. */
  fetch?: typeof fetch;
  /** Browser origins allowed to call the API (page builder on the site, e.g. http://localhost:4321). */
  cors?: string[];
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const error = (status: number, message: string, extra: Record<string, unknown> = {}) => json({ error: message, ...extra }, status);

const saved = (r: SaveResult, created = false) => {
  if (r.ok) return json({ page: r.page }, created ? 201 : 200);
  if (r.precondition) return error(428, r.errors[0], { version: r.conflict }); // version missing: read first
  if (r.conflict !== undefined) return error(409, r.errors[0], { version: r.conflict });
  if (r.unhidden) return error(409, r.errors[0], { unhidden: r.unhidden }); // would publish hidden blocks
  return error(422, 'invalid spec', { errors: r.errors });
};

const itemSaved = (r: ItemResult & { expanded?: unknown[] }) => {
  if (r.ok) return json({ item: r.item, ...(r.expanded ? { expanded: r.expanded } : {}) }, r.item.version === 1 ? 201 : 200);
  if (r.precondition) return error(428, r.errors[0], { version: r.conflict });
  if (r.conflict !== undefined) return error(409, r.errors[0], { version: r.conflict });
  return error(422, 'invalid', { errors: r.errors });
};

const skillSaved = (r: SkillSaveResult) => (r.ok
  ? json({ skill: r.skill })
  : r.conflict !== undefined ? error(409, r.errors[0], { version: r.conflict }) : error(422, 'invalid skill', { errors: r.errors }));

function authorized(request: Request, token?: string): boolean {
  if (!token) return true;
  const header = request.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (given.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= given.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

async function body(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > MAX_BODY) throw Object.assign(new Error('body too large'), { status: 413 });
  try {
    const value = JSON.parse(text || '{}');
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* fall through */ }
  throw Object.assign(new Error('body must be a JSON object'), { status: 400 });
}

/**
 * This server's URL as the client reached it; behind a proxy, X-Forwarded-* win. It goes into a shell script
 * (setup.sh), so anything but a plain scheme://host[:port] falls back to the local default.
 */
function baseUrl(request: Request): string {
  const url = new URL(request.url);
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim() ?? url.protocol.replace(':', '');
  const host = request.headers.get('x-forwarded-host')?.split(',')[0].trim() ?? request.headers.get('host') ?? url.host;
  const base = `${proto}://${host}`;
  return /^https?:\/\/[A-Za-z0-9.\-]+(:\d{1,5})?$|^https?:\/\/\[[0-9A-Fa-f:]+\](:\d{1,5})?$/.test(base) ? base : 'http://127.0.0.1:8790';
}

/** docs/setup.md with this server's own URL filled in (GET /api/setup); behind a proxy, X-Forwarded-* win. */
async function setupGuide(request: Request, token: boolean): Promise<string> {
  return (await readFile(join(ROOT, 'docs', 'setup.md'), 'utf8'))
    .replaceAll('{{BASE}}', baseUrl(request))
    .replaceAll('{{AUTH}}', token ? ' --header "Authorization: Bearer $MOCKKIT_API_TOKEN"' : '')
    .replaceAll('{{TOKEN_NOTE}}', token
      ? 'Server này cần token: gửi `Authorization: Bearer $MOCKKIT_API_TOKEN` (người quản trị container giữ token).'
      : 'Server này chạy không token (chỉ nghe localhost).');
}

const noteOf = (b: Record<string, unknown>) => (typeof b.note === 'string' && b.note ? b.note.slice(0, 200) : undefined);
const versionOf = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);

export function createPagesApi(store: PageStore, options: ApiOptions = {}) {
  const build = options.build ?? buildPages;
  const assetsDir = options.assetsDir ?? join(ROOT, 'public', 'tasks');
  const origins = new Set(options.cors ?? []);

  /** Adds the CORS headers when the request comes from an allowed origin. */
  const withCors = (request: Request, response: Response): Response => {
    const origin = request.headers.get('origin');
    if (!origin || !origins.has(origin)) return response;
    const headers = new Headers(response.headers);
    headers.set('access-control-allow-origin', origin);
    headers.set('vary', 'origin');
    headers.set('access-control-expose-headers', 'x-mockkit-version, x-mockkit-build');
    return new Response(response.body, { status: response.status, headers });
  };

  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') {
      const origin = request.headers.get('origin');
      if (!origin || !origins.has(origin)) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: {
        'access-control-allow-origin': origin, vary: 'origin', 'access-control-max-age': '600',
        'access-control-allow-methods': 'GET, PUT, PATCH, POST, DELETE',
        'access-control-allow-headers': 'authorization, content-type',
      } });
    }
    return withCors(request, await handle(request));
  };

  /** /api/projects/… (project templates, components, theme, bundle). */
  async function projects(request: Request, project: string | undefined, part: string | undefined, name: string | undefined): Promise<Response> {
    const method = request.method;
    if (!project) return method === 'GET' ? json(await listProjects(store)) : error(405, 'method not allowed');
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(project)) return error(400, 'invalid project key (lowercase letters, digits, -)');
    if (!part) {
      return method === 'GET' ? json(await store.listItems({ project })) : error(405, 'method not allowed');
    }
    if (part === 'catalog' && method === 'GET') {
      return new Response(catalogText() + await projectCatalog(store, project), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    if (part === 'bundle') {
      if (method === 'GET') return json(await exportProject(store, project));
      if (method !== 'PUT') return error(405, 'method not allowed');
      const b = await body(request);
      const r = await importProject(store, project, b.bundle, { prune: b.prune === true, dryRun: b.dryRun === true, note: noteOf(b) ?? 'api import' });
      return r.ok ? json(r) : error(422, 'invalid bundle, nothing written', { errors: r.errors });
    }
    if (part === 'theme' && !name) {
      if (method === 'GET') {
        const item = await store.getItem(project, 'theme', THEME_NAME);
        return item ? json({ version: item.version, theme: item.doc }) : error(404, `project "${project}" has no theme`);
      }
      if (method === 'PUT') {
        const b = await body(request);
        return itemSaved(await saveTheme(store, project, b.theme, { expectVersion: versionOf(b.version), requireVersion: true, note: noteOf(b) ?? 'api' }));
      }
      if (method === 'DELETE') return json({ deleted: await store.removeItem(project, 'theme', THEME_NAME) });
      return error(405, 'method not allowed');
    }
    if (part === 'components') {
      if (!name) return method === 'GET' ? json((await store.listItems({ project, kind: 'component' })).map(({ name: n, version, updatedAt }) => ({ name: n, version, updatedAt }))) : error(405, 'method not allowed');
      if (method === 'GET') {
        const view = await getComponentDef(store, name, project);
        return view ? json({ version: view.version, signature: view.signature, definition: view.def, expanded: view.expanded }) : error(404, `component "${name}" not found in project "${project}"`);
      }
      if (method === 'PUT') {
        const b = await body(request);
        const def = b.definition as { name?: unknown } | undefined;
        if (def && typeof def === 'object' && def.name !== name) return error(400, `definition.name "${String(def.name)}" differs from the URL (${name})`);
        return itemSaved(await saveComponent(store, project, b.definition, { expectVersion: versionOf(b.version), requireVersion: true, note: noteOf(b) ?? 'api' }));
      }
      if (method === 'DELETE') return json({ deleted: await store.removeItem(project, 'component', name).catch(() => false) });
      return error(405, 'method not allowed');
    }
    if (part === 'widgets') {
      if (!name) return method === 'GET' ? json((await store.listItems({ project, kind: 'widget' })).map(({ name: n, version, updatedAt }) => ({ name: n, version, updatedAt }))) : error(405, 'method not allowed');
      if (!name.startsWith(`${project}.`)) return error(400, `widget names start with "${project}."`);
      if (method === 'GET') {
        const view = await getWidgetDef(store, name);
        return view ? json({ version: view.version, signature: view.signature, approved: view.approved, definition: view.def }) : error(404, `widget "${name}" not found`);
      }
      if (method === 'PUT') {
        const b = await body(request);
        const def = b.definition as { name?: unknown } | undefined;
        if (def && typeof def === 'object' && def.name !== name) return error(400, `definition.name "${String(def.name)}" differs from the URL (${name})`);
        const r = await saveWidget(store, project, b.definition, { expectVersion: versionOf(b.version), requireVersion: true, note: noteOf(b) ?? 'api' });
        return r.ok ? json({ item: r.item, approval: r.approval, expanded: r.expanded }, r.item.version === 1 ? 201 : 200) : itemSaved(r);
      }
      if (method === 'DELETE') return json({ deleted: await store.removeItem(project, 'widget', name).catch(() => false) });
      return error(405, 'method not allowed');
    }
    if (part === 'templates') {
      if (!name) return method === 'GET' ? json(await listTemplates(store, project)) : error(405, 'method not allowed');
      if (!ID.test(name)) return error(400, 'invalid template name');
      if (method === 'GET') {
        const hit = await getTemplate(store, name, project);
        return hit ? json(hit) : error(404, `template "${name}" not found`);
      }
      if (method === 'PUT') {
        const b = await body(request);
        return itemSaved(await saveTemplate(store, project, name, b.spec, { expectVersion: versionOf(b.version), requireVersion: true, note: noteOf(b) ?? 'api' }));
      }
      if (method === 'DELETE') return json({ deleted: await store.removeItem(project, 'template', name) });
      return error(405, 'method not allowed');
    }
    return error(404, 'not found', HELP);
  }

  async function handle(request: Request): Promise<Response> {
    const parts = new URL(request.url).pathname.replace(/\/+$/, '').split('/').slice(1); // ["api", …]
    // The guide is the entry point for agents that cannot read this repo: public, so a 401 can point to it.
    if (parts[0] === 'api' && (parts.length === 1 || (parts[1] === 'guide' && parts.length === 2)) && request.method === 'GET') {
      return new Response(await readFile(GUIDE, 'utf8'), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
    }
    if (parts[0] === 'api' && parts[1] === 'setup' && parts.length === 2 && request.method === 'GET') {
      return new Response(await setupGuide(request, !!options.token), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
    }
    if (parts[0] === 'api' && parts[1] === 'setup.sh' && parts.length === 2 && request.method === 'GET') {
      return new Response(await setupScript(baseUrl(request), !!options.token), { headers: { 'content-type': 'text/x-shellscript; charset=utf-8' } });
    }
    if (!authorized(request, options.token)) return error(401, 'missing or wrong bearer token', HELP);
    if (parts[0] === 'mcp' && parts.length === 1) {
      // Stateless: one server + transport per request (no session kept between calls).
      const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      await createMcpServer(store, { localFiles: false }).connect(transport);
      return transport.handleRequest(request);
    }
    if (parts[0] !== 'api') return error(404, 'not found', HELP);
    const [, resource, id, action, file, sub] = parts;
    const method = request.method;
    const query = new URL(request.url).searchParams;
    const text = (body: string) => new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });

    try {
      if (resource === 'catalog' && method === 'GET') {
        const project = query.get('project');
        return text(catalogText() + (project ? await projectCatalog(store, project) : ''));
      }
      if (resource === 'projects') return await projects(request, id, action, file);
      if (resource === 'deploy' && method === 'POST') {
        if (!options.deployHook) return error(501, 'no deploy hook configured (MOCKKIT_DEPLOY_HOOK): production does not build from this store');
        const r = await (options.fetch ?? fetch)(options.deployHook, { method: 'POST' });
        if (!r.ok) return error(502, `deploy hook answered ${r.status}`);
        const answer = (await r.json().catch(() => ({}))) as { job?: unknown };
        return json({ ok: true, job: answer.job ?? null }, 202);
      }
      if (resource === 'build' && method === 'POST') {
        if (id && id !== 'home') return error(404, 'not found: POST /api/build or /api/build/home');
        const r = await (id ? options.buildHome ?? buildHome : build)();
        return r.ok ? json(r) : error(500, r.error);
      }
      if (resource === 'settings' && id === 'layout') {
        if (method === 'PUT') {
          const r = await setDefaultLayout(store, (await body(request)).layout);
          if (!r.ok) return error(422, 'invalid layout', { errors: r.errors });
        } else if (method !== 'GET') return error(405, 'method not allowed');
        return json(await layoutSettings(store));
      }
      if (resource === 'templates' && method === 'GET') {
        const project = query.get('project') ?? undefined;
        if (!id && query.get('store') === '1') return json(await listStoreTemplates(store));
        if (!id) return json((await listTemplates(store, project)).map((t) => t.name));
        if (!ID.test(id)) return error(400, 'invalid template name');
        const hit = await getTemplate(store, id, project);
        if (!hit) return error(404, `template "${id}" not found`);
        const r = json(hit.spec);
        if (hit.version !== undefined) r.headers.set('x-mockkit-version', String(hit.version));
        return r;
      }
      if (resource === 'templates' && method === 'PUT' && id && !action) {
        if (!ID.test(id)) return error(400, 'invalid template name');
        const b = await body(request);
        return itemSaved(await saveTemplate(store, '_', id, b.spec, { expectVersion: versionOf(b.version), requireVersion: true, note: noteOf(b) ?? 'api' }));
      }
      if (resource === 'skills') {
        if (!id) return method === 'GET' ? json(await store.listSkills()) : error(405, 'method not allowed');
        if (!ID.test(id)) return error(400, 'invalid skill id');
        if (!action) {
          if (method === 'GET') {
            const skill = await store.getSkill(id);
            return skill ? json(skill) : error(404, `skill "${id}" not found`);
          }
          if (method === 'PUT') {
            const b = await body(request);
            return skillSaved(await saveSkill(store, id, b.skill as never, { expectVersion: versionOf(b.version) }));
          }
          if (method === 'DELETE') return json({ deleted: await store.removeSkill(id) });
          return error(405, 'method not allowed');
        }
        if (action === 'lessons' && file) {
          if (!SLUG.test(file)) return error(400, 'invalid lesson slug');
          if (method === 'GET') {
            const skill = await store.getSkill(id);
            const spec = skill?.skill.lessons[file];
            return spec ? json({ skill: id, version: skill!.version, slug: file, spec }) : error(404, `lesson "${id}/${file}" not found`);
          }
          if (method === 'PUT') {
            const b = await body(request);
            const v = versionOf(b.version);
            return skillSaved(await saveLesson(store, id, file, b.spec, v === undefined ? {} : { expectVersion: v }));
          }
          return error(405, 'method not allowed');
        }
        return error(404, 'not found', HELP);
      }
      if (resource !== 'pages') return error(404, 'not found');

      if (!id) return method === 'GET' ? json(await store.list()) : error(405, 'method not allowed');
      if (!ID.test(id)) return error(400, 'invalid page id');

      if (!action) {
        if (method === 'GET') {
          const page = await store.get(id);
          return page ? json(page) : error(404, `page "${id}" not found`);
        }
        if (method === 'PUT') {
          const b = await body(request);
          const existed = !!(await store.get(id));
          return saved(await savePage(store, id, b.spec, { expectVersion: versionOf(b.version), note: noteOf(b) ?? 'api', requireVersion: true, unhide: b.unhide === true }), !existed);
        }
        if (method === 'PATCH') {
          const b = await body(request);
          if (!Array.isArray(b.ops) || b.ops.length === 0) return error(400, 'ops must be a non-empty JSON Patch array');
          const v = versionOf(b.version);
          return saved(await patchPage(store, id, b.ops, { expectVersion: v, requireVersion: true, unhide: b.unhide === true, note: noteOf(b) ?? 'api' }));
        }
        if (method === 'DELETE') return json({ deleted: await store.remove(id) });
        return error(405, 'method not allowed');
      }

      if (action === 'assets') {
        if (!file) return method === 'GET' ? json((await store.assets(id)).map(({ file, size }) => ({ file, size }))) : error(405, 'method not allowed');
        if (method !== 'PUT') return error(405, 'method not allowed');
        if (!ASSET.test(file)) return error(400, 'file name: letters, digits, . _ - and a png/jpg/gif/webp/svg extension');
        const bytes = new Uint8Array(await request.arrayBuffer());
        if (bytes.length === 0) return error(400, 'empty body: send the file bytes');
        if (bytes.length > MAX_ASSET) return error(413, 'file larger than 16 MiB');
        await store.putAsset(id, file, bytes);
        if (store.driver !== 'file') { // SQL store: keep a local copy so builds on this machine see it
          await mkdir(join(assetsDir, id), { recursive: true });
          await writeFile(join(assetsDir, id, file), bytes);
        }
        return json({ file, size: bytes.length }, 201);
      }
      if (action === 'history' && method === 'GET') return json({ versions: await store.history(id) });
      if (action === 'revert' && method === 'POST') {
        const v = versionOf((await body(request)).version);
        return v === undefined ? error(400, 'version must be an integer') : saved(await revertPage(store, id, v));
      }
      if (action === 'build' && method === 'POST') {
        if (!(await store.get(id))) return error(404, `page "${id}" not found`);
        const r = await buildAndRecord(store, id, { build, html: options.builtHtml });
        return r.ok ? json(r) : error(500, r.error);
      }
      if (action === 'builds') {
        if (!file) return method === 'GET' ? json(await store.builds(id)) : error(405, 'method not allowed');
        const n = Number(file);
        if (!Number.isInteger(n) || n < 1) return error(400, 'build must be a positive integer');
        if (sub === 'restore' && method === 'POST') return saved(await restoreBuild(store, id, n));
        if (method !== 'GET') return error(405, 'method not allowed');
        const b = await store.getBuild(id, n);
        if (!b) return error(404, `page "${id}" has no build ${n}`);
        if (sub === 'spec') { const { html: _, ...rest } = b; return json(rest); }
        if (sub) return error(404, 'not found', HELP);
        return new Response(b.html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
      }
      if (action === 'versions' && file && method === 'GET') {
        const v = Number(file);
        const spec = Number.isInteger(v) ? await store.getVersion(id, v) : null;
        return spec ? json({ version: v, spec }) : error(404, `page "${id}" has no stored version ${file}`);
      }
      if (action === 'html' && method === 'GET') {
        // What to publish: the latest stored build, and only if it was made from the current version (a change
        // in the page builder after the build would otherwise go unpublished — or a stale file get published).
        const page = await store.get(id);
        if (!page) return error(404, `page "${id}" not found`);
        const [last] = await store.builds(id);
        if (last && store.driver !== 'file') {
          if (last.specVersion !== page.version) {
            return error(409, `stale build: page "${id}" is v${page.version}, its last build #${last.build} is from v${last.specVersion}. POST /api/pages/${id}/build, then GET this again`, { version: page.version, build: last.build, buildVersion: last.specVersion });
          }
          const b = (await store.getBuild(id, last.build))!;
          return new Response(b.html, { headers: {
            'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store',
            'x-mockkit-version': String(page.version), 'x-mockkit-build': String(b.build),
          } });
        }
        const html = await readFile(join(ROOT, 'out', id, 'tasks', id, 'index.html'), 'utf8').catch(() => null);
        return html === null
          ? error(404, `no build for "${id}": POST /api/pages/${id}/build first`)
          : new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
      }
      return error(404, 'not found', HELP);
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status) return error(status, (e as Error).message);
      console.error('[api/pages]', e);
      return error(500, (e as Error).message);
    }
  }
}
