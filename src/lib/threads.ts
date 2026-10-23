// A tiny scheduler for the Threads block: threads made of instruction-level steps (load var → r,
// add n to r, store r → var, lock / unlock a mutex), run one step at a time in any order.
// Also enumerates every interleaving, so a page can say how many orders go wrong.

export type ThreadOp = 'load' | 'add' | 'store' | 'lock' | 'unlock';
export type ThreadStep = { op: ThreadOp; var?: string; value?: number };
export type ThreadProgram = { vars: Record<string, number>; threads: { name: string; steps: ThreadStep[] }[] };

export type ThreadState = {
  vars: Record<string, number>;
  /** Per-thread register r. */
  regs: number[];
  /** Next step index of each thread. */
  pc: number[];
  /** Mutex → index of the owning thread. */
  owner: Record<string, number>;
  /** Writes so far per var, and the version each thread saw at its last load (to spot lost updates). */
  version: Record<string, number>;
  seen: Record<string, number>[];
  /** Thread that wrote each var last. */
  writer: Record<string, number>;
};

export type ThreadEvent = {
  thread: number;
  step: number;
  label: string;
  /** store only: the thread whose write this store overwrote without having seen it (lost update). */
  overwrote?: number;
};

export function stepLabel(s: ThreadStep): string {
  switch (s.op) {
    case 'load': return `load ${s.var} → r`;
    case 'add': return `r ${(s.value ?? 0) < 0 ? '−' : '+'}= ${Math.abs(s.value ?? 0)}`;
    case 'store': return `store r → ${s.var}`;
    case 'lock': return `lock ${s.var}`;
    case 'unlock': return `unlock ${s.var}`;
  }
}

export function initial(p: ThreadProgram): ThreadState {
  return {
    vars: { ...p.vars },
    regs: p.threads.map(() => 0),
    pc: p.threads.map(() => 0),
    owner: {},
    version: Object.fromEntries(Object.keys(p.vars).map((v) => [v, 0])),
    seen: p.threads.map(() => ({})),
    writer: {},
  };
}

export const done = (p: ThreadProgram, s: ThreadState, t: number) => s.pc[t] >= p.threads[t].steps.length;
export const allDone = (p: ThreadProgram, s: ThreadState) => p.threads.every((_, t) => done(p, s, t));

/** Mutex the thread waits for (its next step is a lock held by another thread). */
export function waitingFor(p: ThreadProgram, s: ThreadState, t: number): string | undefined {
  const next = p.threads[t].steps[s.pc[t]];
  if (!next || next.op !== 'lock') return undefined;
  const o = s.owner[next.var!];
  return o !== undefined && o !== t ? next.var : undefined;
}

export const canRun = (p: ThreadProgram, s: ThreadState, t: number) => !done(p, s, t) && waitingFor(p, s, t) === undefined;
export const runnable = (p: ThreadProgram, s: ThreadState) => p.threads.map((_, t) => t).filter((t) => canRun(p, s, t));
/** Some thread unfinished and none can move. */
export const deadlocked = (p: ThreadProgram, s: ThreadState) => !allDone(p, s) && runnable(p, s).length === 0;

export function holds(s: ThreadState, t: number): string[] {
  return Object.entries(s.owner).filter(([, o]) => o === t).map(([m]) => m);
}

/** Runs the next step of thread t (caller checks canRun). */
export function step(p: ThreadProgram, s: ThreadState, t: number): { state: ThreadState; event: ThreadEvent } {
  const at = s.pc[t];
  const st = p.threads[t].steps[at];
  const n: ThreadState = {
    vars: { ...s.vars }, regs: [...s.regs], pc: [...s.pc], owner: { ...s.owner },
    version: { ...s.version }, seen: s.seen.map((x) => ({ ...x })), writer: { ...s.writer },
  };
  const event: ThreadEvent = { thread: t, step: at, label: stepLabel(st) };
  switch (st.op) {
    case 'load':
      n.regs[t] = n.vars[st.var!];
      n.seen[t][st.var!] = n.version[st.var!];
      break;
    case 'add':
      n.regs[t] += st.value ?? 0;
      break;
    case 'store': {
      const v = st.var!;
      if (n.seen[t][v] !== undefined && n.seen[t][v] !== n.version[v]) event.overwrote = n.writer[v];
      n.vars[v] = n.regs[t];
      n.version[v] += 1;
      n.writer[v] = t;
      break;
    }
    case 'lock':
      n.owner[st.var!] = t;
      break;
    case 'unlock':
      if (n.owner[st.var!] === t) delete n.owner[st.var!];
      break;
  }
  n.pc[t] += 1;
  return { state: n, event };
}

/** Replays a schedule (thread indexes); stops early if a scheduled thread cannot run. */
export function replay(p: ThreadProgram, schedule: number[]): { states: ThreadState[]; events: ThreadEvent[] } {
  const states = [initial(p)];
  const events: ThreadEvent[] = [];
  for (const t of schedule) {
    const s = states[states.length - 1];
    if (!canRun(p, s, t)) break;
    const r = step(p, s, t);
    states.push(r.state);
    events.push(r.event);
  }
  return { states, events };
}

export const sameVars = (a: Record<string, number>, b: Record<string, number>) => Object.entries(b).every(([k, v]) => a[k] === v);

/** True when a finished / stuck state is the failure the exercise asks for. */
export function isFailure(p: ThreadProgram, s: ThreadState, goal: 'race' | 'deadlock', expect?: Record<string, number>): boolean {
  if (goal === 'deadlock') return deadlocked(p, s);
  return allDone(p, s) && !!expect && !sameVars(s.vars, expect);
}

/**
 * Every complete interleaving (a path from the start to all-done or stuck), counted with memoisation
 * on the state, and how many of them end in the failure.
 */
export function enumerate(p: ThreadProgram, goal: 'race' | 'deadlock', expect?: Record<string, number>): { total: number; bad: number } {
  const memo = new Map<string, { total: number; bad: number }>();
  const key = (s: ThreadState) => JSON.stringify([s.vars, s.regs, s.pc, s.owner]);
  const walk = (s: ThreadState): { total: number; bad: number } => {
    const k = key(s);
    const hit = memo.get(k);
    if (hit) return hit;
    const next = runnable(p, s);
    let r: { total: number; bad: number };
    if (next.length === 0) r = { total: 1, bad: isFailure(p, s, goal, expect) ? 1 : 0 };
    else {
      r = { total: 0, bad: 0 };
      for (const t of next) {
        const sub = walk(step(p, s, t).state);
        r.total += sub.total;
        r.bad += sub.bad;
      }
    }
    memo.set(k, r);
    return r;
  };
  return walk(initial(p));
}

/** Wait-for edges of a stuck state (waiting thread → owner of the mutex it waits for) and one cycle, if any. */
export function waitGraph(p: ThreadProgram, s: ThreadState): { edges: { from: number; to: number; mutex: string }[]; cycle: number[] } {
  const edges = p.threads.flatMap((_, t) => {
    const m = waitingFor(p, s, t);
    return m === undefined ? [] : [{ from: t, to: s.owner[m], mutex: m }];
  });
  const next = new Map(edges.map((e) => [e.from, e.to]));
  for (const start of next.keys()) {
    const path: number[] = [];
    let cur: number | undefined = start;
    while (cur !== undefined && !path.includes(cur)) {
      path.push(cur);
      cur = next.get(cur);
    }
    if (cur !== undefined) return { edges, cycle: path.slice(path.indexOf(cur)) };
  }
  return { edges, cycle: [] };
}
