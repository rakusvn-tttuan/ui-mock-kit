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
