// Lesson progress of gated skills, kept in the learner's browser: the set of passed lessons as "<skill>/<lesson id>".
// A lesson of a gated skill opens once every lesson in its deps is passed; a lesson is passed by reaching the
// pass mark of a Quiz on its page. Pure helpers shared by the Quiz block, the skill layout script and the tests.

export const PROGRESS_KEY = 'skills-progress';

export const lessonKey = (skill: string, lesson: string) => `${skill}/${lesson}`;

/** Stored value → set of passed lesson keys; anything unreadable counts as no progress. */
export function parseProgress(raw: string | null): Set<string> {
  try {
    const list: unknown = JSON.parse(raw ?? '[]');
    return new Set(Array.isArray(list) ? list.filter((k): k is string => typeof k === 'string') : []);
  } catch {
    return new Set();
  }
}

export const serializeProgress = (passed: Set<string>) => JSON.stringify([...passed].sort());

/** Deps (lesson ids of the same skill) that are not passed yet; empty = the lesson is open. */
export const missingDeps = (skill: string, deps: string[], passed: Set<string>) =>
  deps.filter((d) => !passed.has(lessonKey(skill, d)));

/** True when `right` of `total` answers reach the pass mark (percent). */
export const reachesPass = (right: number, total: number, pass: number) => total > 0 && right * 100 >= pass * total;

// Pass codes: a passed lesson shows a short code; typing it on a locked lesson (another browser, cleared storage)
// marks that lesson and every lesson it depends on as passed. The codes ship in the static pages, so like the
// lock itself they only keep honest learners on the path.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 6-character code of a lesson (FNV-1a of its key, 5 bits per character; no 0/O or 1/I). */
export function passCode(skill: string, lesson: string): string {
  let h = 0x811c9dc5;
  for (const ch of `mock-kit/${lessonKey(skill, lesson)}`) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  let code = '';
  for (let i = 0; i < 6; i++, h >>>= 5) code += CODE_ALPHABET[h & 31];
  return code;
}

/** What the learner typed → comparable code: case, spaces and dashes do not matter. */
export const normalizeCode = (input: string) => input.toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * Keys of the lesson whose code is `input` and of all its deps (transitively), or [] when no lesson of the skill
 * has that code. `deps` maps every lesson id of the skill to its deps.
 */
export function unlockByCode(skill: string, input: string, deps: Map<string, string[]>): string[] {
  const code = normalizeCode(input);
  const hit = [...deps.keys()].find((l) => passCode(skill, l) === code);
  if (!hit) return [];
  const seen = new Set<string>();
  const visit = (l: string) => {
    if (seen.has(l)) return;
    seen.add(l);
    (deps.get(l) ?? []).forEach(visit);
  };
  visit(hit);
  return [...seen].map((l) => lessonKey(skill, l));
}
