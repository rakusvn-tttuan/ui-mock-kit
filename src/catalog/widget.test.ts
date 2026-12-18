import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePage } from './page.ts';
import { cspOf, expandWidget, needsApproval, widgetDocument, widgetErrors, widgetSchema, type WidgetDef } from './index.ts';

const map: WidgetDef = widgetSchema.parse({
  name: 'travel.LiveMap', doc: 'map', html: '<div id="m"></div><script>mk.on("init",()=>{})</script>',
  props: { stops: { type: 'string' }, positions: { type: 'string', optional: true }, day: { type: 'string', optional: true } },
  sources: ['stops', 'positions'],
  capabilities: { net: ['https://unpkg.com', 'https://*.tile.openstreetmap.org'], geolocation: true, write: ['positions'] },
  example: { stops: 'stops' },
});
const page = (body: unknown[], data: Record<string, unknown> = { stops: [], pos: [] }) => ({ title: 't', project: 'travel', data, body });

test('widget: needs approval when it reaches outside the frame; shows a note until then', () => {
  assert.equal(needsApproval(map), true);
  assert.equal(needsApproval({ capabilities: {} }), false);
  assert.equal(needsApproval({ sources: ['stops'] }), true);
  const r = expandWidget({ c: 'travel.LiveMap', stops: 'stops' }, map);
  assert.ok(r.ok && r.node.c === 'Callout');
});

test('widget: approved instance → internal Widget block with bound / writable sources and CSP', () => {
  const r = expandWidget({ c: 'travel.LiveMap', stops: 'stops', positions: 'pos', hidden: false }, { ...map, approved: { by: 'me', at: 'now' } });
  assert.ok(r.ok);
  assert.equal(r.node.c, 'Widget');
  assert.deepEqual(r.node.bind, ['stops', 'pos']);
  assert.deepEqual(r.node.write, ['pos']);
  assert.match(String(r.node.csp), /connect-src https:\/\/unpkg\.com https:\/\/\*\.tile\.openstreetmap\.org/);
  assert.equal(r.node.hidden, false);
});

test('widget: page validation expands it, checks sources and props, refuses a hand-written Widget', () => {
  const widgets = { 'travel.LiveMap': { ...map, approved: { by: 'me', at: 'now' } } };
  const ok = validatePage(page([{ c: 'travel.LiveMap', stops: 'stops' }]), { widgets });
  assert.ok(ok.ok && ok.page.body[0].c === 'Widget');
  const bad = validatePage(page([{ c: 'travel.LiveMap', stops: 'nope', zoom: 3 }]), { widgets });
  assert.ok(!bad.ok);
  assert.ok(bad.errors.some((e) => e.includes('zoom')), bad.errors.join('\n'));
  const direct = validatePage(page([{ c: 'Widget', name: 'x', html: '<script>1</script>', csp: '', height: 1, props: {}, bind: [], write: [], geolocation: true, popups: true }]), { widgets });
  assert.ok(!direct.ok && direct.errors[0].includes('internal'));
  const unknown = validatePage(page([{ c: 'travel.LiveMap', stops: 'nope' }]), { widgets });
  assert.ok(!unknown.ok && unknown.errors.some((e) => e.includes('unknown source "nope"')));
});

test('widget: definition rules', () => {
  assert.deepEqual(widgetErrors(map, 'travel'), []);
  assert.ok(widgetErrors(map, 'other')[0].includes('travel.LiveMap'));
  assert.ok(widgetErrors({ ...map, html: '<html><body>x</body></html>' }).some((e) => e.startsWith('html')));
  assert.ok(widgetErrors({ ...map, capabilities: { write: ['day'] } }).some((e) => e.includes('sources')));
  assert.equal(widgetSchema.safeParse({ ...map, capabilities: { net: ['http://x.com'] } }).success, false);
  assert.equal(widgetSchema.safeParse({ ...map, capabilities: { net: ["https://a.com 'unsafe-eval'"] } }).success, false);
});

test('widget: document has CSP before the bridge and no network by default', () => {
  const csp = cspOf({});
  assert.match(csp, /connect-src 'none'/);
  const doc = widgetDocument({ html: '<p>x</p>', csp });
  assert.ok(doc.indexOf('Content-Security-Policy') < doc.indexOf('window.mk'));
  assert.ok(doc.endsWith('<p>x</p></body></html>'));
});
