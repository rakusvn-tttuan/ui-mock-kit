import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lessonSlug, lessonsOf, validateSkill } from './index.ts';

const skill = (lessons: unknown[]) => ({ title: 'S', tracks: [{ title: 'T', lessons }] });

test('valid skill passes, defaults filled in', () => {
  const r = validateSkill(skill([{ id: 'A1', title: 'x' }, { id: 'A2', title: 'y', deps: ['A1'] }]));
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.ok && r.skill.app, undefined);
  assert.deepEqual(r.ok && lessonsOf(r.skill).map((l) => [l.id, l.ready, l.track]), [['A1', true, 0], ['A2', true, 0]]);
});

test('duplicate ids, unknown deps and clashing slugs are path-based errors', () => {
  const r = validateSkill(skill([
    { id: 'A1', title: 'x' },
    { id: 'A1', title: 'y' },
    { id: '0.1', title: 'z', deps: ['Z9'] },
    { id: '0-1', title: 'w' },
  ]));
  assert.ok(!r.ok);
  assert.ok(!r.ok && r.errors.some((e) => e.startsWith('tracks[0].lessons[1].id: duplicate')), JSON.stringify(r));
  assert.ok(!r.ok && r.errors.some((e) => e.startsWith('tracks[0].lessons[2].deps[0]: unknown lesson "Z9"')));
  assert.ok(!r.ok && r.errors.some((e) => e.startsWith('tracks[0].lessons[3].id') && e.includes('/0-1/')));
});

test('unknown props and empty tracks are rejected', () => {
  assert.equal(validateSkill({ ...skill([{ id: 'A1', title: 'x' }]), color: 'red' }).ok, false);
  assert.equal(validateSkill({ title: 'S', tracks: [{ title: 'T', lessons: [] }] }).ok, false);
});

test('gated is an optional flag', () => {
  assert.ok(validateSkill({ ...skill([{ id: 'A1', title: 'x' }]), gated: true }).ok);
  assert.equal(validateSkill({ ...skill([{ id: 'A1', title: 'x' }]), gated: 'yes' }).ok, false);
});

test('lesson slugs are URL-safe', () => {
  assert.equal(lessonSlug('0.1'), '0-1');
  assert.equal(lessonSlug('A3'), 'A3');
});

test('every skills/*.json is valid', () => {
  const dir = join(import.meta.dirname, '../../skills');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const r = validateSkill(JSON.parse(readFileSync(join(dir, file), 'utf8')));
    assert.ok(r.ok, `${file}: ${JSON.stringify(r)}`);
  }
});
