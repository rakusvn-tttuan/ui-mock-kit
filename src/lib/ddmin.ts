// Delta debugging (Zeller's ddmin) over a list of item ids, plus the helpers the Reduce block grades with.
// `fails(set)` = the test fails (the bug shows) on that subset. Results are cached, so no subset runs twice.

/** True when every id of some culprit set is present. */
export const failsWith = (present: string[], culprits: string[][]) => culprits.some((set) => set.every((id) => present.includes(id)));

function split<T>(xs: T[], n: number): T[][] {
  const parts: T[][] = [];
  let start = 0;
  for (let k = 0; k < n; k++) {
    const end = start + Math.floor((xs.length - start) / (n - k));
    parts.push(xs.slice(start, end));
    start = end;
  }
  return parts.filter((p) => p.length > 0);
}

/** Minimises a failing input; returns the 1-minimal subset and how many distinct test runs it took. */
export function ddmin(items: string[], fails: (set: string[]) => boolean): { result: string[]; runs: number } {
  const cache = new Map<string, boolean>();
  const run = (set: string[]) => {
    const key = set.join('\u0000');
    if (!cache.has(key)) cache.set(key, fails(set));
    return cache.get(key)!;
  };
  let current = [...items];
  run(current);
  let n = 2;
  while (current.length >= 2) {
    const parts = split(current, n);
    const failingPart = parts.find((p) => run(p));
    if (failingPart) {
      current = failingPart;
      n = 2;
      continue;
    }
    const complements = parts.map((p) => current.filter((x) => !p.includes(x)));
    const failingComplement = n > 2 ? complements.find((c) => run(c)) : undefined;
    if (failingComplement) {
      current = failingComplement;
      n = Math.max(n - 1, 2);
      continue;
    }
    if (n >= current.length) break;
    n = Math.min(current.length, n * 2);
  }
  return { result: current, runs: cache.size };
}

/** Fails, and removing any single item makes it pass. */
export const isOneMinimal = (set: string[], fails: (set: string[]) => boolean) =>
  fails(set) && set.every((id) => !fails(set.filter((x) => x !== id)));
