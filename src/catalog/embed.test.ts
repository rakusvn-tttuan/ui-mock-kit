import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePage } from './page.ts';
import { embedAllowed } from './index.ts';

test('Embed: only allowlisted https pages', () => {
  assert.equal(embedAllowed('https://www.google.com/maps?q=10.2,103.9&output=embed'), true);
  assert.equal(embedAllowed('https://www.openstreetmap.org/export/embed.html?bbox=1,2,3,4'), true);
  assert.equal(embedAllowed('https://evil.com/?https://www.google.com/maps'), false);
  assert.equal(embedAllowed('https://www.google.com.evil.com/maps'), false);
  assert.equal(embedAllowed('javascript:alert(1)'), false);
  assert.ok(validatePage({ title: 't', body: [{ c: 'Embed', src: 'https://www.google.com/maps?q=a&output=embed', title: 'map' }] }).ok);
  assert.ok(!validatePage({ title: 't', body: [{ c: 'Embed', src: 'https://example.com/', title: 'x' }] }).ok);
});
