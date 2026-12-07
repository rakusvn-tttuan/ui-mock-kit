// A page store that reports every write (pages, assets, skills, project items), so a server can rebuild what
// depends on the store — the container rebuilds its site (home page, lists) after agents or the page builder
// change something. Reads pass through untouched.
import type { PageStore } from './types.ts';

const WRITES = ['put', 'remove', 'setSetting', 'putAsset', 'putSkill', 'removeSkill', 'putSkillFile', 'putItem', 'removeItem'] as const;
export type StoreWrite = (typeof WRITES)[number];

export function watchStore(store: PageStore, onWrite: (op: StoreWrite) => void): PageStore {
  const watched = Object.create(store) as PageStore;
  for (const op of WRITES) {
    const original = store[op].bind(store) as (...args: unknown[]) => Promise<unknown>;
    (watched as unknown as Record<string, unknown>)[op] = async (...args: unknown[]) => {
      const result = await original(...args);
      if (!(op === 'remove' || op === 'removeSkill' || op === 'removeItem') || result !== false) onWrite(op);
      return result;
    };
  }
  return watched;
}

/** Calls fn once writes have been quiet for `ms`; a write during a run schedules one more run after it. */
export function debounced(fn: () => Promise<unknown>, ms: number): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let again = false;
  const run = async () => {
    if (running) { again = true; return; }
    running = true;
    try { await fn(); } catch (e) { console.error(e); }
    running = false;
    if (again) { again = false; schedule(); }
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(run, ms); timer.unref?.(); };
  return schedule;
}
