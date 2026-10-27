// Skill manifest = one course: tracks of lessons. skills/<id>.json, checked by the build, `npm run check` and the tests.
// A lesson is either a page spec built from the catalog (skills/<id>/<lesson slug>.json, same format as a task)
// or, for imported lesson apps (scripts/import-skill.ts), a route `#/<lesson id>` of a prebuilt single-file app.
import { z } from 'zod';
import { issues } from './page.ts';

const lessonSchema = z.object({
  /** Route of the lesson inside the app (`#/<id>`), e.g. `A3`, `0.1`. */
  id: z.string().min(1),
  title: z.string(),
  /** Lessons to learn first (ids of this skill). */
  deps: z.array(z.string()).default([]),
  /** false = listed but not built yet ("Sắp có"). */
  ready: z.boolean().default(true),
}).strict();

export const skillSchema = z.object({
  title: z.string(),
  summary: z.string().optional(),
  /**
   * Lessons stay locked until every lesson in their deps is passed (Quiz with `pass` on the lesson page;
   * progress is kept in the learner's browser). Every ready lesson then needs such a Quiz (`npm run check`).
   */
  gated: z.boolean().optional(),
  /** Prebuilt app in public/skills/<skill id>/; omit when every lesson is a page spec. */
  app: z.string().optional(),
  /** Where it was imported from and when (written by import-skill). */
  source: z.string().optional(),
  importedAt: z.string().optional(),
  tracks: z.array(z.object({
    title: z.string(),
    goal: z.string().optional(),
    lessons: z.array(lessonSchema).min(1),
  }).strict()).min(1),
}).strict();

export type SkillSpec = z.infer<typeof skillSchema>;
export type LessonSpec = SkillSpec['tracks'][number]['lessons'][number];

export type SkillValidation = { ok: true; skill: SkillSpec } | { ok: false; errors: string[] };

export function validateSkill(input: unknown): SkillValidation {
  const parsed = skillSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: issues(parsed.error, '') };

  const errors: string[] = [];
  const seen = new Map<string, string>();
  const slugs = new Map<string, string>();
  parsed.data.tracks.forEach((t, ti) => t.lessons.forEach((l, li) => {
    const path = `tracks[${ti}].lessons[${li}]`;
    if (seen.has(l.id)) errors.push(`${path}.id: duplicate lesson "${l.id}" (also ${seen.get(l.id)})`);
    else seen.set(l.id, path);
    const slug = lessonSlug(l.id);
    if (slugs.has(slug) && slugs.get(slug) !== l.id) errors.push(`${path}.id: "${l.id}" and "${slugs.get(slug)}" share the URL /${slug}/`);
    slugs.set(slug, l.id);
  }));
  parsed.data.tracks.forEach((t, ti) => t.lessons.forEach((l, li) => l.deps.forEach((d, di) => {
    if (!seen.has(d)) errors.push(`tracks[${ti}].lessons[${li}].deps[${di}]: unknown lesson "${d}"`);
  })));
  return errors.length ? { ok: false, errors } : { ok: true, skill: parsed.data };
}

/** URL segment of a lesson: `0.1` → `0-1` (a dot would read as a file extension on static hosts). */
export const lessonSlug = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, '-');

/** Lessons in learning order, with the index of their track. */
export const lessonsOf = (skill: SkillSpec) =>
  skill.tracks.flatMap((t, track) => t.lessons.map((lesson) => ({ ...lesson, track })));
