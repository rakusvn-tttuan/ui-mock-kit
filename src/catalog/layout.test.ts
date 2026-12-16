import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LAYOUT_DEFAULTS, applyCardDefaults, resolveLayout, tabsOf, validatePage, type Node } from './index.ts';

const card = (id: string, extra: Record<string, unknown> = {}) => ({ c: 'Card', id, title: id, children: [{ c: 'Prose', text: 'x' }], ...extra });
const section = (id: string | undefined, children: unknown[], toc?: string) => ({ c: 'Section', ...(id && { id }), ...(toc && { toc }), title: `T ${id}`, children });

test('resolveLayout: defaults < stored < page, undefined never overrides', () => {
  assert.deepEqual(resolveLayout(), LAYOUT_DEFAULTS);
  const r = resolveLayout({ main: 'grid', toc: false }, { main: 'single', toc: undefined });
  assert.equal(r.main, 'single');
  assert.equal(r.toc, false);
  assert.equal(r.gridMinCol, LAYOUT_DEFAULTS.gridMinCol);
});

test('validatePage: tabs need top-level Sections with ids; unknown layout keys rejected', () => {
  const ok = validatePage({ title: 't', layout: {}, body: [section('a', [card('c1')]), section('b', [card('c2')])] });
  assert.equal(ok.ok, true);
  const noId = validatePage({ title: 't', layout: { main: 'tabs' }, body: [section(undefined, [card('c1')])] });
  assert.deepEqual(noId.ok ? [] : noId.errors, ['body[0].id: a tab Section needs an id']);
  const noSection = validatePage({ title: 't', layout: {}, body: [card('c1')] });
  assert.match(noSection.ok ? '' : noSection.errors[0], /tabs needs top-level Section/);
  assert.equal(validatePage({ title: 't', layout: { main: 'single' }, body: [card('c1')] }).ok, true);
  const bad = validatePage({ title: 't', layout: { main: 'cols', color: 'red' }, body: [card('c1')] });
  assert.equal(bad.ok, false);
});

test('tabsOf: label = toc ?? title, only in tabs mode', () => {
  const body = [section('a', [card('x')], 'Tab A'), section('b', [card('y')])] as Node[];
  assert.deepEqual(tabsOf(resolveLayout(), body), [{ id: 'a', label: 'Tab A' }, { id: 'b', label: 'T b' }]);
  assert.deepEqual(tabsOf(resolveLayout({ main: 'grid' }), body), []);
});

test('applyCardDefaults: first card of each tab opens, explicit open wins', () => {
  const body = [
    section('a', [card('a1'), card('a2'), card('a3', { open: true })]),
    section('b', [card('b1', { open: false }), card('b2', { children: [card('b2x')] })]),
  ] as Node[];
  const open = (nodes: Node[]): Record<string, unknown> => Object.fromEntries(nodes.flatMap((n) => [
    ...(n.c === 'Card' ? [[n.id, n.open]] : []), ...Object.entries(open((n.children ?? []) as Node[])),
  ]));
  assert.deepEqual(open(applyCardDefaults(body, resolveLayout())), { a1: true, a2: false, a3: true, b1: false, b2: false, b2x: false });
  assert.deepEqual(open(applyCardDefaults(body, resolveLayout({ cardsOpen: 'all' }))), { a1: true, a2: true, a3: true, b1: false, b2: true, b2x: true });
  assert.deepEqual(open(applyCardDefaults(body, resolveLayout({ cardsOpen: 'none' }))), { a1: false, a2: false, a3: true, b1: false, b2: false, b2x: false });
  assert.equal((body[0].children as Node[])[0].open, undefined, 'input not mutated');
});

test('applyCardDefaults: layout.dense makes Cards dense unless they say otherwise', () => {
  const body = [section('a', [card('a1'), card('a2', { dense: false, children: [card('a2x')] })])] as Node[];
  const dense = (nodes: Node[]): Record<string, unknown> => Object.fromEntries(nodes.flatMap((n) => [
    ...(n.c === 'Card' ? [[n.id, n.dense]] : []), ...Object.entries(dense((n.children ?? []) as Node[])),
  ]));
  assert.deepEqual(dense(applyCardDefaults(body, resolveLayout())), { a1: undefined, a2: false, a2x: undefined });
  assert.deepEqual(dense(applyCardDefaults(body, resolveLayout({ dense: true }))), { a1: true, a2: false, a2x: true });
});

test('validatePage: a tab Section cannot collapse; a nested or single-layout one can', () => {
  const tab = validatePage({ title: 't', layout: {}, body: [section('a', [card('c1')]), { ...section('b', [card('c2')]), open: false }] });
  assert.deepEqual(tab.ok ? [] : tab.errors, ['body[1].open: a tab Section cannot collapse — drop open, or use main: single | grid']);
  assert.equal(validatePage({ title: 't', layout: {}, body: [section('a', [{ ...section('n', [card('c1')]), open: true }])] }).ok, true);
  assert.equal(validatePage({ title: 't', layout: { main: 'single' }, body: [{ ...section('a', [card('c1')]), open: false }] }).ok, true);
});

test('layout.header / layout.width / layout.stateBar: defaults, accepted values, unknown width rejected', () => {
  assert.equal(resolveLayout().header, true);
  assert.equal(resolveLayout().width, 'normal');
  assert.equal(resolveLayout().stateBar, true);
  assert.equal(validatePage({ title: 't', layout: { main: 'single', stateBar: false }, body: [card('c1')] }).ok, true);
  assert.deepEqual([resolveLayout({ header: false, width: 'full' }).header, resolveLayout({ header: false, width: 'full' }).width], [false, 'full']);
  assert.equal(validatePage({ title: 't', layout: { main: 'single', header: false, width: 'wide' }, body: [card('c1')] }).ok, true);
  assert.equal(validatePage({ title: 't', layout: { main: 'single', width: 'huge' }, body: [card('c1')] }).ok, false);
});

test('tabsOf: icon and color of a tab Section reach the tab bar, only when set', () => {
  const body = [{ ...section('mem', [card('x')]), icon: 'brain', color: 'violet' }, section('b', [card('y')])] as Node[];
  assert.deepEqual(tabsOf(resolveLayout(), body), [{ id: 'mem', label: 'T mem', icon: 'brain', color: 'violet' }, { id: 'b', label: 'T b' }]);
});
