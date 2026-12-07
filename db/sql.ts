// PageStore over SQL, shared by SQLite (node:sqlite) and Postgres (postgres / PGlite).
// Queries are written with $1 placeholders; `p(n, json)` adapts them per dialect.
import {
  ConflictError, SLUG, checkAsset, checkId, checkItem, checkSkillFile, hashOf, join, split,
  type BuildMeta, type ItemKind, type ItemMeta, type PageDoc, type PageMeta, type PageStore, type PutOptions, type SkillDoc, type SkillMeta, type VersionMeta,
} from './types.ts';

export type Dialect = 'sqlite' | 'postgres';

/** Minimal connection the store needs. `tx` runs fn inside one transaction. */
export type Sql = {
  dialect: Dialect;
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  exec(text: string): Promise<void>;
  tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T>;
  close(): Promise<void>;
};

/** Versions kept per page; older ones are pruned on write. */
export const KEEP_VERSIONS = 50;

export function schema(dialect: Dialect): string {
  const json = dialect === 'postgres' ? 'jsonb' : 'TEXT';
  const time = dialect === 'postgres' ? 'timestamptz' : 'TEXT';
  return `
CREATE TABLE IF NOT EXISTS mk_pages (
  id         text    PRIMARY KEY,
  title      text    NOT NULL,
  settings   ${json} NOT NULL,
  spec       ${json} NOT NULL,
  version    integer NOT NULL,
  updated_at ${time} NOT NULL
);
CREATE TABLE IF NOT EXISTS mk_page_data (
  page_id  text    NOT NULL,
  source   text    NOT NULL,
  position integer NOT NULL,
  rows     ${json} NOT NULL,
  PRIMARY KEY (page_id, source)
);
CREATE TABLE IF NOT EXISTS mk_page_versions (
  page_id    text    NOT NULL,
  version    integer NOT NULL,
  spec       ${json} NOT NULL,
  note       text,
  created_at ${time} NOT NULL,
  PRIMARY KEY (page_id, version)
);
CREATE TABLE IF NOT EXISTS mk_page_assets (
  page_id    text    NOT NULL,
  file       text    NOT NULL,
  bytes      ${dialect === 'postgres' ? 'bytea' : 'BLOB'} NOT NULL,
  size       integer NOT NULL,
  updated_at ${time} NOT NULL,
  PRIMARY KEY (page_id, file)
);
CREATE TABLE IF NOT EXISTS mk_settings (
  key        text    PRIMARY KEY,
  value      ${json} NOT NULL,
  updated_at ${time} NOT NULL
);
CREATE TABLE IF NOT EXISTS mk_page_builds (
  page_id      text    NOT NULL,
  build        integer NOT NULL,
  spec_version integer,
  spec         ${json} NOT NULL,
  html         text    NOT NULL,
  hash         text    NOT NULL,
  size         integer NOT NULL,
  note         text,
  created_at   ${time} NOT NULL,
  PRIMARY KEY (page_id, build)
);
CREATE TABLE IF NOT EXISTS mk_skills (
  id         text    PRIMARY KEY,
  title      text    NOT NULL,
  manifest   ${json} NOT NULL,
  story      text,
  version    integer NOT NULL,
  updated_at ${time} NOT NULL
);
CREATE TABLE IF NOT EXISTS mk_skill_lessons (
  skill_id   text    NOT NULL,
  slug       text    NOT NULL,
  position   integer NOT NULL,
  spec       ${json} NOT NULL,
  PRIMARY KEY (skill_id, slug)
);
CREATE TABLE IF NOT EXISTS mk_skill_files (
  skill_id   text    NOT NULL,
  file       text    NOT NULL,
  bytes      ${dialect === 'postgres' ? 'bytea' : 'BLOB'} NOT NULL,
  size       integer NOT NULL,
  updated_at ${time} NOT NULL,
  PRIMARY KEY (skill_id, file)
);
CREATE TABLE IF NOT EXISTS mk_project_items (
  project    text    NOT NULL,
  kind       text    NOT NULL,
  name       text    NOT NULL,
  doc        ${json} NOT NULL,
  version    integer NOT NULL,
  note       text,
  updated_at ${time} NOT NULL,
  PRIMARY KEY (project, kind, name)
);`;
}

/** Tables in dependency-free order (used by the SQL dump). */
export const TABLES = ['mk_pages', 'mk_page_data', 'mk_page_versions', 'mk_page_assets', 'mk_settings', 'mk_page_builds', 'mk_skills', 'mk_skill_lessons', 'mk_skill_files', 'mk_project_items'] as const;

type PageRow = { id: string; title: string; settings: unknown; spec: unknown; version: number; updated_at: unknown };
type BuildRow = { page_id: string; build: number; spec_version: number | null; hash: string; size: number; note: string | null; created_at: unknown };
type ItemRow = { project: string; kind: string; name: string; version: number; note: string | null; updated_at: unknown };
type SkillRow = { id: string; title: string; manifest: unknown; story: string | null; version: number; updated_at: unknown };

export function createSqlStore(sql: Sql): PageStore {
  const pg = sql.dialect === 'postgres';
  /** Placeholder n; json → stored as jsonb on Postgres (sent as text so no driver encodes it twice). */
  const p = (n: number, json = false) => (pg ? (json ? `$${n}::text::jsonb` : `$${n}`) : `?${n}`);
  /** Postgres returns jsonb parsed; SQLite returns the TEXT. */
  const dec = (v: unknown) => (pg ? v : JSON.parse(String(v)));
  const time = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v));
  const meta = (r: PageRow): PageMeta => ({ id: r.id, title: r.title, version: Number(r.version), updatedAt: time(r.updated_at) });
  const buildMeta = (r: BuildRow): BuildMeta => ({
    id: r.page_id, build: Number(r.build), ...(r.spec_version != null ? { specVersion: Number(r.spec_version) } : {}),
    hash: r.hash, size: Number(r.size), createdAt: time(r.created_at), ...(r.note ? { note: r.note } : {}),
  });
  const itemMeta = (r: ItemRow): ItemMeta => ({
    project: r.project, kind: r.kind as ItemKind, name: r.name, version: Number(r.version), updatedAt: time(r.updated_at), ...(r.note ? { note: r.note } : {}),
  });
  const skillMeta = (r: SkillRow, lessons: number): SkillMeta => ({ id: r.id, title: r.title, version: Number(r.version), updatedAt: time(r.updated_at), lessons });

  async function load(q: Sql, id: string) {
    const [page] = await q.query<PageRow>(`SELECT * FROM mk_pages WHERE id = ${p(1)}`, [id]);
    if (!page) return null;
    const data = await q.query<{ source: string; rows: unknown }>(
      `SELECT source, rows FROM mk_page_data WHERE page_id = ${p(1)} ORDER BY position`, [id]);
    const spec = join(dec(page.spec) as PageDoc, dec(page.settings) as PageDoc, data.map((d) => [d.source, dec(d.rows)]));
    return { ...meta(page), spec };
  }

  return {
    driver: sql.dialect,

    migrate: () => sql.exec(schema(sql.dialect)),

    async list() {
      const rows = await sql.query<PageRow>('SELECT id, title, version, updated_at FROM mk_pages ORDER BY id');
      return rows.map(meta);
    },

    get: (id) => load(sql, checkId(id)),

    put: (id, spec, opts: PutOptions = {}) => sql.tx(async (q) => {
      checkId(id);
      const [cur] = await q.query<{ version: number }>(`SELECT version FROM mk_pages WHERE id = ${p(1)}`, [id]);
      const current = cur ? Number(cur.version) : 0;
      if (opts.expectVersion !== undefined && opts.expectVersion !== current) throw new ConflictError(id, current);

      const version = current + 1;
      const now = new Date().toISOString();
      const parts = split(spec);
      const args = [id, parts.title, JSON.stringify(parts.settings), JSON.stringify(parts.rest), version, now];
      if (cur) {
        await q.query(`UPDATE mk_pages SET title = ${p(2)}, settings = ${p(3, true)}, spec = ${p(4, true)}, version = ${p(5)}, updated_at = ${p(6)} WHERE id = ${p(1)}`, args);
      } else {
        await q.query(`INSERT INTO mk_pages (id, title, settings, spec, version, updated_at) VALUES (${p(1)}, ${p(2)}, ${p(3, true)}, ${p(4, true)}, ${p(5)}, ${p(6)})`, args);
      }
      await q.query(`DELETE FROM mk_page_data WHERE page_id = ${p(1)}`, [id]);
      for (const [i, [source, rows]] of parts.data.entries()) {
        await q.query(`INSERT INTO mk_page_data (page_id, source, position, rows) VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4, true)})`,
          [id, source, i, JSON.stringify(rows)]);
      }
      await q.query(`INSERT INTO mk_page_versions (page_id, version, spec, note, created_at) VALUES (${p(1)}, ${p(2)}, ${p(3, true)}, ${p(4)}, ${p(5)})`,
        [id, version, JSON.stringify(join(parts.rest, parts.settings, parts.data)), opts.note ?? null, now]);
      await q.query(`DELETE FROM mk_page_versions WHERE page_id = ${p(1)} AND version <= ${p(2)}`, [id, version - KEEP_VERSIONS]);
      return { id, title: parts.title, version, updatedAt: now };
    }),

    remove: (id) => sql.tx(async (q) => {
      checkId(id);
      await q.query(`DELETE FROM mk_page_data WHERE page_id = ${p(1)}`, [id]);
      await q.query(`DELETE FROM mk_page_versions WHERE page_id = ${p(1)}`, [id]);
      await q.query(`DELETE FROM mk_page_assets WHERE page_id = ${p(1)}`, [id]);
      await q.query(`DELETE FROM mk_page_builds WHERE page_id = ${p(1)}`, [id]);
      return (await q.query(`DELETE FROM mk_pages WHERE id = ${p(1)} RETURNING id`, [id])).length > 0;
    }),

    async history(id) {
      const rows = await sql.query<{ version: number; created_at: unknown; note: string | null }>(
        `SELECT version, created_at, note FROM mk_page_versions WHERE page_id = ${p(1)} ORDER BY version DESC`, [checkId(id)]);
      return rows.map((r): VersionMeta => ({ version: Number(r.version), createdAt: time(r.created_at), ...(r.note ? { note: r.note } : {}) }));
    },

    async getVersion(id, version) {
      const [row] = await sql.query<{ spec: unknown }>(
        `SELECT spec FROM mk_page_versions WHERE page_id = ${p(1)} AND version = ${p(2)}`, [checkId(id), version]);
      return row ? (dec(row.spec) as PageDoc) : null;
    },

    async settings() {
      const rows = await sql.query<{ key: string; value: unknown }>('SELECT key, value FROM mk_settings ORDER BY key');
      return Object.fromEntries(rows.map((r) => [r.key, dec(r.value)]));
    },

    async setSetting(key, value) {
      if (value === undefined) {
        await sql.query(`DELETE FROM mk_settings WHERE key = ${p(1)}`, [key]);
        return;
      }
      await sql.query(
        `INSERT INTO mk_settings (key, value, updated_at) VALUES (${p(1)}, ${p(2, true)}, ${p(3)})
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [key, JSON.stringify(value), new Date().toISOString()]);
    },

    async putAsset(id, file, bytes) {
      await sql.query(
        `INSERT INTO mk_page_assets (page_id, file, bytes, size, updated_at) VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4)}, ${p(5)})
         ON CONFLICT (page_id, file) DO UPDATE SET bytes = excluded.bytes, size = excluded.size, updated_at = excluded.updated_at`,
        [checkId(id), checkAsset(file), bytes, bytes.length, new Date().toISOString()]);
    },

    async getAsset(id, file) {
      const [row] = await sql.query<{ bytes: Uint8Array }>(
        `SELECT bytes FROM mk_page_assets WHERE page_id = ${p(1)} AND file = ${p(2)}`, [checkId(id), checkAsset(file)]);
      return row ? new Uint8Array(row.bytes) : null;
    },

    async assets(id) {
      const rows = id === undefined
        ? await sql.query<{ page_id: string; file: string; size: number }>('SELECT page_id, file, size FROM mk_page_assets ORDER BY page_id, file')
        : await sql.query<{ page_id: string; file: string; size: number }>(
          `SELECT page_id, file, size FROM mk_page_assets WHERE page_id = ${p(1)} ORDER BY file`, [checkId(id)]);
      return rows.map((r) => ({ id: r.page_id, file: r.file, size: Number(r.size) }));
    },

    putBuild: (id, b) => sql.tx(async (q) => {
      checkId(id);
      const hash = await hashOf(b.html);
      const [last] = await q.query<BuildRow>(
        `SELECT page_id, build, spec_version, hash, size, note, created_at FROM mk_page_builds WHERE page_id = ${p(1)} ORDER BY build DESC LIMIT 1`, [id]);
      if (last && last.hash === hash) return buildMeta(last);
      const build = last ? Number(last.build) + 1 : 1;
      const now = new Date().toISOString();
      const size = Buffer.byteLength(b.html);
      await q.query(
        `INSERT INTO mk_page_builds (page_id, build, spec_version, spec, html, hash, size, note, created_at)
         VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4, true)}, ${p(5)}, ${p(6)}, ${p(7)}, ${p(8)}, ${p(9)})`,
        [id, build, b.specVersion ?? null, JSON.stringify(b.spec), b.html, hash, size, b.note ?? null, now]);
      return buildMeta({ page_id: id, build, spec_version: b.specVersion ?? null, hash, size, note: b.note ?? null, created_at: now });
    }),

    async builds(id) {
      const rows = await sql.query<BuildRow>(
        `SELECT page_id, build, spec_version, hash, size, note, created_at FROM mk_page_builds WHERE page_id = ${p(1)} ORDER BY build DESC`, [checkId(id)]);
      return rows.map(buildMeta);
    },

    async getBuild(id, build) {
      const [row] = await sql.query<BuildRow & { spec: unknown; html: string }>(
        `SELECT * FROM mk_page_builds WHERE page_id = ${p(1)} AND build = ${p(2)}`, [checkId(id), build]);
      return row ? { ...buildMeta(row), html: row.html, spec: dec(row.spec) as PageDoc } : null;
    },

    async listSkills() {
      const rows = await sql.query<SkillRow & { lessons: number }>(
        `SELECT s.id, s.title, s.version, s.updated_at, (SELECT COUNT(*) FROM mk_skill_lessons l WHERE l.skill_id = s.id) AS lessons
         FROM mk_skills s ORDER BY s.id`);
      return rows.map((r) => skillMeta(r, Number(r.lessons)));
    },

    async getSkill(id) {
      const [row] = await sql.query<SkillRow>(`SELECT * FROM mk_skills WHERE id = ${p(1)}`, [checkId(id)]);
      if (!row) return null;
      const lessons = await sql.query<{ slug: string; spec: unknown }>(
        `SELECT slug, spec FROM mk_skill_lessons WHERE skill_id = ${p(1)} ORDER BY position`, [id]);
      const skill: SkillDoc = {
        manifest: dec(row.manifest) as PageDoc,
        lessons: Object.fromEntries(lessons.map((l) => [l.slug, dec(l.spec) as PageDoc])),
        ...(row.story ? { story: row.story } : {}),
      };
      return { ...skillMeta(row, lessons.length), skill };
    },

    putSkill: (id, skill, opts: PutOptions = {}) => sql.tx(async (q) => {
      checkId(id);
      const slugs = Object.keys(skill.lessons);
      for (const slug of slugs) if (!SLUG.test(slug)) throw new Error(`invalid lesson slug "${slug}"`);
      const [cur] = await q.query<{ version: number }>(`SELECT version FROM mk_skills WHERE id = ${p(1)}`, [id]);
      const current = cur ? Number(cur.version) : 0;
      if (opts.expectVersion !== undefined && opts.expectVersion !== current) throw new ConflictError(id, current, 'skill');
      const version = current + 1;
      const now = new Date().toISOString();
      const title = String(skill.manifest.title ?? '');
      const args = [id, title, JSON.stringify(skill.manifest), skill.story ?? null, version, now];
      if (cur) {
        await q.query(`UPDATE mk_skills SET title = ${p(2)}, manifest = ${p(3, true)}, story = ${p(4)}, version = ${p(5)}, updated_at = ${p(6)} WHERE id = ${p(1)}`, args);
      } else {
        await q.query(`INSERT INTO mk_skills (id, title, manifest, story, version, updated_at) VALUES (${p(1)}, ${p(2)}, ${p(3, true)}, ${p(4)}, ${p(5)}, ${p(6)})`, args);
      }
      await q.query(`DELETE FROM mk_skill_lessons WHERE skill_id = ${p(1)}`, [id]);
      for (const [i, slug] of slugs.entries()) {
        await q.query(`INSERT INTO mk_skill_lessons (skill_id, slug, position, spec) VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4, true)})`,
          [id, slug, i, JSON.stringify(skill.lessons[slug])]);
      }
      return { id, title, version, updatedAt: now, lessons: slugs.length };
    }),

    removeSkill: (id) => sql.tx(async (q) => {
      checkId(id);
      await q.query(`DELETE FROM mk_skill_lessons WHERE skill_id = ${p(1)}`, [id]);
      await q.query(`DELETE FROM mk_skill_files WHERE skill_id = ${p(1)}`, [id]);
      return (await q.query(`DELETE FROM mk_skills WHERE id = ${p(1)} RETURNING id`, [id])).length > 0;
    }),

    async putSkillFile(id, file, bytes) {
      await sql.query(
        `INSERT INTO mk_skill_files (skill_id, file, bytes, size, updated_at) VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4)}, ${p(5)})
         ON CONFLICT (skill_id, file) DO UPDATE SET bytes = excluded.bytes, size = excluded.size, updated_at = excluded.updated_at`,
        [checkId(id), checkSkillFile(file), bytes, bytes.length, new Date().toISOString()]);
    },

    async getSkillFile(id, file) {
      const [row] = await sql.query<{ bytes: Uint8Array }>(
        `SELECT bytes FROM mk_skill_files WHERE skill_id = ${p(1)} AND file = ${p(2)}`, [checkId(id), checkSkillFile(file)]);
      return row ? new Uint8Array(row.bytes) : null;
    },

    async skillFiles(id) {
      const rows = id === undefined
        ? await sql.query<{ skill_id: string; file: string; size: number }>('SELECT skill_id, file, size FROM mk_skill_files ORDER BY skill_id, file')
        : await sql.query<{ skill_id: string; file: string; size: number }>(
          `SELECT skill_id, file, size FROM mk_skill_files WHERE skill_id = ${p(1)} ORDER BY file`, [checkId(id)]);
      return rows.map((r) => ({ id: r.skill_id, file: r.file, size: Number(r.size) }));
    },

    async listItems(filter = {}) {
      const where: string[] = [];
      const args: unknown[] = [];
      if (filter.project !== undefined) { args.push(filter.project); where.push(`project = ${p(args.length)}`); }
      if (filter.kind !== undefined) { args.push(filter.kind); where.push(`kind = ${p(args.length)}`); }
      const rows = await sql.query<ItemRow>(
        `SELECT project, kind, name, version, note, updated_at FROM mk_project_items${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY project, kind, name`, args);
      return rows.map(itemMeta);
    },

    async getItem(project, kind, name) {
      checkItem(project, kind, name);
      const [row] = await sql.query<ItemRow & { doc: unknown }>(
        `SELECT * FROM mk_project_items WHERE project = ${p(1)} AND kind = ${p(2)} AND name = ${p(3)}`, [project, kind, name]);
      return row ? { ...itemMeta(row), doc: dec(row.doc) as PageDoc } : null;
    },

    putItem: (project, kind, name, doc, opts: PutOptions = {}) => sql.tx(async (q) => {
      checkItem(project, kind, name);
      const key = [project, kind, name];
      const [cur] = await q.query<{ version: number }>(
        `SELECT version FROM mk_project_items WHERE project = ${p(1)} AND kind = ${p(2)} AND name = ${p(3)}`, key);
      const current = cur ? Number(cur.version) : 0;
      if (opts.expectVersion !== undefined && opts.expectVersion !== current) throw new ConflictError(`${project}/${name}`, current, kind);
      const version = current + 1;
      const now = new Date().toISOString();
      const args = [...key, JSON.stringify(doc), version, opts.note ?? null, now];
      if (cur) {
        await q.query(`UPDATE mk_project_items SET doc = ${p(4, true)}, version = ${p(5)}, note = ${p(6)}, updated_at = ${p(7)} WHERE project = ${p(1)} AND kind = ${p(2)} AND name = ${p(3)}`, args);
      } else {
        await q.query(`INSERT INTO mk_project_items (project, kind, name, doc, version, note, updated_at) VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4, true)}, ${p(5)}, ${p(6)}, ${p(7)})`, args);
      }
      return { project, kind, name, version, updatedAt: now, ...(opts.note ? { note: opts.note } : {}) };
    }),

    async removeItem(project, kind, name) {
      checkItem(project, kind, name);
      return (await sql.query(`DELETE FROM mk_project_items WHERE project = ${p(1)} AND kind = ${p(2)} AND name = ${p(3)} RETURNING name`, [project, kind, name])).length > 0;
    },

    close: () => sql.close(),
  };
}
