// Any page store (file, SQLite, Postgres) → one Postgres SQL script: schema + every page, its data, images,
// the settings, and every skill (manifest, lessons, story, app files). Import it with
//   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f mock-kit.sql
// The script runs in one transaction and is idempotent: rows are upserted, and a page / skill that already
// exists in the target gets its next version (its history there is kept). See docs/postgres-import.md.
import { schema } from './sql.ts';
import { ordered, split, type PageStore } from './types.ts';

export type DumpOptions = {
  /** Include page images and skill app files (bytea). Default true. */
  assets?: boolean;
  /** Include the stored builds of the pages (HTML + spec of each build). Default true. */
  builds?: boolean;
  /** Include skills. Default true. */
  skills?: boolean;
  /** Include project templates / components / themes. Default true. */
  projects?: boolean;
  /** Only these page ids (default: every page). */
  pages?: string[];
  /** Header line naming the source store (no credentials). */
  source?: string;
  note?: string;
};

/** SQL string literal (standard_conforming_strings = on: only quotes are doubled). */
export const lit = (v: string | null | undefined): string => (v == null ? 'NULL' : `'${v.replaceAll("'", "''")}'`);
const jsonb = (v: unknown) => `${lit(JSON.stringify(v))}::jsonb`;
const bytea = (b: Uint8Array) => `'\\x${Buffer.from(b).toString('hex')}'::bytea`;

export async function* dumpSql(store: PageStore, opts: DumpOptions = {}): AsyncGenerator<string> {
  const now = new Date().toISOString();
  const note = opts.note ?? 'import from SQL dump';
  yield `-- mock-kit page store → Postgres (generated ${now}${opts.source ? ` from ${opts.source}` : ''})
-- Import: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f <this file>     (guide: docs/postgres-import.md)
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
BEGIN;
${schema('postgres').trim()}
`;

  const settings = await store.settings();
  for (const [key, value] of Object.entries(settings)) {
    yield `INSERT INTO mk_settings (key, value, updated_at) VALUES (${lit(key)}, ${jsonb(value)}, ${lit(now)})
  ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at;\n`;
  }

  const ids = opts.pages ?? (await store.list()).map((p) => p.id);
  for (const id of ids) {
    const page = await store.get(id);
    if (!page) throw new Error(`page "${id}" not found`);
    const parts = split(page.spec);
    yield `\n-- page ${id}
INSERT INTO mk_pages (id, title, settings, spec, version, updated_at)
  VALUES (${lit(id)}, ${lit(parts.title)}, ${jsonb(parts.settings)}, ${jsonb(parts.rest)}, 1, ${lit(now)})
  ON CONFLICT (id) DO UPDATE SET title = excluded.title, settings = excluded.settings, spec = excluded.spec,
    version = mk_pages.version + 1, updated_at = excluded.updated_at;
DELETE FROM mk_page_data WHERE page_id = ${lit(id)};
`;
    for (const [i, [source, rows]] of parts.data.entries()) {
      yield `INSERT INTO mk_page_data (page_id, source, position, rows) VALUES (${lit(id)}, ${lit(source)}, ${i}, ${jsonb(rows)});\n`;
    }
    yield `INSERT INTO mk_page_versions (page_id, version, spec, note, created_at)
  SELECT id, version, ${jsonb(ordered(page.spec))}, ${lit(note)}, updated_at FROM mk_pages WHERE id = ${lit(id)}
  ON CONFLICT (page_id, version) DO NOTHING;
`;
    if (opts.builds !== false) {
      // Build numbers are kept: a build already in the target is left as it is.
      for (const m of [...await store.builds(id)].reverse()) {
        const b = (await store.getBuild(id, m.build))!;
        yield `INSERT INTO mk_page_builds (page_id, build, spec_version, spec, html, hash, size, note, created_at) VALUES (${lit(id)}, ${b.build}, ${b.specVersion ?? 'NULL'}, ${jsonb(b.spec)}, ${lit(b.html)}, ${lit(b.hash)}, ${b.size}, ${lit(b.note)}, ${lit(b.createdAt)})
  ON CONFLICT (page_id, build) DO NOTHING;\n`;
      }
    }
    if (opts.assets === false) continue;
    for (const a of await store.assets(id)) {
      const bytes = await store.getAsset(id, a.file);
      if (!bytes) continue;
      yield `INSERT INTO mk_page_assets (page_id, file, bytes, size, updated_at) VALUES (${lit(id)}, ${lit(a.file)}, ${bytea(bytes)}, ${bytes.length}, ${lit(now)})
  ON CONFLICT (page_id, file) DO UPDATE SET bytes = excluded.bytes, size = excluded.size, updated_at = excluded.updated_at;\n`;
    }
  }

  if (opts.skills !== false) {
    for (const meta of await store.listSkills()) {
      const stored = (await store.getSkill(meta.id))!;
      const { manifest, lessons, story } = stored.skill;
      yield `\n-- skill ${meta.id} (${Object.keys(lessons).length} lesson pages)
INSERT INTO mk_skills (id, title, manifest, story, version, updated_at)
  VALUES (${lit(meta.id)}, ${lit(String(manifest.title ?? ''))}, ${jsonb(manifest)}, ${lit(story)}, 1, ${lit(now)})
  ON CONFLICT (id) DO UPDATE SET title = excluded.title, manifest = excluded.manifest, story = excluded.story,
    version = mk_skills.version + 1, updated_at = excluded.updated_at;
DELETE FROM mk_skill_lessons WHERE skill_id = ${lit(meta.id)};
`;
      for (const [i, [slug, spec]] of Object.entries(lessons).entries()) {
        yield `INSERT INTO mk_skill_lessons (skill_id, slug, position, spec) VALUES (${lit(meta.id)}, ${lit(slug)}, ${i}, ${jsonb(ordered(spec))});\n`;
      }
      if (opts.assets === false) continue;
      for (const f of await store.skillFiles(meta.id)) {
        const bytes = await store.getSkillFile(meta.id, f.file);
        if (!bytes) continue;
        yield `INSERT INTO mk_skill_files (skill_id, file, bytes, size, updated_at) VALUES (${lit(meta.id)}, ${lit(f.file)}, ${bytea(bytes)}, ${bytes.length}, ${lit(now)})
  ON CONFLICT (skill_id, file) DO UPDATE SET bytes = excluded.bytes, size = excluded.size, updated_at = excluded.updated_at;\n`;
      }
    }
  }
  if (opts.projects !== false) {
    for (const m of await store.listItems()) {
      const item = (await store.getItem(m.project, m.kind, m.name))!;
      yield `INSERT INTO mk_project_items (project, kind, name, doc, version, note, updated_at)
  VALUES (${lit(m.project)}, ${lit(m.kind)}, ${lit(m.name)}, ${jsonb(item.doc)}, 1, ${lit(note)}, ${lit(now)})
  ON CONFLICT (project, kind, name) DO UPDATE SET doc = excluded.doc, note = excluded.note,
    version = mk_project_items.version + 1, updated_at = excluded.updated_at;\n`;
    }
  }
  yield '\nCOMMIT;\n';
}
