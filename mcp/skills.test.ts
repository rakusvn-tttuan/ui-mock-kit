import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readLessonProject, storyCast } from './skills.ts';

function project(): string {
  const dir = mkdtempSync(join(tmpdir(), 'lesson-project-'));
  const file = (path: string, text: string) => {
    mkdirSync(join(dir, path, '..'), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  file('package.json', '{ "name": "demo-viz" }');
  file('src/app/curriculum.ts', `export interface Track { title: string }
export const CURRICULUM = [
  { title: 'A', goal: 'g', lessons: [{ id: '0.1', title: 'one', deps: [] }, { id: 'A1', title: 'two', deps: ['0.1'] }] },
];`);
  file('src/lessons/registry.ts', `import { lesson as f01 } from './f01-one';
import { lesson as a1 } from './a1-two';
const ALL = {
  '0.1': f01,
  A1: a1,
};`);
  file('src/lessons/f01-one/index.ts', 'export const lesson: LessonModule = { id: "0.1" };');
  file('src/lessons/a1-two/index.ts', 'export const lesson: LessonModule | null = null;');
  return dir;
}

test('reads tracks from the curriculum and readiness from the registry', async () => {
  const dir = project();
  try {
    const { name, html, tracks } = await readLessonProject(dir);
    assert.equal(name, 'demo-viz');
    assert.equal(html, join(dir, 'out', 'demo-viz.html'));
    assert.deepEqual(tracks, [{
      title: 'A',
      goal: 'g',
      lessons: [
        { id: '0.1', title: 'one', deps: [], ready: true },
        { id: 'A1', title: 'two', deps: ['0.1'], ready: false },
      ],
    }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('story cast = bold names opening the rows of the Nhân vật table only', () => {
  const md = '# S\n\n## Nhân vật\n\n| Tên | Vai |\n|---|---|\n| **Trần Tuấn** | chính |\n| **Lâm Nguyệt** | phụ |\n\nNhắc tới: **Đoàn Thất**.\n\n## Nơi chốn\n\n| **Thư Phòng** | x |\n';
  assert.deepEqual([...storyCast(md)], ['Trần Tuấn', 'Lâm Nguyệt']);
  assert.deepEqual([...storyCast('# no table')], []);
});
