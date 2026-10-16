// Password gate for the deployed previews. Pure Web APIs (Request/Response/crypto.subtle),
// so it runs in Vercel Routing Middleware and is unit-testable in Node.
//
// Session = cookie "<expiry>.<HMAC-SHA256(expiry)>" keyed by PREVIEW_PASSWORD:
// changing the password logs everybody out; nothing is stored server-side.

export const COOKIE = 'mk_auth';
export const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

const enc = new TextEncoder();

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createToken(secret: string, now = Date.now()): Promise<string> {
  const exp = String(Math.floor(now / 1000) + MAX_AGE);
  return `${exp}.${await hmac(secret, exp)}`;
}

export async function verifyToken(secret: string, token: string | undefined, now = Date.now()): Promise<boolean> {
  const [exp, sig] = token?.split('.') ?? [];
  if (!exp || !sig || Number(exp) * 1000 < now) return false;
  return safeEqual(sig, await hmac(secret, exp));
}

const cookieOf = (req: Request) => req.headers.get('cookie')?.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1];
const redirect = (location: string, headers: Record<string, string> = {}) =>
  new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'no-store', ...headers } });
/** Only same-site paths, never "//evil.com". */
const safeNext = (v: unknown) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') ? v : '/');

/** Returns the Response to send, or null to let the request through to the static file. */
export async function gate(req: Request, password: string | undefined): Promise<Response | null> {
  if (!password) return new Response('PREVIEW_PASSWORD is not configured', { status: 500 });

  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const cookie = (value: string, maxAge: number) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${url.protocol === 'https:' ? '; Secure' : ''}`;

  if (path === '/login' && req.method === 'POST') {
    const form = await req.formData();
    const next = safeNext(form.get('next'));
    // Compare HMACs (fixed length) so timing reveals nothing about the password.
    const ok = safeEqual(await hmac(password, String(form.get('password') ?? '')), await hmac(password, password));
    if (!ok) return redirect(`/login/?error=1&next=${encodeURIComponent(next)}`);
    return redirect(next, { 'Set-Cookie': cookie(await createToken(password), MAX_AGE) });
  }
  if (path === '/logout') return redirect('/login/', { 'Set-Cookie': cookie('', 0) });
  if (path === '/login') return null; // the static login page itself
  if (await verifyToken(password, cookieOf(req))) return null;
  return redirect(`/login/?next=${encodeURIComponent(url.pathname + url.search)}`);
}
