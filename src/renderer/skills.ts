// Build-time loader for skills: validated manifests plus what the skill pages need, from the page store
// (PAGE_STORE=file: skills/*.json + skills/<skill>/<slug>.json via the glob, so the dev server reloads;
// sqlite / postgres: the mk_skills tables). A lesson is a page spec rendered with the catalog or a route of the
// skill's prebuilt app. Invalid manifests or lesson specs fail the build with the same short errors as `npm run check`.
import {
  lessonSlug, lessonsOf, publishedBody, tocOf, usesInteractive, validatePage, validateSkill,
  type LessonSpec, type PageSpec, type SkillSpec, type TocEntry,
} from '../catalog/index.ts';
import { only, resolvePageData } from './load.ts';
import { openStore, storeConfig } from '../../db/index.ts';
import type { Row } from '../stores/source.ts';

const manifests = import.meta.glob<unknown>('/skills/*.json', { eager: true, import: 'default' });
const pages = import.meta.glob<unknown>('/skills/*/*.json', { eager: true, import: 'default' });

export type LessonPage = { spec: PageSpec; data: Record<string, Row[]>; toc: TocEntry[]; hydrate: boolean };

export type Lesson = LessonSpec & {
  track: number;
  slug: string;
  href: string;
  /** Catalog-built lesson (skills/<skill>/<slug>.json). */
  page?: LessonPage;
  /** Prebuilt app route, when the lesson has no page spec. */
  appUrl?: string;
};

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
  /** Lessons unlock as their deps are passed (see lib/progress). */
  gated: boolean;
  tracks: { title: string; lessons: { id: string; title: string; href: string; ready: boolean; deps: string[] }[] }[];
};

type Source = { manifests: [string, unknown][]; lesson(skill: string, slug: string): unknown };

/** Manifests and lesson specs: repo files (glob) for the file driver, else one read of the store per build. */
let source: Promise<Source> | undefined;
function sourceOf(): Promise<Source> {
  source ??= (async () => {
    const config = storeConfig();
    if (config.driver === 'file') {
      return {
        manifests: Object.entries(manifests).map(([file, json]) => [file.split('/').pop()!.replace(/\.json$/, ''), json]),
        lesson: (skill, slug) => pages[`/skills/${skill}/${slug}.json`],
      };
    }
    const store = await openStore(config);
    try {
      const all = (await Promise.all((await store.listSkills()).map((m) => store.getSkill(m.id)))).flatMap((s) => (s ? [s] : []));
      const byId = new Map(all.map((s) => [s.id, s.skill]));
      return {
        manifests: all.map((s) => [s.id, s.skill.manifest]),
        lesson: (skill, slug) => byId.get(skill)?.lessons[slug],
      };
    } finally {
      await store.close();
    }
  })();
  return source;
}

function loadPage(src: Source, skill: string, slug: string): LessonPage | undefined {
  const json = src.lesson(skill, slug);
  if (json === undefined) return undefined;
  const result = validatePage(json);
  if (!result.ok) throw new Error(`skills/${skill}/${slug}.json invalid:\n  ${result.errors.join('\n  ')}`);
  const data = resolvePageData(`skills/${skill}/${slug}`, result.page.data);
  const spec = process.env.MOCKKIT_SHOW_HIDDEN === '1' ? result.page : { ...result.page, body: publishedBody(result.page.body) };
  return { spec, data, toc: tocOf(spec), hydrate: Object.keys(data).length > 0 || usesInteractive(spec.body) };
}

export async function loadSkills(base: string): Promise<Skill[]> {
  if (only()) return []; // single-page build (MCP / scripts/page.ts build <id>)
  const src = await sourceOf();
  return src.manifests.map(([id, json]) => {
    const result = validateSkill(json);
    if (!result.ok) throw new Error(`skills/${id}.json invalid:\n  ${result.errors.join('\n  ')}`);
    const spec = result.skill;
    const href = `${base}skills/${id}/`;
    const lessons = lessonsOf(spec).map((l) => {
      const slug = lessonSlug(l.id);
      const page = loadPage(src, id, slug);
      return {
        ...l,
        // A lesson without a page spec or app shows as "Sắp có"; `npm run check` reports it.
        ready: l.ready && (!!page || !!spec.app),
        slug,
        href: `${href}${slug}/`,
        page,
        // `embed` hides the app's own menu link; the hash is the app's lesson route.
        appUrl: !page && spec.app ? `${base}skills/${id}/${spec.app}?embed#/${encodeURIComponent(l.id)}` : undefined,
      };
    });
    return { id, spec, href, lessons };
  }).sort((a, b) => a.spec.title.localeCompare(b.spec.title));
}

export function navOf(skills: Skill[]): SkillNav[] {
  return skills.map((s) => ({
    id: s.id,
    title: s.spec.title,
    href: s.href,
    gated: !!s.spec.gated,
    tracks: s.spec.tracks.map((t, i) => ({
      title: t.title,
      lessons: s.lessons.filter((l) => l.track === i).map(({ id, title, href, ready, deps }) => ({ id, title, href, ready, deps })),
    })),
  }));
}
