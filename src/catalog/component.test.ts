// Project components (issue #23): definition checks, template directives, expansion inside validatePage, themes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  componentSchema, componentSignature, definitionErrors, publishedBody, renderTemplate, themeCss, themeErrors, themeSchema, validatePage,
  type Components,
} from './index.ts';

const bundle = JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'docs', 'examples', 'cq.bundle.json'), 'utf8'));
const components: Components = Object.fromEntries(bundle.components.map((d: unknown) => {
  const def = componentSchema.parse(d);
  return [def.name, def];
}));
const theme = themeSchema.parse(bundle.theme);
const ctx = { components, theme };

test('template directives: whole value, inline text, $each, $if (eq / else), $map, $join', () => {
  const scope = { n: 3, list: ['a', 'b'], s: 'done', rows: [{ k: 'x' }, { k: 'y' }] };
  assert.equal(renderTemplate('{{n}}', scope), 3);
  assert.deepEqual(renderTemplate('{{list}}', scope), ['a', 'b']);
  assert.equal(renderTemplate('n = {{n}}, list = {{list}}, missing = [{{nope}}]', scope), 'n = 3, list = a, b, missing = []');
  assert.deepEqual(renderTemplate({ a: '{{nope}}', b: 1 }, scope), { b: 1 });
  assert.deepEqual(renderTemplate([{ $each: 'rows', as: 'r', do: '{{$number}}:{{r.k}}' }, 'end'], scope), ['1:x', '2:y', 'end']);
  assert.deepEqual(renderTemplate([{ $if: 'nope', then: 'x' }, { $if: 's', eq: 'wait', then: 'w', else: 'not wait' }], scope), ['not wait']);
  assert.equal(renderTemplate({ $map: 's', cases: { done: 'success' }, default: 'warn' }, scope), 'success');
  assert.equal(renderTemplate({ $map: 'n', cases: {}, default: 'warn' }, scope), 'warn');
  assert.equal(renderTemplate({ $join: ['h', { $each: 'list', do: '- {{item}}' }], sep: '\n' }, scope), 'h\n- a\n- b');
});

test('$each item: true keeps an array per item (Table rows); without it an array do is spread', () => {
  const scope = { rows: [{ a: 1, b: 2 }, { a: 3, b: 4 }] };
  assert.deepEqual(renderTemplate({ $each: 'rows', as: 'r', item: true, do: ['{{r.a}}', '{{r.b}}'] }, scope), [[1, 2], [3, 4]]);
  assert.deepEqual(renderTemplate({ $each: 'rows', as: 'r', do: ['{{r.a}}', '{{r.b}}'] }, scope), [1, 2, 3, 4]);
});

test('slot "optional": children may be left out; boolean props keep their type', () => {
  const def = componentSchema.parse({
    name: 'cq.Box', doc: 'x', slot: 'optional', props: { title: { type: 'string' }, open: { type: 'boolean', optional: true } },
    body: [{ c: 'Card', title: '{{title}}', open: '{{open}}', children: [{ c: 'Prose', text: 'head' }, { $slot: true }] }], example: { title: 't' },
  });
  const r = validatePage({ title: 'x', project: 'cq', body: [{ c: 'cq.Box', title: 'a', open: false }, { c: 'cq.Box', title: 'b', children: [{ c: 'Prose', text: 'k' }] }] }, { components: { 'cq.Box': def } });
  assert.ok(r.ok, r.ok ? '' : r.errors.join('\n'));
  if (!r.ok) return;
  assert.equal(r.page.body[0].open, false);
  assert.equal(r.page.body[0].children!.length, 1);
  assert.equal('open' in r.page.body[1], false);
  assert.equal(r.page.body[1].children!.length, 2);
  assert.match(componentSignature(def), /children\?:Block\[\]/);
});

test('definition errors: prefix of the project, reserved props, enum without values', () => {
  const def = componentSchema.parse({
    name: 'cq.Bad', doc: 'x', props: { hidden: { type: 'string' }, kind: { type: 'enum' }, list: { type: 'array' } },
    body: [{ c: 'Prose', text: 'x' }], example: {},
  });
  const errors = definitionErrors(def, 'other');
  assert.ok(errors.some((e) => e.startsWith('name: must start with "other."')));
  assert.ok(errors.includes('props.hidden: "hidden" is reserved (c, hidden, skin, children)'));
  assert.ok(errors.includes('props.kind.values: enum needs values'));
  assert.ok(errors.includes('props.list.items: array needs an item type'));
  assert.equal(componentSchema.safeParse({ name: 'Decision', doc: 'x', props: {}, body: [{}], example: {} }).success, false);
});

test('signature lists props compactly', () => {
  assert.match(componentSignature(components['cq.Decision']), /^cq\.Decision\{id\?, q, a\?, status\?:done\|wait\|drop, date\?, refs\?:string\[\]\} — /);
  assert.match(componentSignature(components['cq.UiRule']), /children:Block\[\]/);
});

test('validatePage expands instances to catalog blocks (nested in containers, slot, hidden carried over)', () => {
  const r = validatePage({
    title: 'x', project: 'cq',
    body: [
      { c: 'Section', title: 'S', children: [{ c: 'cq.Decision', q: 'Q?', status: 'done', a: 'A' }] },
      { c: 'cq.Milestone', id: 'm', title: 'M', phase: 'Alpha', progress: 10, items: [{ text: 't', done: true }], hidden: true },
      { c: 'cq.UiRule', title: 'R', summary: 's', detail: ['d'], children: [{ c: 'Prose', text: 'inside' }] },
    ],
  }, ctx);
  assert.ok(r.ok, r.ok ? '' : r.errors.join('\n'));
  if (!r.ok) return;
  const [section, milestone, rule] = r.page.body;
  assert.equal(section.children![0].c, 'Card');
  assert.equal(section.children![0].sub, '✅ Đã chốt');
  assert.equal(milestone.c, 'Card');
  assert.equal(milestone.hidden, true);
  assert.equal(publishedBody(r.page.body).length, 2);
  assert.deepEqual(rule.children!.map((n) => n.c), ['Callout', 'Prose', 'Card']);
});

test('errors point at the instance, unknown components explain why', () => {
  const r = validatePage({ title: 'x', project: 'cq', body: [{ c: 'cq.Decision', q: 1 }, { c: 'cq.Nope' }, { c: 'other.Thing' }] }, ctx);
  assert.ok(!r.ok);
  if (r.ok) return;
  assert.equal(r.errors[0], 'body[0].q: Invalid input: expected string, received number');
  assert.match(r.errors[1], /^body\[1\]\.c: unknown component "cq\.Nope" \(project "cq" has cq\.Decision/);
  assert.match(r.errors[2], /the page belongs to project "cq"/);
  const none = validatePage({ title: 'x', body: [{ c: 'cq.Decision', q: 'q' }] });
  assert.ok(!none.ok && /set "project" on the page/.test(none.errors[0]));
});

test('a component that uses itself stops at the depth limit', () => {
  const loop = componentSchema.parse({ name: 'cq.Loop', doc: 'x', props: {}, body: [{ c: 'cq.Loop' }], example: {} });
  const r = validatePage({ title: 'x', project: 'cq', body: [{ c: 'cq.Loop' }] }, { components: { 'cq.Loop': loop } });
  assert.ok(!r.ok && r.errors.some((e) => /nested deeper than 8/.test(e)));
});

test('skins: page and block skins must exist in the theme', () => {
  assert.ok(validatePage({ title: 'x', project: 'cq', skin: 'game', body: [{ c: 'Prose', text: 'x', skin: 'doc' }] }, ctx).ok);
  const r = validatePage({ title: 'x', project: 'cq', skin: 'nope', body: [{ c: 'Prose', text: 'x', skin: 'zzz' }] }, ctx);
  assert.ok(!r.ok);
  if (!r.ok) assert.deepEqual(r.errors, ['skin: unknown skin "nope" (project "cq" has: doc, game)', 'body[0].skin: unknown skin "zzz" (theme skins: doc, game)']);
  assert.ok(!validatePage({ title: 'x', body: [{ c: 'Prose', text: 'x', skin: 'doc' }] }).ok);
});

test('theme: only known tokens with safe values; CSS scoped per skin and color mode', () => {
  assert.equal(themeSchema.safeParse({ skins: { a: { light: { bg: 'red; } body { x' } } } }).success, false);
  assert.equal(themeSchema.safeParse({ skins: { a: { light: { bg: 'url(x)' } } } }).success, false);
  assert.equal(themeSchema.safeParse({ skins: { a: { tokens: { font: 'x</style>' } } } }).success, false);
  assert.equal(themeSchema.safeParse({ skins: { a: { css: 'x' } } }).success, false);
  assert.equal(themeSchema.safeParse({ skins: {} }).success, false);
  assert.deepEqual(themeErrors(themeSchema.parse({ default: 'x', skins: { a: {} } })), ['default: unknown skin "x" (skins: a)']);
  const css = themeCss(theme);
  assert.ok(!/[<>]/.test(css));
  assert.match(css, /:root\[data-theme="dark"\]\[data-skin="game"\],:root\[data-theme="dark"\] \[data-skin="game"\]\{--c-bg:#1c130b/);
  assert.match(css, /@media not \(prefers-color-scheme: dark\)\{:root:not\(\[data-theme="dark"\]\)\[data-skin="doc"\]/);
  assert.match(css, /:root\[data-skin="game"\],\[data-skin="game"\]\{--s-1:3px;[^}]*--font:"Be Vietnam Pro", system-ui, sans-serif;--radius:3px/); // density compact + tokens
});
