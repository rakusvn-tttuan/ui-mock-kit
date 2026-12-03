// HTTP API over the page service, for agents and tools that do not speak MCP (served by scripts/api.ts).
// Pure Web Request → Response, unit-tested in test/pages-api.test.ts.
//
//   GET    /api  or /api/guide              how to use this API (docs/agent-guide.md, Markdown; no token needed)
//   GET    /api/catalog                     compact block signatures (text)
//   GET    /api/pages                       [{ id, title, version, updatedAt }]
//   GET    /api/pages/:id                   { id, version, updatedAt, spec }
//   PUT    /api/pages/:id      {spec, version?}   create / replace  → { page }  (409 on version conflict)
//   PATCH  /api/pages/:id      {ops, version?}    JSON Patch        → { page }
//   DELETE /api/pages/:id                                            → { deleted }
//   GET    /api/pages/:id/history                                    → { versions }
//   POST   /api/pages/:id/revert  {version}                          → { page }
//   POST   /api/pages/:id/build                                      → { files, standalone }
//   GET    /api/pages/:id/html                  last single-page build (text/html)
//   GET    /api/pages/:id/assets                [{ file, size }] images of the page (stored with it)
//   PUT    /api/pages/:id/assets/:file  <bytes> upload a png/jpg/gif/webp/svg (≤ 16 MiB) → { file, size }
//   POST   /api/deploy                          trigger the production build (Vercel deploy hook) → { job }
//   GET    /api/templates                       [names];  GET /api/templates/:name → starter spec
//   POST   /api/build                           whole site → dist/
//   GET    /api/settings/layout                 { stored, resolved }
//   PUT    /api/settings/layout  {layout|null}  set / reset the default layout
//
// Auth: `Authorization: Bearer $MOCKKIT_API_TOKEN` when the token is set (scripts/api.ts refuses to listen
// beyond localhost without one).
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { catalogText } from '../src/catalog/index.ts';
import { ASSET, ID, type PageStore } from '../db/index.ts';
import { buildPages, layoutSettings, patchPage, revertPage, savePage, setDefaultLayout, type BuildResult, type SaveResult } from './pages.ts';
import { ROOT } from './repo.ts';

const MAX_BODY = 4 << 20; // 4 MiB: a page spec with inline data
const MAX_ASSET = 16 << 20;
const GUIDE = join(ROOT, 'docs', 'agent-guide.md');
const HELP = { help: 'GET /api/guide: how to use this API (no token needed)' };

export type ApiOptions = {
  token?: string;
  /** Injected in tests; defaults to the real Astro build. */
  build?: (id?: string) => Promise<BuildResult>;
  /** Local copy of page images for builds on this machine (public/tasks); a temp dir in tests. */
  assetsDir?: string;
  /** Vercel deploy hook URL (MOCKKIT_DEPLOY_HOOK): POST /api/deploy rebuilds production from the store. */
  deployHook?: string;
  /** Injected in tests. */
  fetch?: typeof fetch;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const error = (status: number, message: string, extra: Record<string, unknown> = {}) => json({ error: message, ...extra }, status);

const saved = (r: SaveResult, created = false) => (r.ok
  ? json({ page: r.page }, created ? 201 : 200)
  : r.conflict !== undefined ? error(409, r.errors[0], { version: r.conflict }) : error(422, 'invalid spec', { errors: r.errors }));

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

const versionOf = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : undefined);

export function createPagesApi(store: PageStore, options: ApiOptions = {}) {
  const build = options.build ?? buildPages;
  const assetsDir = options.assetsDir ?? join(ROOT, 'public', 'tasks');

  return async (request: Request): Promise<Response> => {
    const parts = new URL(request.url).pathname.replace(/\/+$/, '').split('/').slice(1); // ["api", …]
    // The guide is the entry point for agents that cannot read this repo: public, so a 401 can point to it.
    if (parts[0] === 'api' && (parts.length === 1 || (parts[1] === 'guide' && parts.length === 2)) && request.method === 'GET') {
      return new Response(await readFile(GUIDE, 'utf8'), { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
    }
    if (!authorized(request, options.token)) return error(401, 'missing or wrong bearer token', HELP);
    if (parts[0] !== 'api') return error(404, 'not found', HELP);
    const [, resource, id, action, file] = parts;
    const method = request.method;

    try {
      if (resource === 'catalog' && method === 'GET') {
        return new Response(catalogText(), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
      }
      if (resource === 'deploy' && method === 'POST') {
        if (!options.deployHook) return error(501, 'no deploy hook configured (MOCKKIT_DEPLOY_HOOK): production does not build from this store');
        const r = await (options.fetch ?? fetch)(options.deployHook, { method: 'POST' });
        if (!r.ok) return error(502, `deploy hook answered ${r.status}`);
        const answer = (await r.json().catch(() => ({}))) as { job?: unknown };
        return json({ ok: true, job: answer.job ?? null }, 202);
      }
      if (resource === 'build' && method === 'POST') {
        const r = await build();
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
        const dir = join(ROOT, 'templates');
        if (!id) return json((await readdir(dir)).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5)));
        if (!ID.test(id)) return error(400, 'invalid template name');
        const text = await readFile(join(dir, `${id}.json`), 'utf8').catch(() => null);
        return text === null ? error(404, `template "${id}" not found`) : json(JSON.parse(text));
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
          return saved(await savePage(store, id, b.spec, { expectVersion: versionOf(b.version), note: typeof b.note === 'string' ? b.note : undefined }), !existed);
        }
        if (method === 'PATCH') {
          const b = await body(request);
          if (!Array.isArray(b.ops) || b.ops.length === 0) return error(400, 'ops must be a non-empty JSON Patch array');
          const v = versionOf(b.version);
          return saved(await patchPage(store, id, b.ops, v === undefined ? {} : { expectVersion: v }));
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
        const r = await build(id);
        return r.ok ? json(r) : error(500, r.error);
      }
      if (action === 'html' && method === 'GET') {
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
  };
}
