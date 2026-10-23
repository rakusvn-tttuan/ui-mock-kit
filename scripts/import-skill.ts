// Imports a lesson project (ml-viz / test-viz layout) as a skill: copies its single-file build to
// public/skills/<id>/app.html and writes skills/<id>.json from its curriculum.
// Usage: node scripts/import-skill.ts <project dir> --id <skill id> [--title "…"] [--summary "…"] [--build]
//   --build   run `npm run build` in the project first (otherwise out/<package name>.html must exist)
// Re-importing keeps the title and summary already in skills/<id>.json unless new ones are given.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { checkSkill, copyApp, listSkills, readLessonProject, readSkill, writeSkill } from '../mcp/skills.ts';
import { ROOT } from '../mcp/repo.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { id: { type: 'string' }, title: { type: 'string' }, summary: { type: 'string' }, build: { type: 'boolean' } },
});
const [dir] = positionals;
if (!dir || !values.id) {
  console.error('Usage: node scripts/import-skill.ts <project dir> --id <skill id> [--title "…"] [--summary "…"] [--build]');
  process.exit(1);
}
const project = resolve(dir);
const id = values.id;

if (values.build) execSync('npm run build', { cwd: project, stdio: 'inherit' });
const { name, html, tracks } = await readLessonProject(project);
if (!existsSync(html)) {
  console.error(`${relative(process.cwd(), html)} not found: build the project first (or pass --build)`);
  process.exit(1);
}

const old = (await listSkills()).includes(id) ? ((await readSkill(id)) as { title?: string; summary?: string }) : {};
const title = values.title ?? old.title ?? name;
const summary = values.summary ?? old.summary;
const spec = {
  title,
  ...(summary ? { summary } : {}),
  app: 'app.html',
  source: relative(ROOT, project).replaceAll('\\', '/'),
  importedAt: new Date().toISOString().slice(0, 10),
  tracks,
};

await copyApp(id, html);
const result = await checkSkill(spec, id);
if (!result.ok) {
  console.error(`✗ skills/${id}.json\n  ${result.errors.join('\n  ')}`);
  process.exit(1);
}
await writeSkill(id, result.skill);
const lessons = tracks.flatMap((t) => t.lessons);
const soon = lessons.filter((l) => !l.ready).length;
console.log(`✓ skills/${id}.json: ${tracks.length} tracks, ${lessons.length} lessons${soon ? ` (${soon} chưa có)` : ''}; app → public/skills/${id}/app.html`);
