// Page store contract, shared by the file, SQLite and Postgres drivers.
// A page is stored split in three parts — `settings` (layout), `spec` (meta + body) and `data` (rows per
// source) — but always read and written as one page spec, so JSON Patch paths stay the same everywhere.

export type Driver = 'file' | 'sqlite' | 'postgres';

/** Page spec as agents write it: title, layout, data, body… (validated by the catalog before put). */
export type PageDoc = Record<string, unknown>;

export type PageMeta = { id: string; title: string; version: number; updatedAt: string };
export type StoredPage = PageMeta & { spec: PageDoc };
export type VersionMeta = { version: number; createdAt: string; note?: string };

export type PutOptions = {
  /** Optimistic lock: reject the write unless the stored version is this one (0 = page must not exist). */
  expectVersion?: number;
  /** Short reason kept in the version history. */
  note?: string;
};

export interface PageStore {
  readonly driver: Driver;
  /** Create tables if missing (idempotent). */
  migrate(): Promise<void>;
  list(): Promise<PageMeta[]>;
  get(id: string): Promise<StoredPage | null>;
  put(id: string, spec: PageDoc, opts?: PutOptions): Promise<PageMeta>;
  remove(id: string): Promise<boolean>;
  /** Newest first. The file driver keeps no history (git does). */
  history(id: string): Promise<VersionMeta[]>;
  getVersion(id: string, version: number): Promise<PageDoc | null>;
  settings(): Promise<Record<string, unknown>>;
  /** undefined deletes the key. */
  setSetting(key: string, value: unknown): Promise<void>;
  /** Page images (Steps/Gallery src). SQL drivers keep the bytes, so a build elsewhere (Vercel) gets them too;
   *  the file driver reads and writes public/tasks/<id>/. Removing a page removes its assets. */
  putAsset(id: string, file: string, bytes: Uint8Array): Promise<void>;
  getAsset(id: string, file: string): Promise<Uint8Array | null>;
  /** All assets, or one page's; sorted by page then file. */
  assets(id?: string): Promise<AssetMeta[]>;

  // ── skills (lesson series): manifest + one page spec per lesson + optional story bible ──
  listSkills(): Promise<SkillMeta[]>;
  getSkill(id: string): Promise<StoredSkill | null>;
  /** Replaces the whole skill (manifest, story, every lesson page) in one write. */
  putSkill(id: string, skill: SkillDoc, opts?: PutOptions): Promise<SkillMeta>;
  removeSkill(id: string): Promise<boolean>;
  /** Files of a prebuilt lesson app (public/skills/<id>/, e.g. app.html). */
  putSkillFile(id: string, file: string, bytes: Uint8Array): Promise<void>;
  getSkillFile(id: string, file: string): Promise<Uint8Array | null>;
  skillFiles(id?: string): Promise<AssetMeta[]>;

  // ── builds: every single-page build of a page, kept with the spec it came from ──
  /** Stores a build; identical HTML to the latest build of the page returns that build instead of a new one. */
  putBuild(id: string, build: NewBuild): Promise<BuildMeta>;
  /** Newest first. */
  builds(id: string): Promise<BuildMeta[]>;
  getBuild(id: string, build: number): Promise<StoredBuild | null>;

  // ── project items (issue #23): templates, components and the theme of a project, as JSON documents ──
  /** Sorted by project, kind, name. */
  listItems(filter?: { project?: string; kind?: ItemKind }): Promise<ItemMeta[]>;
  getItem(project: string, kind: ItemKind, name: string): Promise<StoredItem | null>;
  putItem(project: string, kind: ItemKind, name: string, doc: PageDoc, opts?: PutOptions): Promise<ItemMeta>;
  removeItem(project: string, kind: ItemKind, name: string): Promise<boolean>;

  close(): Promise<void>;
}

/**
 * Per-project documents. project = lowercase key (cq) or "_" for shared templates; name = template name,
 * component name (cq.Decision) or "theme" for the project's one theme.
 */
export type ItemKind = 'template' | 'component' | 'theme';
export const ITEM_KINDS: ItemKind[] = ['template', 'component', 'theme'];
export type ItemMeta = { project: string; kind: ItemKind; name: string; version: number; updatedAt: string; note?: string };
export type StoredItem = ItemMeta & { doc: PageDoc };

/** Plain code-unit order (same as Array#sort's default), as an explicit compare function. */
export const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const ITEM_PROJECT = /^(_|[a-z][a-z0-9-]{0,31})$/;
export const ITEM_NAME = /^[A-Za-z0-9_-]{1,64}(\.[A-Za-z0-9_-]{1,64})?$/;

export function checkItem(project: string, kind: string, name: string): void {
  if (!ITEM_PROJECT.test(project)) throw new Error(`invalid project "${project}" (lowercase letters, digits, -; "_" = shared)`);
  if (!ITEM_KINDS.includes(kind as ItemKind)) throw new Error(`invalid kind "${kind}" (${ITEM_KINDS.join(' | ')})`);
  if (!ITEM_NAME.test(name)) throw new Error(`invalid name "${name}"`);
}

export type NewBuild = { html: string; spec: PageDoc; specVersion?: number; note?: string };
export type BuildMeta = { id: string; build: number; specVersion?: number; hash: string; size: number; createdAt: string; note?: string };
export type StoredBuild = BuildMeta & { html: string; spec: PageDoc };

/** Short content hash of a build's HTML (dedupe, display). */
export async function hashOf(html: string): Promise<string> {
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(html).digest('hex').slice(0, 16);
}

export type AssetMeta = { id: string; file: string; size: number };

/**
 * One skill as stored: `manifest` = skills/<id>.json (tracks → lessons), `lessons` = lesson slug → page spec
 * (skills/<id>/<slug>.json, in learning order), `story` = skills/<id>/STORY.md.
 */
export type SkillDoc = { manifest: PageDoc; lessons: Record<string, PageDoc>; story?: string };
export type SkillMeta = { id: string; title: string; version: number; updatedAt: string; lessons: number };
export type StoredSkill = SkillMeta & { skill: SkillDoc };

export const SKILL_FILE = /^[\w.-]{1,80}\.(html|js|css|json|png|jpe?g|gif|webp|svg)$/i;

export function checkSkillFile(file: string): string {
  if (!SKILL_FILE.test(file)) throw new Error(`invalid skill file name "${file}" (letters, digits, . _ - and an html/js/css/json/image extension)`);
  return file;
}

/** Lesson slugs (from lessonSlug): letters, digits, - and _. */
export const SLUG = /^[A-Za-z0-9_-]{1,64}$/;

export const ASSET = /^[\w.-]{1,80}\.(png|jpe?g|gif|webp|svg)$/i;

export function checkAsset(file: string): string {
  if (!ASSET.test(file)) throw new Error(`invalid asset name "${file}" (letters, digits, . _ - and a png/jpg/gif/webp/svg extension)`);
  return file;
}

export class ConflictError extends Error {
  current: number;
  constructor(id: string, current: number, what = 'page') {
    super(`${what} "${id}" is at version ${current}: re-read it and retry`);
    this.name = 'ConflictError';
    this.current = current;
  }
}

export const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function checkId(id: string): string {
  if (!ID.test(id)) throw new Error(`invalid id "${id}" (use letters, digits, - or _)`);
  return id;
}

/** Stable key order for stored / exported specs (diff-friendly). */
const ORDER = ['title', 'summary', 'eyebrow', 'meta', 'toc', 'layout', 'data', 'persist', 'body'];

export function ordered(spec: PageDoc): PageDoc {
  const keys = [...ORDER.filter((k) => k in spec), ...Object.keys(spec).filter((k) => !ORDER.includes(k))];
  return Object.fromEntries(keys.filter((k) => spec[k] !== undefined).map((k) => [k, spec[k]]));
}

/** spec → stored parts. */
export function split(spec: PageDoc): { title: string; settings: PageDoc; data: [string, unknown][]; rest: PageDoc } {
  const { layout, data, ...rest } = spec;
  return {
    title: String(spec.title ?? ''),
    settings: layout === undefined ? {} : { layout },
    data: Object.entries((data ?? {}) as Record<string, unknown>),
    rest,
  };
}

/** Stored parts → spec. */
export function join(rest: PageDoc, settings: PageDoc, data: [string, unknown][]): PageDoc {
  return ordered({
    ...rest,
    ...(settings.layout !== undefined && { layout: settings.layout }),
    ...(data.length > 0 && { data: Object.fromEntries(data) }),
  });
}
