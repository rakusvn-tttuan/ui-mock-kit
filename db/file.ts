// File driver: tasks/<id>.json (the original layout, git is the history) + mock-kit.settings.json;
// page images in public/tasks/<id>/.
// version = file mtime in ms, enough for the optimistic lock of a single machine.
import { readFile, readdir, rm, stat, writeFile, mkdir } from 'node:fs/promises';
import { join as joinPath } from 'node:path';
import {
  ASSET, ConflictError, ITEM_KINDS, byCode, SKILL_FILE, SLUG, checkAsset, checkId, checkItem, checkSkillFile, hashOf, ordered,
  type AssetMeta, type ItemKind, type ItemMeta, type BuildMeta, type StoredBuild, type PageDoc, type PageStore, type SkillDoc,
} from './types.ts';

export function createFileStore(root: string): PageStore {
  const tasks = joinPath(root, 'tasks');
  const settingsFile = joinPath(root, 'mock-kit.settings.json');
  const images = joinPath(root, 'public', 'tasks');
  const skillsDir = joinPath(root, 'skills');
  const skillApps = joinPath(root, 'public', 'skills');
  const buildsDir = joinPath(root, 'data', 'builds'); // git-ignored, like the SQLite file
  const buildFile = (id: string, n: number, ext: 'json' | 'html') => joinPath(buildsDir, checkId(id), `${n}.${ext}`);
  const fileOf = (id: string) => joinPath(tasks, `${checkId(id)}.json`);
  const versionOf = async (id: string) => Math.floor((await stat(fileOf(id)).catch(() => null))?.mtimeMs ?? 0);
  // Project items: projects/<project>/<kind>s/<name>.json; shared templates ("_") are the kit's templates/<name>.json.
  const projectsDir = joinPath(root, 'projects');
  const itemDir = (project: string, kind: ItemKind) => (project === '_' && kind === 'template' ? joinPath(root, 'templates') : joinPath(projectsDir, project, `${kind}s`));
  const itemFile = (project: string, kind: ItemKind, name: string) => { checkItem(project, kind, name); return joinPath(itemDir(project, kind), `${name}.json`); };
  const itemMeta = async (project: string, kind: ItemKind, name: string): Promise<ItemMeta | null> => {
    const info = await stat(itemFile(project, kind, name)).catch(() => null);
    return info ? { project, kind, name, version: Math.floor(info.mtimeMs), updatedAt: info.mtime.toISOString() } : null;
  };
  const readSettings = async (): Promise<Record<string, unknown>> =>
    JSON.parse(await readFile(settingsFile, 'utf8').catch(() => '{}'));

  const store: PageStore = {
    driver: 'file',
    migrate: async () => {},

    async list() {
      const files = (await readdir(tasks).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).sort();
      return Promise.all(files.map(async (f) => {
        const id = f.slice(0, -5);
        const page = (await store.get(id))!;
        return { id, title: page.title, version: page.version, updatedAt: page.updatedAt };
      }));
    },

    async get(id) {
      const file = fileOf(id);
      const info = await stat(file).catch(() => null);
      if (!info) return null;
      const spec = JSON.parse(await readFile(file, 'utf8')) as PageDoc;
      return { id, title: String(spec.title ?? ''), version: Math.floor(info.mtimeMs), updatedAt: info.mtime.toISOString(), spec };
    },

    async put(id, spec, opts = {}) {
      const current = await versionOf(id);
      if (opts.expectVersion !== undefined && opts.expectVersion !== current) throw new ConflictError(id, current);
      await mkdir(tasks, { recursive: true });
      await writeFile(fileOf(id), `${JSON.stringify(ordered(spec), null, 2)}\n`);
      const info = await stat(fileOf(id));
      return { id, title: String(spec.title ?? ''), version: Math.floor(info.mtimeMs), updatedAt: info.mtime.toISOString() };
    },

    async remove(id) {
      if (!(await versionOf(id))) return false;
      await rm(fileOf(id));
      await rm(joinPath(images, id), { recursive: true, force: true });
      await rm(joinPath(buildsDir, id), { recursive: true, force: true });
      return true;
    },

    history: async () => [],
    getVersion: async () => null,
    settings: readSettings,

    async setSetting(key, value) {
      const all = await readSettings();
      if (value === undefined) delete all[key];
      else all[key] = value;
      await writeFile(settingsFile, `${JSON.stringify(all, null, 2)}\n`);
    },

    async putAsset(id, file, bytes) {
      const dir = joinPath(images, checkId(id));
      await mkdir(dir, { recursive: true });
      await writeFile(joinPath(dir, checkAsset(file)), bytes);
    },

    async getAsset(id, file) {
      const bytes = await readFile(joinPath(images, checkId(id), checkAsset(file))).catch(() => null);
      return bytes ? new Uint8Array(bytes) : null;
    },

    async assets(id) {
      const ids = id === undefined ? (await readdir(images).catch(() => [] as string[])).sort() : [checkId(id)];
      const out: AssetMeta[] = [];
      for (const page of ids) {
        const files = (await readdir(joinPath(images, page)).catch(() => [] as string[])).filter((f) => ASSET.test(f)).sort();
        for (const file of files) out.push({ id: page, file, size: (await stat(joinPath(images, page, file))).size });
      }
      return out;
    },

    // Builds: data/builds/<id>/<n>.html + <n>.json (meta + spec).
    async putBuild(id, b) {
      const [last] = await store.builds(id);
      const hash = await hashOf(b.html);
      if (last && last.hash === hash) return last;
      const build = (last?.build ?? 0) + 1;
      const meta: BuildMeta = {
        id, build, ...(b.specVersion !== undefined ? { specVersion: b.specVersion } : {}), hash,
        size: Buffer.byteLength(b.html), createdAt: new Date().toISOString(), ...(b.note ? { note: b.note } : {}),
      };
      await mkdir(joinPath(buildsDir, id), { recursive: true });
      await writeFile(buildFile(id, build, 'html'), b.html);
      await writeFile(buildFile(id, build, 'json'), `${JSON.stringify({ ...meta, spec: b.spec }, null, 2)}\n`);
      return meta;
    },

    async builds(id) {
      const files = (await readdir(joinPath(buildsDir, checkId(id))).catch(() => [] as string[])).filter((f) => /^\d+\.json$/.test(f));
      const metas = await Promise.all(files.map(async (f) => {
        const { spec: _, ...meta } = JSON.parse(await readFile(joinPath(buildsDir, id, f), 'utf8')) as StoredBuild;
        return meta as BuildMeta;
      }));
      return metas.sort((a, b) => b.build - a.build);
    },

    async getBuild(id, build) {
      const json = await readFile(buildFile(id, build, 'json'), 'utf8').catch(() => null);
      if (json === null) return null;
      const { spec, ...meta } = JSON.parse(json) as StoredBuild;
      return { ...meta, spec, html: await readFile(buildFile(id, build, 'html'), 'utf8') };
    },

    // Skills: skills/<id>.json + skills/<id>/<slug>.json + skills/<id>/STORY.md; app files in public/skills/<id>/.
    async listSkills() {
      const ids = (await readdir(skillsDir).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
      return (await Promise.all(ids.map((id) => store.getSkill(id)))).flatMap((s) => (s ? [{ id: s.id, title: s.title, version: s.version, updatedAt: s.updatedAt, lessons: s.lessons }] : []));
    },

    async getSkill(id) {
      const file = joinPath(skillsDir, `${checkId(id)}.json`);
      const info = await stat(file).catch(() => null);
      if (!info) return null;
      const manifest = JSON.parse(await readFile(file, 'utf8')) as PageDoc;
      const dir = joinPath(skillsDir, id);
      const present = new Set((await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)));
      // Learning order first (manifest), then lesson files the manifest does not list.
      const order = [...new Set([...manifestSlugs(manifest).filter((s) => present.has(s)), ...[...present].sort()])];
      const lessons: Record<string, PageDoc> = {};
      for (const slug of order) lessons[slug] = JSON.parse(await readFile(joinPath(dir, `${slug}.json`), 'utf8')) as PageDoc;
      const story = await readFile(joinPath(dir, 'STORY.md'), 'utf8').catch(() => undefined);
      const skill: SkillDoc = { manifest, lessons, ...(story !== undefined ? { story } : {}) };
      return { id, title: String(manifest.title ?? ''), version: Math.floor(info.mtimeMs), updatedAt: info.mtime.toISOString(), lessons: order.length, skill };
    },

    async putSkill(id, skill, opts = {}) {
      const file = joinPath(skillsDir, `${checkId(id)}.json`);
      const current = Math.floor((await stat(file).catch(() => null))?.mtimeMs ?? 0);
      if (opts.expectVersion !== undefined && opts.expectVersion !== current) throw new ConflictError(id, current, 'skill');
      const slugs = Object.keys(skill.lessons);
      for (const slug of slugs) if (!SLUG.test(slug)) throw new Error(`invalid lesson slug "${slug}"`);
      const dir = joinPath(skillsDir, id);
      await mkdir(dir, { recursive: true });
      for (const slug of slugs) await writeFile(joinPath(dir, `${slug}.json`), `${JSON.stringify(ordered(skill.lessons[slug]), null, 2)}\n`);
      // Lesson files no longer in the skill are removed (the skill is replaced as a whole).
      for (const f of await readdir(dir)) if (f.endsWith('.json') && !slugs.includes(f.slice(0, -5))) await rm(joinPath(dir, f));
      if (skill.story !== undefined) await writeFile(joinPath(dir, 'STORY.md'), skill.story);
      else await rm(joinPath(dir, 'STORY.md'), { force: true });
      await writeFile(file, `${JSON.stringify(skill.manifest, null, 2)}\n`); // last: its mtime is the version
      const info = await stat(file);
      return { id, title: String(skill.manifest.title ?? ''), version: Math.floor(info.mtimeMs), updatedAt: info.mtime.toISOString(), lessons: slugs.length };
    },

    async removeSkill(id) {
      const file = joinPath(skillsDir, `${checkId(id)}.json`);
      if (!(await stat(file).catch(() => null))) return false;
      await rm(file);
      await rm(joinPath(skillsDir, id), { recursive: true, force: true });
      await rm(joinPath(skillApps, id), { recursive: true, force: true });
      return true;
    },

    async putSkillFile(id, file, bytes) {
      const dir = joinPath(skillApps, checkId(id));
      await mkdir(dir, { recursive: true });
      await writeFile(joinPath(dir, checkSkillFile(file)), bytes);
    },

    async getSkillFile(id, file) {
      const bytes = await readFile(joinPath(skillApps, checkId(id), checkSkillFile(file))).catch(() => null);
      return bytes ? new Uint8Array(bytes) : null;
    },

    async skillFiles(id) {
      const ids = id === undefined ? (await readdir(skillApps).catch(() => [] as string[])).sort() : [checkId(id)];
      const out: AssetMeta[] = [];
      for (const skill of ids) {
        const files = (await readdir(joinPath(skillApps, skill)).catch(() => [] as string[])).filter((f) => SKILL_FILE.test(f)).sort();
        for (const file of files) out.push({ id: skill, file, size: (await stat(joinPath(skillApps, skill, file))).size });
      }
      return out;
    },

    async listItems(filter = {}) {
      const projects = filter.project !== undefined ? [filter.project]
        : [...new Set(['_', ...(await readdir(projectsDir).catch(() => [] as string[]))])].sort(byCode);
      const out: ItemMeta[] = [];
      for (const project of projects) {
        for (const kind of filter.kind ? [filter.kind] : ITEM_KINDS) {
          const names = (await readdir(itemDir(project, kind)).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort(byCode);
          for (const name of names) {
            const meta = await itemMeta(project, kind, name).catch(() => null);
            if (meta) out.push(meta);
          }
        }
      }
      return out;
    },

    async getItem(project, kind, name) {
      const meta = await itemMeta(project, kind, name);
      if (!meta) return null;
      return { ...meta, doc: JSON.parse(await readFile(itemFile(project, kind, name), 'utf8')) as PageDoc };
    },

    async putItem(project, kind, name, doc, opts = {}) {
      const file = itemFile(project, kind, name);
      const current = (await itemMeta(project, kind, name))?.version ?? 0;
      if (opts.expectVersion !== undefined && opts.expectVersion !== current) throw new ConflictError(`${project}/${name}`, current, kind);
      await mkdir(itemDir(project, kind), { recursive: true });
      await writeFile(file, `${JSON.stringify(kind === 'template' ? ordered(doc) : doc, null, 2)}\n`);
      return (await itemMeta(project, kind, name))!;
    },

    async removeItem(project, kind, name) {
      const file = itemFile(project, kind, name);
      if (!(await stat(file).catch(() => null))) return false;
      await rm(file);
      return true;
    },

    close: async () => {},
  };
  return store;
}

/** Lesson slugs in learning order (same rule as catalog lessonSlug; db does not import the catalog). */
export function manifestSlugs(manifest: PageDoc): string[] {
  const tracks = Array.isArray(manifest.tracks) ? (manifest.tracks as { lessons?: { id?: unknown }[] }[]) : [];
  return tracks.flatMap((t) => (Array.isArray(t.lessons) ? t.lessons : []))
    .flatMap((l) => (typeof l.id === 'string' ? [l.id.replace(/[^A-Za-z0-9_-]/g, '-')] : []));
}
