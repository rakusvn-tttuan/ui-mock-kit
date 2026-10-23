// Debugger operations over a recorded run (DebugTrace block). Each event = the line about to run plus
// every frame's locals (innermost last), so stepping is pure index arithmetic on the trace:
// step into = next event, step over = next event at the same or a shallower depth, step out = next shallower.

export type TraceFrame = { fn: string; vars: Record<string, string> };
export type TraceEvent = { line: number; stack: TraceFrame[] };

/** A watched variable: `name` in the frame of function `fn` at stack `depth` (1 = outermost). */
export type Watch = { depth: number; fn: string; name: string };

export type Stop = { at: number; reason: 'step' | 'breakpoint' | 'watch' | 'end' };

const depth = (e: TraceEvent) => e.stack.length;

export function stepInto(trace: TraceEvent[], at: number): Stop {
  return at + 1 < trace.length ? { at: at + 1, reason: 'step' } : { at, reason: 'end' };
}

export function stepOver(trace: TraceEvent[], at: number): Stop {
  const d = depth(trace[at]);
  for (let j = at + 1; j < trace.length; j++) if (depth(trace[j]) <= d) return { at: j, reason: 'step' };
  return { at: trace.length - 1, reason: 'end' };
}

export function stepOut(trace: TraceEvent[], at: number): Stop {
  const d = depth(trace[at]);
  for (let j = at + 1; j < trace.length; j++) if (depth(trace[j]) < d) return { at: j, reason: 'step' };
  return { at: trace.length - 1, reason: 'end' };
}

/** Value of a watch at an event; undefined when its frame is not on the stack or the var is not set yet. */
export function watchValue(e: TraceEvent, w: Watch): string | undefined {
  const f = e.stack[w.depth - 1];
  return f && f.fn === w.fn ? f.vars[w.name] : undefined;
}

/**
 * Continue: run until the next breakpoint line, or until a watched value changes between two events
 * (the line that changed it is the previous event's line), or the end.
 */
export function cont(trace: TraceEvent[], at: number, breakpoints: Iterable<number>, watches: Watch[] = []): Stop {
  const bps = new Set(breakpoints);
  for (let j = at + 1; j < trace.length; j++) {
    if (watches.some((w) => {
      const before = watchValue(trace[j - 1], w);
      const now = watchValue(trace[j], w);
      return before !== undefined && now !== undefined && before !== now;
    })) return { at: j, reason: 'watch' };
    if (bps.has(trace[j].line)) return { at: j, reason: 'breakpoint' };
  }
  return { at: trace.length - 1, reason: 'end' };
}

/** Variables whose value differs between two consecutive events, per frame depth: what the last line changed. */
export function changed(trace: TraceEvent[], at: number): { depth: number; name: string }[] {
  if (at <= 0) return [];
  const prev = trace[at - 1];
  const now = trace[at];
  const out: { depth: number; name: string }[] = [];
  now.stack.forEach((f, i) => {
    const p = prev.stack[i];
    for (const [k, v] of Object.entries(f.vars)) if (!p || p.fn !== f.fn || p.vars[k] !== v) out.push({ depth: i + 1, name: k });
  });
  return out;
}
