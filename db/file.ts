// File driver: tasks/<id>.json (the original layout, git is the history) + mock-kit.settings.json;
// page images in public/tasks/<id>/.
// version = file mtime in ms, enough for the optimistic lock of a single machine.
import { readFile, readdir, rm, stat, writeFile, mkdir } from 'node:fs/promises';
import { join as joinPath } from 'node:path';
import { ASSET, ConflictError, checkAsset, checkId, ordered, type AssetMeta, type PageDoc, type PageStore } from './types.ts';

export function createFileStore(root: string): PageStore {
  const tasks = joinPath(root, 'tasks');
  const settingsFile = joinPath(root, 'mock-kit.settings.json');
  const images = joinPath(root, 'public', 'tasks');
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
      await rm(joinPath(images, id), { recursive: true, force: true });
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

    close: async () => {},
  };
  return store;
}
