// Local HTTP API for agents: edit pages in the page store and rebuild them (routes: mcp/http.ts).
//   npm run api        → http://127.0.0.1:8790   (MOCKKIT_API_PORT, MOCKKIT_API_HOST, MOCKKIT_API_TOKEN)
//   MOCKKIT_SITE_REBUILD=1  rebuild the whole site (dist/, home page and lists) a few seconds after the store
//                      changes (container: on by default, see scripts/docker-start.ts)
//   MOCKKIT_API_CORS   comma-separated browser origins allowed to call it (page builder on the site);
//                      default: the dev site and the local preview (http://localhost:4321, http://localhost:8787)
// Also serves single-page builds for preview: /preview/<id>/ → out/<id>/tasks/<id>/ (+ out/<id>/_astro/),
// and the stored builds: /preview/<id>/builds/<n>/ → HTML of build n from the store, images from the store.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { debounced, describeStore, openStore, loadEnv, watchStore, ASSET, ID } from '../db/index.ts';
import { buildPages } from '../mcp/pages.ts';
import { createPagesApi } from '../mcp/http.ts';
import { ROOT } from '../mcp/repo.ts';

loadEnv();
const PORT = Number(process.env.MOCKKIT_API_PORT ?? 8790);
const HOST = process.env.MOCKKIT_API_HOST ?? '127.0.0.1';
const TOKEN = process.env.MOCKKIT_API_TOKEN || undefined;
const local = HOST === '127.0.0.1' || HOST === 'localhost' || HOST === '::1';
if (!TOKEN && !local) {
  console.error(`✗ MOCKKIT_API_HOST=${HOST} without MOCKKIT_API_TOKEN: refusing to expose an unauthenticated write API`);
  process.exit(1);
}

const opened = await openStore();
// Pages saved / imported through the API or MCP show up on the site's home page without POST /api/build.
const rebuildSite = debounced(async () => {
  const r = await buildPages();
  console.log(r.ok ? '✓ site rebuilt after store changes' : `✗ site rebuild failed:\n${r.error}`);
}, 5000);
const store = process.env.MOCKKIT_SITE_REBUILD === '1' ? watchStore(opened, rebuildSite) : opened;
const CORS = (process.env.MOCKKIT_API_CORS ?? 'http://localhost:4321,http://127.0.0.1:4321,http://localhost:8787,http://127.0.0.1:8787')
  .split(',').map((o) => o.trim()).filter(Boolean);
const api = createPagesApi(store, { token: TOKEN, deployHook: process.env.MOCKKIT_DEPLOY_HOOK || undefined, cors: CORS });
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp' };

/** /preview/<id>/<file> → out/<id>/tasks/<id>/<file>; /_astro/* of a preview → out/<id>/_astro/*. */
async function preview(path: string, referer: string | null): Promise<Response | null> {
  if (!local) return null; // previews have no auth: only on localhost
  const stored = path.match(/^\/preview\/([^/]+)\/builds\/(\d+)\/(.*)$/);
  if (stored && ID.test(stored[1])) {
    const [, id, n, rest] = stored;
    if (!rest) {
      const b = await store.getBuild(id, Number(n));
      return b ? new Response(b.html, { headers: { 'content-type': TYPES['.html'], 'cache-control': 'no-store' } }) : new Response('not found', { status: 404 });
    }
    if (!ASSET.test(rest)) return new Response('not found', { status: 404 });
    const bytes = await store.getAsset(id, rest); // images live with the page, not with each build
    return bytes ? new Response(bytes, { headers: { 'content-type': TYPES[extname(rest)] ?? 'application/octet-stream' } }) : new Response('not found', { status: 404 });
  }
  let file: string | null = null;
  const m = path.match(/^\/preview\/([^/]+)\/(.*)$/);
  if (m && ID.test(m[1])) file = join(ROOT, 'out', m[1], 'tasks', m[1], m[2] || 'index.html');
  const from = referer?.match(/\/preview\/([^/]+)\//)?.[1];
  if (!file && path.startsWith('/_astro/') && from && ID.test(from)) file = join(ROOT, 'out', from, path);
  if (!file) return null;
  if (!normalize(file).startsWith(join(ROOT, 'out') + sep)) return new Response('forbidden', { status: 403 });
  const bytes = await readFile(file).catch(() => null);
  return bytes ? new Response(bytes, { headers: { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' } }) : new Response('not found', { status: 404 });
}

createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const url = `http://${HOST}:${PORT}${req.url}`;
  const path = decodeURIComponent(new URL(url).pathname);
  const request = new Request(url, { method: req.method, headers: req.headers as HeadersInit, body: chunks.length ? Buffer.concat(chunks) : undefined });
  if (path.startsWith('/preview/') && !path.endsWith('/') && !extname(path)) {
    res.writeHead(308, { Location: `${path}/` }).end();
    return;
  }
  const response = (await preview(path, req.headers.referer ?? null)) ?? (await api(request));
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(PORT, HOST, () => {
  console.log(`✓ mock-kit API on http://${HOST}:${PORT}/api/pages  (store: ${describeStore()}${TOKEN ? ', bearer token required' : ', no token: localhost only'})`);
});
