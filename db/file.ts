// File driver: tasks/<id>.json (the original layout, git is the history) + mock-kit.settings.json.
// version = file mtime in ms, enough for the optimistic lock of a single machine.
import { readFile, readdir, rm, stat, writeFile, mkdir } from 'node:fs/promises';
import { join as joinPath } from 'node:path';
import { ConflictError, checkId, ordered, type PageDoc, type PageStore } from './types.ts';

export function createFileStore(root: string): PageStore {
  const tasks = joinPath(root, 'tasks');
  const settingsFile = joinPath(root, 'mock-kit.settings.json');
  const fileOf = (id: string) => joinPath(tasks, `${checkId(id)}.json`);
  const versionOf = async (id: string) => Math.floor((await stat(fileOf(id)).catch(() => null))?.mtimeMs ?? 0);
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

    close: async () => {},
  };
  return store;
}
