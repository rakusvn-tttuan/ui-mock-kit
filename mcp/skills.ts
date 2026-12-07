// File access for skills: manifests in skills/<id>.json, built apps in public/skills/<id>/,
// and reading a lesson project (ml-viz / test-viz layout) to import it. Shared by the scripts.
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { hasPassMark, lessonSlug, lessonsOf, speakersOf, validateSkill, type SkillSpec, type SkillValidation } from '../src/catalog/index.ts';
import { ConflictError, SKILL_FILE, ordered, type PageDoc, type PageStore, type PutOptions, type SkillDoc, type SkillMeta } from '../db/index.ts';
import { manifestSlugs } from '../db/file.ts';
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
  const doc = await readSkillDoc(id).catch(() => ({ manifest: {}, lessons: {} }) as SkillDoc);
  return checkSkillDoc(id, { ...doc, manifest: spec as PageDoc }, (file) => existsSync(join(APPS, checkId(id), file)));
}

/**
 * Same rules on a skill as the page store holds it (manifest + lesson pages + story), wherever it lives.
 * `hasApp(file)` tells whether the prebuilt app file exists (public/skills/<id>/ or the store's skill files).
 */
export function checkSkillDoc(id: string, doc: SkillDoc, hasApp: (file: string) => boolean): SkillValidation {
  const result = validateSkill(doc.manifest);
  if (!result.ok) return result;
  const { app, gated } = result.skill;
  const errors: string[] = [];
  const cast = doc.story !== undefined ? storyCast(doc.story) : null;
  if (app && !hasApp(app)) errors.push(`app: "public/skills/${id}/${app}" not found`);
  if (app && gated) errors.push('gated: lessons of a prebuilt app cannot be passed (use page-spec lessons)');
  for (const lesson of lessonsOf(result.skill)) {
    const slug = lessonSlug(lesson.id);
    const spec = doc.lessons[slug];
    if (spec === undefined) {
      if (!app && lesson.ready) errors.push(`lesson ${lesson.id}: skills/${id}/${slug}.json not found (skill has no app)`);
      continue;
    }
    const page = checkTask(spec);
    if (!page.ok) errors.push(...page.errors.map((e) => `skills/${id}/${slug}.json ${e}`));
    else if (gated && lesson.ready && !hasPassMark(page.page.body)) {
      errors.push(`skills/${id}/${slug}.json: gated skill needs a Quiz with "pass" on every ready lesson`);
    }
    if (page.ok && cast) {
      for (const who of speakersOf(page.page.body).filter((w) => !cast.has(w))) {
        errors.push(`skills/${id}/${slug}.json: Dialogue speaker "${who}" is not in skills/${id}/STORY.md (add them to its Nhân vật table)`);
      }
    }
  }
  return errors.length ? { ok: false, errors } : result;
}

/** A skill from the repo files: skills/<id>.json, skills/<id>/<slug>.json (learning order), skills/<id>/STORY.md. */
export async function readSkillDoc(id: string): Promise<SkillDoc> {
  const manifest = (await readSkill(id)) as PageDoc;
  const dir = join(SKILLS, checkId(id));
  const present = new Set((await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)));
  const order = [...new Set([...manifestSlugs(manifest).filter((s) => present.has(s)), ...[...present].sort()])];
  const lessons: Record<string, PageDoc> = {};
  for (const slug of order) lessons[slug] = JSON.parse(await readFile(join(dir, `${slug}.json`), 'utf8')) as PageDoc;
  const story = await readFile(join(dir, 'STORY.md'), 'utf8').catch(() => undefined);
  return { manifest, lessons, ...(story !== undefined ? { story } : {}) };
}

/** Files of a skill's prebuilt app in public/skills/<id>/. */
export async function readSkillApp(id: string): Promise<{ file: string; bytes: Uint8Array }[]> {
  const dir = join(APPS, checkId(id));
  const files = (await readdir(dir).catch(() => [] as string[])).filter((f) => SKILL_FILE.test(f)).sort();
  return Promise.all(files.map(async (file) => ({ file, bytes: new Uint8Array(await readFile(join(dir, file))) })));
}

export type SkillSaveResult = { ok: true; skill: SkillMeta } | { ok: false; errors: string[]; conflict?: number };

/** Validate (same rules as `npm run check`) and store a whole skill; SQL drivers get tasks/mock refs inlined. */
export async function saveSkill(store: PageStore, id: string, doc: SkillDoc, opts: PutOptions = {}): Promise<SkillSaveResult> {
  try { checkId(id); } catch (e) { return { ok: false, errors: [(e as Error).message] }; }
  if (!doc || typeof doc !== 'object' || !doc.manifest || !doc.lessons || typeof doc.lessons !== 'object') {
    return { ok: false, errors: ['skill must be { manifest, lessons: { <slug>: spec }, story? }'] };
  }
  const files = new Set((await store.skillFiles(id)).map((f) => f.file));
  const result = checkSkillDoc(id, doc, (file) => files.has(file) || existsSync(join(APPS, id, file)));
  if (!result.ok) return result;
  const lessons = structuredClone(doc.lessons);
  if (store.driver !== 'file') for (const spec of Object.values(lessons)) await inlineMockRefs(spec);
  try {
    return { ok: true, skill: await store.putSkill(id, { ...doc, lessons }, opts) };
  } catch (e) {
    if (e instanceof ConflictError) return { ok: false, errors: [e.message], conflict: e.current };
    return { ok: false, errors: [(e as Error).message] };
  }
}

/** Replace one lesson page of a stored skill (the skill's version is the lock). */
export async function saveLesson(store: PageStore, id: string, slug: string, spec: unknown, opts: PutOptions = {}): Promise<SkillSaveResult> {
  const current = await store.getSkill(id);
  if (!current) return { ok: false, errors: [`skill "${id}" not found`] };
  const manifest = validateSkill(current.skill.manifest);
  if (!manifest.ok || !lessonsOf(manifest.skill).some((l) => lessonSlug(l.id) === slug))return { ok: false, errors: [`lesson "${slug}" is not in skill "${id}" (add it to the manifest tracks first)`] };
  const lessons = { ...current.skill.lessons, [slug]: spec as PageDoc };
  return saveSkill(store, id, { ...current.skill, lessons }, { expectVersion: current.version, ...opts });
}

async function inlineMockRefs(spec: PageDoc): Promise<void> {
  if (!spec.data || typeof spec.data !== 'object') return;
  const data = spec.data as Record<string, unknown>;
  for (const [name, ref] of Object.entries(data)) {
    if (typeof ref === 'string') data[name] = JSON.parse(await readFile(join(ROOT, 'tasks', 'mock', ref), 'utf8'));
  }
}

/**
 * Repo skills → store (skills/*.json + lessons + STORY.md + public/skills/<id>/ app files).
 * `onlyEmpty` (seed): do nothing when the store already holds a skill. Returns how many skills were imported.
 */
export async function importSkills(store: PageStore, ids?: string[], log: (line: string) => void = console.log, onlyEmpty = false): Promise<number> {
  if (store.driver === 'file') return 0;
  if (onlyEmpty && (await store.listSkills()).length > 0) return 0;
  let count = 0;
  for (const id of ids ?? await listSkills()) {
    for (const f of await readSkillApp(id)) await store.putSkillFile(id, f.file, f.bytes);
    const r = await saveSkill(store, id, await readSkillDoc(id), { note: 'import from skills/' });
    if (!r.ok) { log(`✗ skill ${id}: ${r.errors.join('; ')}`); continue; }
    count++;
    log(`✓ skill ${id} v${r.skill.version} (${r.skill.lessons} lesson pages)`);
  }
  return count;
}

/** Store skills → repo layout under `root` (default the repo): manifest, lessons, STORY.md, app files. */
export async function exportSkills(store: PageStore, ids?: string[], root = ROOT, log: (line: string) => void = console.log): Promise<number> {
  let count = 0;
  for (const id of ids ?? (await store.listSkills()).map((s) => s.id)) {
    const stored = await store.getSkill(id);
    if (!stored) { log(`✗ skill ${id} not found`); continue; }
    const dir = join(root, 'skills', id);
    await mkdir(dir, { recursive: true });
    await writeFile(join(root, 'skills', `${id}.json`), `${JSON.stringify(stored.skill.manifest, null, 2)}\n`);
    for (const [slug, spec] of Object.entries(stored.skill.lessons)) {
      await writeFile(join(dir, `${slug}.json`), `${JSON.stringify(ordered(spec), null, 2)}\n`);
    }
    if (stored.skill.story !== undefined) await writeFile(join(dir, 'STORY.md'), stored.skill.story);
    for (const f of await store.skillFiles(id)) {
      const bytes = await store.getSkillFile(id, f.file);
      if (!bytes) continue;
      await mkdir(join(root, 'public', 'skills', id), { recursive: true });
      await writeFile(join(root, 'public', 'skills', id, f.file), bytes);
    }
    count++;
    log(`✓ skill ${id} → ${relative(ROOT, dir).replaceAll('\\', '/') || dir}`);
  }
  return count;
}

/** SQL store → public/skills/<id>/<file> before a build (prebuilt apps uploaded to the database). */
export async function exportSkillFiles(store: PageStore, dir = APPS): Promise<number> {
  if (store.driver === 'file') return 0;
  let count = 0;
  for (const f of await store.skillFiles()) {
    const bytes = await store.getSkillFile(f.id, f.file);
    if (!bytes) continue;
    await mkdir(join(dir, f.id), { recursive: true });
    await writeFile(join(dir, f.id, f.file), bytes);
    count++;
  }
  return count;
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
