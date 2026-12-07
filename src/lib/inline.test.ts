import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inline } from './inline.ts';

test('code, bold, links, line breaks', () => {
  assert.equal(
    inline('Gọi `updateChosen()` **ngay**, xem [BUG-01](#bug-01)\nxong'),
    'Gọi <code>updateChosen()</code> <b>ngay</b>, xem <a href="#bug-01">BUG-01</a><br>xong',
  );
});

test('escapes HTML, including inside code', () => {
  assert.equal(inline('<script>x</script> `<?php ?>`'), '&lt;script&gt;x&lt;/script&gt; <code>&lt;?php ?&gt;</code>');
});

test('markup inside code is left alone; unsafe links are not linked', () => {
  assert.equal(inline('`**a**`'), '<code>**a**</code>');
  assert.equal(inline('[x](javascript:alert(1))'), '[x](javascript:alert(1))');
});

test('site-relative links (another page of the site) are linked; protocol-relative ones are not', () => {
  assert.equal(inline('[2.3](/skills/debugging/2-3/)'), '<a href="/skills/debugging/2-3/">2.3</a>');
  assert.equal(inline('[x](//evil.example)'), '[x](//evil.example)');
});

test('more link forms: anchors with diacritics, ?query, ./ and ../ relative, page:<id>#anchor', () => {
  assert.equal(inline('[a](#mục-tiêu)'), '<a href="#mục-tiêu">a</a>');
  assert.equal(inline('[q](?tab=2&x=1#k)'), '<a href="?tab=2&amp;x=1#k">q</a>');
  assert.equal(inline('[r](./x/y.html#a) [u](../other/)'), '<a href="./x/y.html#a">r</a> <a href="../other/">u</a>');
  assert.equal(inline('[p](page:F-1#quyết-định) [p2](page:F-1)'), '<a href="../F-1/#quyết-định">p</a> <a href="../F-1/">p2</a>');
  assert.equal(inline('[x](page:../../etc)'), '[x](page:../../etc)');
  assert.equal(inline('[x](#a" onclick="y)'), '[x](#a&quot; onclick=&quot;y)');
});

test('inline badges: [[text|tone]], [[text]] neutral, unknown tone left as text, escaped', () => {
  assert.equal(inline('[[đã chốt|success]] [[chờ]]'), '<span class="mk-badge success">đã chốt</span> <span class="mk-badge neutral">chờ</span>');
  assert.equal(inline('[[x|evil]]'), '[[x|evil]]');
  assert.equal(inline('[[<b>|warn]]'), '<span class="mk-badge warn">&lt;b&gt;</span>');
});
