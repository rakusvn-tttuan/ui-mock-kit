// Bisecting an ordered list (commits, pipeline checkpoints…) for the first failing item.
// Item 0 is known good and the last item known bad; the first failing item lies in (good, bad].
// Pure state machine shared by the Bisect block and its tests.

export type BisectResult = 'good' | 'bad' | 'skip';

export type BisectState = {
  /** Highest index known good. */
  good: number;
  /** Lowest index known bad. */
  bad: number;
  /** Indices that could not be tested. */
  skipped: number[];
};

export const initBisect = (n: number): BisectState => ({ good: 0, bad: n - 1, skipped: [] });

/** What testing item `i` reports: bad from `firstBad` on, unless the item cannot be tested. */
export function testAt(i: number, firstBad: number, skip: number[]): BisectResult {
  if (skip.includes(i)) return 'skip';
  return i >= firstBad ? 'bad' : 'good';
}

export function mark(s: BisectState, i: number, result: BisectResult): BisectState {
  if (result === 'skip') return s.skipped.includes(i) ? s : { ...s, skipped: [...s.skipped, i] };
  if (result === 'good') return i > s.good && i < s.bad ? { ...s, good: i } : s;
  return i > s.good && i < s.bad ? { ...s, bad: i } : s;
}

/** Items that can still be the first failing one: (good, bad]. */
export const suspects = (s: BisectState) => Array.from({ length: s.bad - s.good }, (_, k) => s.good + 1 + k);

/** Items strictly between good and bad that can still be tested. */
export const testable = (s: BisectState) => suspects(s).filter((i) => i !== s.bad && !s.skipped.includes(i));

/** Next item to test: the testable item closest to the middle of the range (what `git bisect` suggests). */
export function midpoint(s: BisectState): number | null {
  const t = testable(s);
  if (t.length === 0) return null;
  const mid = (s.good + s.bad) / 2;
  return t.reduce((best, i) => (Math.abs(i - mid) < Math.abs(best - mid) ? i : best), t[0]);
}

/** Nothing left to test: `bad` is the answer, or one of the skipped items before it. */
export const isDone = (s: BisectState) => testable(s).length === 0;

/** Tests an optimal search needs with no skips: ⌈log₂(n − 1)⌉ for n − 1 suspects. */
export const optimalTests = (n: number) => Math.ceil(Math.log2(Math.max(1, n - 1)));

/** Runs the whole search like `git bisect run`; returns the tested indices in order and the final state. */
export function autoBisect(n: number, firstBad: number, skip: number[] = []) {
  let s = initBisect(n);
  const tested: { i: number; result: BisectResult }[] = [];
  for (let i = midpoint(s); i !== null; i = midpoint(s)) {
    const result = testAt(i, firstBad, skip);
    tested.push({ i, result });
    s = mark(s, i, result);
  }
  return { tested, state: s };
}
