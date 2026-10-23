// Build-time loader for skills/*.json: validated manifests plus the URLs the skill pages need.
// An invalid manifest fails the build with the same short errors as `npm run check`.
import { lessonSlug, lessonsOf, validateSkill, type LessonSpec, type SkillSpec } from '../catalog/index.ts';

const manifests = import.meta.glob<unknown>('/skills/*.json', { eager: true, import: 'default' });

export type Lesson = LessonSpec & { track: number; slug: string; href: string; appUrl: string };

export type Skill = {
  id: string;
  spec: SkillSpec;
  href: string;
  /** Every lesson in learning order. */
  lessons: Lesson[];
};

/** Sidebar data: skill → tracks → lessons (plain objects, so layouts can render them without importing the renderer). */
export type SkillNav = {
  id: string;
  title: string;
  href: string;
  tracks: { title: string; lessons: { id: string; title: string; href: string; ready: boolean }[] }[];
};

export function loadSkills(base: string): Skill[] {
  return Object.entries(manifests).map(([file, json]) => {
    const id = file.split('/').pop()!.replace(/\.json$/, '');
    const result = validateSkill(json);
    if (!result.ok) throw new Error(`skills/${id}.json invalid:\n  ${result.errors.join('\n  ')}`);
    const spec = result.skill;
    const href = `${base}skills/${id}/`;
    const lessons = lessonsOf(spec).map((l) => ({
      ...l,
      slug: lessonSlug(l.id),
      href: `${href}${lessonSlug(l.id)}/`,
      // `embed` hides the app's own menu link; the hash is the app's lesson route.
      appUrl: `${base}skills/${id}/${spec.app}?embed#/${encodeURIComponent(l.id)}`,
    }));
    return { id, spec, href, lessons };
  }).sort((a, b) => a.spec.title.localeCompare(b.spec.title));
}

export function navOf(skills: Skill[]): SkillNav[] {
  return skills.map((s) => ({
    id: s.id,
    title: s.spec.title,
    href: s.href,
    tracks: s.spec.tracks.map((t, i) => ({
      title: t.title,
      lessons: s.lessons.filter((l) => l.track === i).map(({ id, title, href, ready }) => ({ id, title, href, ready })),
    })),
  }));
}
