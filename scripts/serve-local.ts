// Local stand-in for Vercel: serves dist/ through middleware.js and routes /api/rows to api/rows.js.
// Without DATABASE_URL it starts an in-process Postgres (PGlite, data in .pglite/) so persistence
// works offline with the real `postgres` driver.
//   npm run build && npm run serve      → http://localhost:8787  (password: $PREVIEW_PASSWORD or "dev")
// The agent API (scripts/api.ts) is reachable through this server too: /mcp and /api/* except /api/rows are
// forwarded to MOCKKIT_API_PROXY (default http://127.0.0.1:$MOCKKIT_API_PORT, "0" = off) without the site
// password, since the API checks its own bearer token. One public hostname then serves site, builder, API and MCP.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const ROOT = join(import.meta.dirname, '..');
const PORT = Number(process.env.PORT ?? 8787);
process.env.PREVIEW_PASSWORD ??= 'dev';

if (!process.env.DATABASE_URL) {
  const { PGlite } = await import('@electric-sql/pglite');
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const db = await PGlite.create(join(ROOT, '.pglite'));
  await new PGLiteSocketServer({ db, host: '127.0.0.1', port: 5544 }).start();
  process.env.DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:5544/postgres';
}
// async on purpose: the in-process database must keep serving while the migration runs
console.log((await promisify(execFile)('node', ['scripts/db-migrate.ts'], { cwd: ROOT, env: process.env })).stdout.trim());

// Imported after DATABASE_URL is set: api/rows.js reads it at load time, like on Vercel.
const { default: middleware } = await import('../middleware.js');
const api = (await import('../api/rows.js')) as Record<string, (r: Request) => Promise<Response>>;

const API_PROXY = process.env.MOCKKIT_API_PROXY === '0' ? null
  : (process.env.MOCKKIT_API_PROXY || `http://127.0.0.1:${process.env.MOCKKIT_API_PORT ?? 8790}`).replace(/\/+$/, '');
/** Paths of the agent API: everything under /api except the site's own /api/rows, and /mcp. */
const isAgentApi = (path: string) => path === '/mcp' || path === '/api' || (path.startsWith('/api/') && !path.startsWith('/api/rows'));

async function toApi(request: Request, body: Buffer | undefined): Promise<Response> {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  // The API prints its own public URL (/api/setup): tell it how the client reached us.
  if (!headers.has('x-forwarded-host')) headers.set('x-forwarded-host', headers.get('host') ?? url.host);
  if (!headers.has('x-forwarded-proto')) headers.set('x-forwarded-proto', 'http');
  headers.delete('host');
  try {
    const r = await fetch(`${API_PROXY}${url.pathname}${url.search}`, { method: request.method, headers, body, redirect: 'manual' });
    const out = new Headers(r.headers);
    out.delete('content-encoding'); // fetch has already decoded the body
    out.delete('content-length');
    out.delete('transfer-encoding');
    return new Response(r.body, { status: r.status, headers: out });
  } catch {
    return Response.json({ error: `agent API not reachable at ${API_PROXY} (npm run api)` }, { status: 502 });
  }
}

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
  const body: Buffer[] = [];
  for await (const chunk of req) body.push(chunk as Buffer);
  const request = new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method, headers: req.headers as HeadersInit, body: body.length ? Buffer.concat(body) : undefined,
  });
  const send = async (r: Response) => { res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); };
  if (API_PROXY && isAgentApi(new URL(request.url).pathname)) return send(await toApi(request, body.length ? Buffer.concat(body) : undefined));

  const gate = await middleware(request);
  if (!gate.headers.get('x-middleware-next')) return send(gate);

  const path = decodeURIComponent(new URL(request.url).pathname);
  if (path.startsWith('/api/rows')) return send(await (api[req.method!] ?? api.GET)(request));
  if (!extname(path) && !path.endsWith('/')) return send(new Response(null, { status: 308, headers: { Location: `${path}/` } }));
  const file = join(ROOT, 'dist', path.endsWith('/') ? `${path}index.html` : path);
  try {
    await stat(file);
    // HTML revalidates on every load (the site is rebuilt in place); hashed /_astro/ files never change.
    const cache = path.startsWith('/_astro/') ? 'public, max-age=31536000, immutable' : extname(file) === '.html' ? 'no-cache' : 'public, max-age=300';
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': cache });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end('not found');
  }
}).listen(PORT, () => console.log(`✓ http://localhost:${PORT}  (password: ${process.env.PREVIEW_PASSWORD})`));
