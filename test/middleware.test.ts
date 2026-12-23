import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COOKIE, MAX_AGE, createToken, gate, verifyToken } from '../middleware.js';

const PW = 's3cret';
const get = (path: string, cookie?: string) =>
  new Request(`https://preview.example${path}`, { headers: cookie ? { cookie } : {} });
const login = (password: string, next = '/tasks/F00297/') =>
  new Request('https://preview.example/login', { method: 'POST', body: new URLSearchParams({ password, next }) });

test('tokens: valid, expired, tampered, wrong secret', async () => {
  const t = await createToken(PW, 0);
  assert.equal(await verifyToken(PW, t, 1000), true);
  assert.equal(await verifyToken(PW, t, (MAX_AGE + 1) * 1000), false);
  assert.equal(await verifyToken(PW, t.replace(/.$/, (c) => (c === '0' ? '1' : '0')), 1000), false);
  assert.equal(await verifyToken('other', t, 1000), false);
  assert.equal(await verifyToken(PW, undefined), false);
});

test('fails closed when the password env is missing', async () => {
  assert.equal((await gate(get('/'), undefined))!.status, 500);
});

test('anonymous request → login with next; login page itself passes', async () => {
  const r = (await gate(get('/tasks/F00297/?x=1'), PW))!;
  assert.equal(r.status, 303);
  assert.equal(r.headers.get('location'), '/login/?next=%2Ftasks%2FF00297%2F%3Fx%3D1');
  assert.equal(await gate(get('/login/'), PW), null);
});

test('wrong password → back to login with error', async () => {
  const r = (await gate(login('nope'), PW))!;
  assert.equal(r.headers.get('location'), '/login/?error=1&next=%2Ftasks%2FF00297%2F');
  assert.equal(r.headers.get('set-cookie'), null);
});

test('right password → secure session cookie, redirect to next; cookie opens pages', async () => {
  const r = (await gate(login(PW), PW))!;
  assert.equal(r.headers.get('location'), '/tasks/F00297/');
  const setCookie = r.headers.get('set-cookie')!;
  assert.match(setCookie, new RegExp(`^${COOKIE}=\\d+\\.[0-9a-f]{64}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}; Secure$`));
  assert.equal(await gate(get('/tasks/F00297/', `a=1; ${setCookie.split(';')[0]}`), PW), null);
});

test('anonymous API call → 401 JSON, not a login redirect', async () => {
  const r = (await gate(get('/api/rows?task=T&source=s'), PW))!;
  assert.equal(r.status, 401);
});

test('open redirect is blocked; logout clears the cookie', async () => {
  const r = (await gate(login(PW, '//evil.com'), PW))!;
  assert.equal(r.headers.get('location'), '/');
  const out = (await gate(get('/logout'), PW))!;
  assert.equal(out.headers.get('location'), '/login/');
  assert.match(out.headers.get('set-cookie')!, /Max-Age=0/);
});

test('api token: reads saved rows only (GET /api/rows), nothing else', async () => {
  const TOKEN = 'agent-token';
  const req = (path: string, init: RequestInit = {}, token = TOKEN) =>
    new Request(`https://preview.example${path}`, { ...init, headers: { authorization: `Bearer ${token}` } });
  assert.equal(await gate(req('/api/rows?task=p&source=decisions'), PW, TOKEN), null);
  assert.equal((await gate(req('/api/rows?task=p&source=decisions', {}, 'wrong'), PW, TOKEN))?.status, 401);
  assert.equal((await gate(req('/api/rows?task=p&source=d', { method: 'POST', body: '{}' }), PW, TOKEN))?.status, 401);
  assert.equal((await gate(req('/api/rows?task=p&source=d', { method: 'DELETE' }), PW, TOKEN))?.status, 401);
  assert.equal((await gate(req('/tasks/F00297/'), PW, TOKEN))?.status, 303);
  // no token configured (e.g. Vercel without MOCKKIT_API_TOKEN): bearer is ignored
  assert.equal((await gate(req('/api/rows?task=p&source=d'), PW, undefined))?.status, 401);
  assert.equal((await gate(req('/api/rows?task=p&source=d', {}, ''), PW, TOKEN))?.status, 401);
});
