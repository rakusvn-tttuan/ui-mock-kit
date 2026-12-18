import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { blockNames, type Node } from '../catalog/index.ts';
import { History, dropSlot, duplicate, errorsByNode, getNode, insert, move, remove, replace, withData, type Spec } from './model.ts';
import { PALETTE, blockInfo, pageInfo, pickSamples, sampleOf, validSample } from './schema.ts';

const P = (text: string) => ({ c: 'Prose', text }) as Node;
const S = (title: string, children: Node[]) => ({ c: 'Section', title, children }) as Node;
const body = (): Node[] => [P('a'), S('s', [P('b'), P('c')]), P('d')];
const texts = (nodes: Node[]): unknown[] => nodes.map((n) => (n.children ? [n.title, texts(n.children)] : n.text));

test('get / insert / remove / replace / duplicate by path, without mutating the input', () => {
  const b = body();
  assert.equal(getNode(b, [1, 1])?.text, 'c');
  const ins = insert(b, [1], 0, P('x'));
  assert.deepEqual(texts(ins.body), ['a', ['s', ['x', 'b', 'c']], 'd']);
  assert.deepEqual(ins.path, [1, 0]);
  assert.deepEqual(texts(remove(b, [1, 0])), ['a', ['s', ['c']], 'd']);
  assert.deepEqual(texts(replace(b, [2], P('z'))), ['a', ['s', ['b', 'c']], 'z']);
  const dup = duplicate(b, [0]);
  assert.deepEqual(texts(dup.body), ['a', 'a', ['s', ['b', 'c']], 'd']);
  assert.deepEqual(dup.path, [1]);
  assert.deepEqual(texts(b), ['a', ['s', ['b', 'c']], 'd']);
});

test('move: same list down / up, into a container, out of it, never into itself', () => {
  const b = body();
  const slot = (path: number[], where: 'before' | 'after' | 'inside', n = 0) => dropSlot(path, where, n);
  let r = move(b, [0], ...Object.values(slot([2], 'after')) as [number[], number]);
  assert.deepEqual(texts(r.body), [['s', ['b', 'c']], 'd', 'a']);
  assert.deepEqual(r.path, [2]);
  r = move(b, [2], ...Object.values(slot([0], 'before')) as [number[], number]);
  assert.deepEqual(texts(r.body), ['d', 'a', ['s', ['b', 'c']]]);
  r = move(b, [0], ...Object.values(slot([1], 'inside', 2)) as [number[], number]);
  assert.deepEqual(texts(r.body), [['s', ['b', 'c', 'a']], 'd']);
  assert.deepEqual(r.path, [0, 2]);
  r = move(b, [1, 1], ...Object.values(slot([2], 'after')) as [number[], number]);
  assert.deepEqual(texts(r.body), ['a', ['s', ['b']], 'd', 'c']);
  r = move(b, [1], [1], 0);
  assert.equal(r.body, b);
});

test('validation errors are grouped by node path', () => {
  const m = errorsByNode(['body[1].children[0].text: Required', 'body[2]: unknown source "x"', 'title: Required']);
  assert.deepEqual(m.get('1.0'), ['text: Required']);
  assert.deepEqual(m.get('2'), ['unknown source "x"']);
  assert.deepEqual(m.get(''), ['title: Required']);
});

test('history: undo / redo', () => {
  const h = new History<number>();
  h.push(1); h.push(2);
  assert.equal(h.undo(3), 2);
  assert.equal(h.undo(2), 1);
  assert.equal(h.redo(1), 2);
  assert.equal(h.canRedo, true);
  h.push(5);
  assert.equal(h.canRedo, false);
});

test('withData adds only the sources a spec lacks', () => {
  const spec: Spec = { title: 't', body: [], data: { a: [{ n: 1 }] } };
  assert.deepEqual(withData(spec, { a: [], b: [{ n: 2 }] }).data, { a: [{ n: 1 }], b: [{ n: 2 }] });
  assert.equal(withData(spec, undefined), spec);
});

test('every catalog block has schema info and a sample that validates on its own', () => {
  const info = blockInfo();
  assert.deepEqual(info.map((b) => b.name), PALETTE);
  assert.ok(info.find((b) => b.name === 'Section')?.container);
  assert.equal(info.find((b) => b.name === 'DataTable')?.group, 'data');
  // the inspector form edits DataTable's view props (sort, sortBy, columns, hiddenCols, remember) from its schema
  const dt = info.find((b) => b.name === 'DataTable')?.schema.properties ?? {};
  assert.deepEqual(['sort', 'sortBy', 'columns', 'hiddenCols', 'remember'].map((k) => dt[k]?.type), ['boolean', 'array', 'boolean', 'array', 'string']);
  // Section icon = select (enum), color = text field (palette name or hex)
  const sec = info.find((b) => b.name === 'Section')?.schema.properties ?? {};
  assert.ok(sec.icon?.enum?.includes('brain') && sec.color?.type === 'string');
  assert.ok(!('body' in (pageInfo().properties ?? {})));
  // Samples harvested from the repo's own specs (as the /builder page does), schema fallback for the rest.
  const root = join(import.meta.dirname, '..', '..');
  const specs = [
    ...readdirSync(join(root, 'templates')).map((f) => join(root, 'templates', f)),
    ...readdirSync(join(root, 'skills'), { withFileTypes: true }).filter((d) => d.isDirectory())
      .flatMap((d) => readdirSync(join(root, 'skills', d.name)).filter((f) => f.endsWith('.json')).map((f) => join(root, 'skills', d.name, f))),
  ].map((f) => JSON.parse(readFileSync(f, 'utf8')));
  const samples = pickSamples(specs, (spec, source) => {
    const ref = (spec as { data?: Record<string, unknown> }).data?.[source];
    return Array.isArray(ref) ? ref : undefined;
  });
  const invalid = PALETTE.filter((n) => !validSample(samples[n]));
  assert.deepEqual(invalid, [], `samples that do not validate: ${invalid.join(', ')}`);
  assert.deepEqual(sampleOf({ type: 'object', properties: { title: { type: 'string' }, x: { type: 'string' } }, required: ['title'] }), { title: 'Tiêu đề' });
});

test('withAssetBase: relative image names point into the page folder, others untouched', async () => {
  const { withAssetBase } = await import('./model.ts');
  const body = [
    { c: 'Section', id: 's', title: 'S', children: [{ c: 'Gallery', items: [{ src: 'a.png' }, { src: '/x/b.png' }, { src: 'data:image/png;base64,xx' }] }] },
    { c: 'Steps', items: [{ title: 't' }, { title: 'u', src: 'https://h/c.png' }, { title: 'v', src: 'd.png' }] },
  ];
  const out = withAssetBase(body as never, '/tasks/P/');
  assert.deepEqual((out[0].children as { items: { src: string }[] }[])[0].items.map((i) => i.src), ['/tasks/P/a.png', '/x/b.png', 'data:image/png;base64,xx']);
  assert.deepEqual((out[1].items as { src?: string }[]).map((i) => i.src), [undefined, 'https://h/c.png', '/tasks/P/d.png']);
  assert.equal((body[0].children[0].items[0] as { src: string }).src, 'a.png');
});
