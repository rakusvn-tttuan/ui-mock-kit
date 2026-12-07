import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstImage, wireframe } from './thumb.ts';

test('firstImage: first Gallery / Steps image, depth first, hidden blocks skipped', () => {
  const body = [
    { c: 'Section', id: 'a', title: 'A', children: [{ c: 'Gallery', hidden: true, items: [{ src: 'hidden.png' }] }] },
    { c: 'Section', id: 'b', title: 'B', children: [{ c: 'Card', title: 'x', children: [{ c: 'Steps', items: [{ title: 's' }, { title: 't', src: 'step-02.png' }] }] }] },
    { c: 'Gallery', items: [{ src: 'later.png' }] },
  ];
  assert.equal(firstImage(body), 'step-02.png');
  assert.equal(firstImage([{ c: 'Prose', text: 'x' }]), undefined);
  assert.equal(firstImage(undefined), undefined);
});

test('wireframe: an SVG with the title bar, tabs for a tabbed report, shapes per block, in the viewBox', () => {
  const svg = wireframe({
    title: 'T', layout: { main: 'tabs' },
    body: [
      { c: 'Section', id: 'a', title: 'A', children: [
        { c: 'Callout', tone: 'danger', text: 'x' },
        { c: 'Table', cols: ['a', 'b'], rows: [['1', '2']] },
        { c: 'Code', code: 'a\nb' },
        { c: 'Prose', text: 'hidden', hidden: true },
      ] },
      { c: 'Section', id: 'b', title: 'B', children: [{ c: 'Prose', text: 'y' }] },
    ],
  });
  assert.match(svg, /^<svg viewBox="0 0 320 200"/);
  for (const cls of ['wf-title', 'wf-tab-on', 'wf-tab', 'wf-tone-danger', 'wf-th', 'wf-code']) assert.ok(svg.includes(`class="${cls}"`), cls);
  for (const [, y] of svg.matchAll(/ y="([\d.]+)"/g)) assert.ok(Number(y) < 260, y);
  assert.match(wireframe({ body: 'not an array' }), /wf-title/);
});
