// File access for skills: manifests in skills/<id>.json, built apps in public/skills/<id>/,
// and reading a lesson project (ml-viz / test-viz layout) to import it. Shared by the scripts.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hasPassMark, lessonSlug, lessonsOf, speakersOf, validateSkill, type SkillSpec, type SkillValidation } from '../src/catalog/index.ts';
import { checkTask, ROOT } from './repo.ts';

export const SKILLS = join(ROOT, 'skills');
const APPS = join(ROOT, 'public', 'skills');
const ID = /^[a-z0-9][a-z0-9-]*$/;

function checkId(id: string): string {
  if (!ID.test(id)) throw new Error(`invalid skill id "${id}" (use lowercase letters, digits and -)`);
  return id;
}

export async function listSkills(): Promise<string[]> {
  const files = await readdir(SKILLS).catch(() => []);
  return files.filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
}

export async function readSkill(id: string): Promise<unknown> {
  return JSON.parse(await readFile(join(SKILLS, `${checkId(id)}.json`), 'utf8'));
}

/**
 * Manifest validation, plus: the app file (if any) exists, every lesson page spec skills/<id>/<slug>.json
 * passes the catalog, a ready lesson without a page spec has an app to fall back on, and in a gated skill every
 * ready lesson page has a Quiz with a pass mark (otherwise the lessons after it could never open). A skill with a
 * story bible (skills/<id>/STORY.md) may only give Dialogue lines to the characters listed in it.
 */
export async function checkSkill(spec: unknown, id: string): Promise<SkillValidation> {
  const result = validateSkill(spec);
  if (!result.ok) return result;
  const { app, gated } = result.skill;
  const errors: string[] = [];
  const storyFile = join(SKILLS, checkId(id), 'STORY.md');
  const cast = existsSync(storyFile) ? storyCast(await readFile(storyFile, 'utf8')) : null;
  if (app && !existsSync(join(APPS, checkId(id), app))) errors.push(`app: "public/skills/${id}/${app}" not found`);
  if (app && gated) errors.push('gated: lessons of a prebuilt app cannot be passed (use page-spec lessons)');
  for (const lesson of lessonsOf(result.skill)) {
    const file = join(SKILLS, checkId(id), `${lessonSlug(lesson.id)}.json`);
    if (!existsSync(file)) {
      if (!app && lesson.ready) errors.push(`lesson ${lesson.id}: skills/${id}/${lessonSlug(lesson.id)}.json not found (skill has no app)`);
      continue;
    }
    const page = checkTask(JSON.parse(await readFile(file, 'utf8')));
    if (!page.ok) errors.push(...page.errors.map((e) => `skills/${id}/${lessonSlug(lesson.id)}.json ${e}`));
    else if (gated && lesson.ready && !hasPassMark(page.page.body)) {
      errors.push(`skills/${id}/${lessonSlug(lesson.id)}.json: gated skill needs a Quiz with "pass" on every ready lesson`);
    }
    if (page.ok && cast) {
      for (const who of speakersOf(page.page.body).filter((w) => !cast.has(w))) {
        errors.push(`skills/${id}/${lessonSlug(lesson.id)}.json: Dialogue speaker "${who}" is not in skills/${id}/STORY.md (add them to its Nhân vật table)`);
      }
    }
  }
  return errors.length ? { ok: false, errors } : result;
}

/** Characters of a story bible: the bold names opening the rows of its "## Nhân vật" table. */
export function storyCast(markdown: string): Set<string> {
  const section = markdown.split(/^## /m).find((s) => s.startsWith('Nhân vật')) ?? '';
  return new Set([...section.matchAll(/^\|\s*\*\*(.+?)\*\*/gm)].map((m) => m[1].trim()));
}

export async function writeSkill(id: string, spec: SkillSpec): Promise<void> {
  await mkdir(SKILLS, { recursive: true });
  await writeFile(join(SKILLS, `${checkId(id)}.json`), `${JSON.stringify(spec, null, 2)}\n`);
}

export async function copyApp(id: string, from: string, name = 'app.html'): Promise<string> {
  const dir = join(APPS, checkId(id));
  await mkdir(dir, { recursive: true });
  await copyFile(from, join(dir, name));
  return join(dir, name);
}

type Curriculum = { title: string; goal?: string; lessons: { id: string; title: string; deps?: string[] }[] }[];

/**
 * Reads a lesson project laid out like ml-viz / test-viz:
 *   src/app/curriculum.ts   export const CURRICULUM: Track[]  (tracks → lessons, in learning order)
 *   src/lessons/registry.ts '<id>': <name>, with `import { lesson as <name> } from './<folder>'`
 *   src/lessons/<folder>/index.ts  `lesson = null` while the lesson is not built yet
 *   out/<package name>.html  the single-file build (`npm run build`)
 */
export async function readLessonProject(dir: string): Promise<{ name: string; html: string; tracks: SkillSpec['tracks'] }> {
  const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8')) as { name: string };
  const { CURRICULUM } = (await import(pathToFileURL(join(dir, 'src', 'app', 'curriculum.ts')).href)) as { CURRICULUM: Curriculum };
  const ready = await readyLessons(dir);
  const tracks = CURRICULUM.map((t) => ({
    title: t.title,
    ...(t.goal ? { goal: t.goal } : {}),
    lessons: t.lessons.map((l) => ({ id: l.id, title: l.title, deps: l.deps ?? [], ready: ready ? ready.has(l.id) : true })),
  }));
  return { name: pkg.name, html: join(dir, 'out', `${pkg.name}.html`), tracks };
}

/** Lesson ids registered with a real lesson; `null` when the project has no registry to read. */
async function readyLessons(dir: string): Promise<Set<string> | null> {
  const registry = await readFile(join(dir, 'src', 'lessons', 'registry.ts'), 'utf8').catch(() => null);
  if (registry === null) return null;
  const folderOf = new Map([...registry.matchAll(/import\s*\{\s*lesson as (\w+)\s*\}\s*from\s*'\.\/([\w-]+)'/g)].map((m) => [m[1], m[2]]));
  const ready = new Set<string>();
  for (const [, , id, name] of registry.matchAll(/^\s*(['"]?)([\w.]+)\1:\s*(\w+),?\s*$/gm)) {
    const folder = folderOf.get(name);
    if (!folder) continue;
    const index = await readFile(join(dir, 'src', 'lessons', folder, 'index.ts'), 'utf8').catch(() => '');
    if (index && !/lesson\s*:\s*LessonModule\s*\|\s*null\s*=\s*null/.test(index)) ready.add(id);
  }
  return ready;
}
