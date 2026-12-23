// @ts-check
// Vercel Routing Middleware (file convention, framework "Other" — see vercel.json): password gate
// in front of every request (pages, images, JS, /api). Pure Web APIs, unit-tested in test/middleware.test.ts.
//
// Session = cookie "<expiry>.<HMAC-SHA256(expiry)>" keyed by PREVIEW_PASSWORD:
// changing the password logs everybody out; nothing is stored server-side.
//
// Deploy entrypoint: plain JS, no local imports (Vercel compiles entrypoints one by one).
import { next } from '@vercel/functions';

export const COOKIE = 'mk_auth';
export const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

const enc = new TextEncoder();

/** @param {string} secret @param {string} data */
async function hmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** @param {string} a @param {string} b */
function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** @param {string} secret */
export async function createToken(secret, now = Date.now()) {
  const exp = String(Math.floor(now / 1000) + MAX_AGE);
  return `${exp}.${await hmac(secret, exp)}`;
}

/** @param {string} secret @param {string | undefined} token */
export async function verifyToken(secret, token, now = Date.now()) {
  const [exp, sig] = token?.split('.') ?? [];
  if (!exp || !sig || Number(exp) * 1000 < now) return false;
  return safeEqual(sig, await hmac(secret, exp));
}

/** @param {Request} req */
const cookieOf = (req) => req.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1];
/** @param {string} location @param {Record<string, string>} [headers] */
const redirect = (location, headers = {}) =>
  new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'no-store', ...headers } });
/** Only same-site paths, never "//evil.com". @param {unknown} v */
const safeNext = (v) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : '/');

/**
 * Bearer header equals the agent API token. Compared as HMACs (fixed length), like the password.
 * @param {Request} req @param {string} token
 */
async function bearerIs(req, token) {
  const header = req.headers.get('authorization') ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  return given !== '' && safeEqual(await hmac(token, given), await hmac(token, token));
}

/**
 * Returns the Response to send, or null to let the request through.
 * apiToken (MOCKKIT_API_TOKEN): agents may read saved rows (GET /api/rows only, e.g. a reviewer's
 * decisions on a page) with the same bearer token as the agent API; writes and pages still need the password.
 * @param {Request} req @param {string | undefined} password @param {string | undefined} [apiToken]
 * @returns {Promise<Response | null>}
 */
export async function gate(req, password, apiToken) {
  if (!password) return new Response('PREVIEW_PASSWORD is not configured', { status: 500 });

  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  /** @param {string} value @param {number} maxAge */
  const cookie = (value, maxAge) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${url.protocol === 'https:' ? '; Secure' : ''}`;

  if (path === '/login' && req.method === 'POST') {
    const form = await req.formData();
    const target = safeNext(form.get('next'));
    // Compare HMACs (fixed length) so timing reveals nothing about the password.
    const ok = safeEqual(await hmac(password, String(form.get('password') ?? '')), await hmac(password, password));
    if (!ok) return redirect(`/login/?error=1&next=${encodeURIComponent(target)}`);
    return redirect(target, { 'Set-Cookie': cookie(await createToken(password), MAX_AGE) });
  }
  if (path === '/logout') return redirect('/login/', { 'Set-Cookie': cookie('', 0) });
  if (path === '/login') return null; // the static login page itself
  if (await verifyToken(password, cookieOf(req))) return null;
  if (apiToken && req.method === 'GET' && path === '/api/rows' && (await bearerIs(req, apiToken))) return null;
  if (path.startsWith('/api/')) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: { 'content-type': 'application/json' } });
  return redirect(`/login/?next=${encodeURIComponent(url.pathname + url.search)}`);
}

/** @param {Request} request */
export default async function middleware(request) {
  return (await gate(request, process.env.PREVIEW_PASSWORD, process.env.MOCKKIT_API_TOKEN)) ?? next();
}
