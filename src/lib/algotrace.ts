// Recorded algorithm states (AlgoTrace block): frames carry values and edges over from the previous
// frame when they omit them, and "do" mode checks the learner's click against the next frame's pick.

export type Key = string | number;
export type Mark = 'current' | 'compare' | 'done' | 'found' | 'visited' | 'frontier' | 'removed';

export type Frame = {
  note: string;
  values?: Key[] | Record<string, Key>;
  edges?: [string, string][];
  marks?: Record<string, Mark>;
  path?: [string, string][];
  pointers?: Record<string, Key>;
  vars?: Record<string, Key>;
  pick?: Key;
  hint?: string;
};

export type ResolvedFrame = Omit<Frame, 'values' | 'edges'> & {
  values: Key[] | Record<string, Key>;
  edges: [string, string][];
};

/** Fills in values and edges carried over from earlier frames. */
export function resolveFrames(frames: Frame[], edges: [string, string][] = []): ResolvedFrame[] {
  let values: Key[] | Record<string, Key> = {};
  let current = edges;
  return frames.map((f) => {
    if (f.values !== undefined) values = f.values;
    if (f.edges !== undefined) current = f.edges;
    return { ...f, values, edges: current };
  });
}

export type DoState = { at: number; mistakes: number; wrong: Key | null; streak: number };

export const initDo = (): DoState => ({ at: 0, mistakes: 0, wrong: null, streak: 0 });

/** One click in "do" mode: right → advance to the next frame; wrong → count it (and remember it for feedback). */
export function click(s: DoState, frames: Frame[], key: Key): DoState {
  const next = frames[s.at + 1];
  if (!next) return s;
  if (String(next.pick) === String(key)) return { at: s.at + 1, mistakes: s.mistakes, wrong: null, streak: 0 };
  return { ...s, mistakes: s.mistakes + 1, wrong: key, streak: s.streak + 1 };
}

export const isFinished = (s: DoState, frames: Frame[]) => s.at >= frames.length - 1;

/** Pointer names per cell / node, e.g. {3: ['lo'], 7: ['mid', 'hi']}. */
export function pointersAt(pointers: Record<string, Key> = {}): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [name, k] of Object.entries(pointers)) (out[String(k)] ??= []).push(name);
  return out;
}
