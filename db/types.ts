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
  close(): Promise<void>;
}

export type AssetMeta = { id: string; file: string; size: number };

export const ASSET = /^[\w.-]{1,80}\.(png|jpe?g|gif|webp|svg)$/i;

export function checkAsset(file: string): string {
  if (!ASSET.test(file)) throw new Error(`invalid asset name "${file}" (letters, digits, . _ - and a png/jpg/gif/webp/svg extension)`);
  return file;
}

export class ConflictError extends Error {
  current: number;
  constructor(id: string, current: number) {
    super(`page "${id}" is at version ${current}: re-read it and retry`);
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
