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
