import { test } from 'node:test';
import assert from 'node:assert/strict';
import { purgeCss, purgePage, scopedTokens } from './purge-css.ts';

const found = new Set(['s-aaa', 'data-astro-cid-x1']);

test('drops selectors of components absent from the page, keeps plain and runtime classes', () => {
  assert.equal(purgeCss('.a.s-aaa{x:1}.b.s-zzz{x:2}', found), '.a.s-aaa{x:1}');
  assert.equal(purgeCss('.locked .open.s-aaa,.q.s-zzz{x:1}', found), '.locked .open.s-aaa{x:1}');
  assert.equal(purgeCss('p{x:1}#id{y:2}:root{--c:1}.anything{z:3}', found), 'p{x:1}#id{y:2}:root{--c:1}.anything{z:3}');
  assert.equal(purgeCss('h1[data-astro-cid-x1]{a:1}h2[data-astro-cid-y2]{b:2}', found), 'h1[data-astro-cid-x1]{a:1}');
});

test('the artifact frame CSS stays only on frame pages; :not() does not decide', () => {
  assert.equal(purgeCss('.al-nav{a:1}.a:not(.s-zzz){b:2}', found), '.a:not(.s-zzz){b:2}');
  assert.equal(purgeCss('.al-nav{a:1}', new Set(['al-frame'])), '.al-nav{a:1}');
});

test('recurses into @media and drops empty groups; keeps other at-rules and strings with braces', () => {
  assert.equal(purgeCss('@media (max-width:5px){.x.s-zzz{x:1}}@media print{.a.s-aaa{x:1}.b.s-zzz{y:2}}', found), '@media print{.a.s-aaa{x:1}}');
  assert.equal(purgeCss('@keyframes k{from{a:1}to{a:2}}@font-face{font-family:x}', found), '@keyframes k{from{a:1}to{a:2}}@font-face{font-family:x}');
  assert.equal(purgeCss('.a.s-aaa::after{content:"}{"}.s-zzz{x:1}', found), '.a.s-aaa::after{content:"}{"}');
});

test('tokens come from the markup, not from the CSS itself', () => {
  const t = scopedTokens('<main class="al-main"><p class="x s-aaa"></p><h1 data-astro-cid-x1></h1></main>');
  assert.ok(t.has('s-aaa') && t.has('data-astro-cid-x1') && t.has('al-frame'));
  assert.equal(purgePage('<style>.x.s-aaa{a:1}.y.s-bbb{b:2}</style><p class="x s-aaa"></p>'), '<style>.x.s-aaa{a:1}</style><p class="x s-aaa"></p>');
});
