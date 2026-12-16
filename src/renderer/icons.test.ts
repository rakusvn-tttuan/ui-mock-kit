import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SECTION_COLORS, SECTION_ICONS } from '../catalog/blocks.ts';
import { ICONS, ICON_ALIASES, PALETTE, colorValue, iconSvg } from '../lib/icons.ts';

test('icons: the catalog names and the SVG set agree (names + synonyms), every icon is decorative SVG', () => {
  assert.deepEqual([...SECTION_ICONS].sort(), [...Object.keys(ICONS), ...Object.keys(ICON_ALIASES)].sort());
  for (const target of Object.values(ICON_ALIASES)) assert.ok(ICONS[target], target);
  for (const name of SECTION_ICONS) {
    const svg = iconSvg(name);
    assert.match(svg, /^<svg class="mk-ico" viewBox="0 0 24 24"[^>]* aria-hidden="true" focusable="false">.+<\/svg>$/, name);
    assert.ok(!/#[0-9a-f]{3,6}|rgb\(/i.test(svg), `${name}: colours come from currentColor only`);
  }
  assert.equal(iconSvg('memory'), iconSvg('brain'));
  assert.equal(iconSvg('nope'), '');
  assert.equal(iconSvg(undefined), '');
});

test('icons: colour names map to palette tokens, hex passes, anything else is dropped', () => {
  assert.deepEqual([...SECTION_COLORS], [...PALETTE]);
  assert.equal(colorValue('violet'), 'var(--c-pal-violet)');
  assert.equal(colorValue('#0A8'), '#0A8');
  assert.equal(colorValue('#00aa88'), '#00aa88');
  assert.equal(colorValue('red;background:url(x)'), undefined);
  assert.equal(colorValue('#00aa8'), undefined);
  assert.equal(colorValue(undefined), undefined);
});
