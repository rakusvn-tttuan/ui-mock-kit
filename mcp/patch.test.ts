import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPatch } from './patch.ts';

const doc = { body: [{ c: 'Callout', text: 'a' }, { c: 'Callout', text: 'b' }] };

test('replace / add / remove', () => {
  const out = applyPatch(doc, [
    { op: 'replace', path: '/body/0/text', value: 'A' },
    { op: 'add', path: '/body/-', value: { c: 'Callout', text: 'c' } },
    { op: 'remove', path: '/body/1' },
  ]);
  assert.deepEqual(out.body.map((n) => n.text), ['A', 'c']);
  assert.equal(doc.body[0].text, 'a', 'input is not mutated');
});

test('bad paths throw a short error', () => {
  assert.throws(() => applyPatch(doc, [{ op: 'replace', path: '/body/9', value: 1 }]), /index out of range/);
  assert.throws(() => applyPatch(doc, [{ op: 'remove', path: '/nope/x' }]), /"nope" not found/);
});
