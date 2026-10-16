import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractAssets, outline } from './html.ts';

const png = Buffer.from('fake-png').toString('base64');
const html = `<html><head><style>.a{}</style></head><body>
  <script>alert(1)</script>
  <figure><button type="button" data-zoom aria-label="x"><img src="data:image/png;base64,${png}" alt="A"></button>
  <figcaption>Cap</figcaption></figure>
  <img src="data:image/jpeg;base64,${png}" alt="B">
</body></html>`;

test('outline strips noise and names images in order', () => {
  const out = outline(html);
  assert.ok(!out.includes('base64') && !out.includes('<style') && !out.includes('alert'));
  assert.ok(out.includes('src="img-01.png"') && out.includes('src="img-02.jpg"'));
  assert.ok(out.includes('<figcaption>Cap</figcaption>'));
});

test('extractAssets decodes data URIs with matching names', () => {
  const assets = extractAssets(html);
  assert.deepEqual(assets.map((a) => a.name), ['img-01.png', 'img-02.jpg']);
  assert.equal(assets[0].bytes.toString(), 'fake-png');
});
