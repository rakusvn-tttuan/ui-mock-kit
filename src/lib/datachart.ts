// Rows of a data source → what the DataChart block draws: ordered labels and one number per series. Pure, testable.
type Row = Record<string, unknown>; // a source row (stores/source.ts), restated: lib/ does not import stores

export type ChartKind = 'bar' | 'column' | 'stack' | 'line';
export type ChartOrder = 'data' | 'x' | 'value';
export type ChartPoint = { label: string; values: number[]; total: number };

const num = (v: unknown) => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? n : 0; };
const cmpX = (a: string, b: string) => {
  const na = Number(a); const nb = Number(b);
  return Number.isFinite(na) && Number.isFinite(nb) && a !== '' && b !== '' ? na - nb : a.localeCompare(b);
};

/** Default order: a ranking (bar) by value, high first; anything over x (column, stack, line) by x, ascending. */
export const defaultOrder = (kind: ChartKind): ChartOrder => (kind === 'bar' ? 'value' : 'x');

export function chartPoints(rows: Row[], o: { kind: ChartKind; x: string; series: { field: string }[]; order?: ChartOrder; limit?: number }): ChartPoint[] {
  const pts = rows.map((r) => {
    const values = o.series.map((s) => num(r[s.field]));
    return { label: String(r[o.x] ?? ''), values, total: values.reduce((a, b) => a + b, 0) };
  });
  const order = o.order ?? defaultOrder(o.kind);
  if (order === 'value') pts.sort((a, b) => b.total - a.total);
  if (order === 'x') pts.sort((a, b) => cmpX(a.label, b.label));
  // a ranking keeps its top N; a series over x keeps the latest N
  const limit = o.limit ?? (o.kind === 'bar' ? 10 : undefined);
  if (limit && pts.length > limit) return order === 'x' ? pts.slice(-limit) : pts.slice(0, limit);
  return pts;
}

/** Largest value the value axis must reach: the stacked total for stacks, the biggest single value otherwise. */
export function chartMax(points: ChartPoint[], kind: ChartKind, target?: number): number {
  const m = Math.max(0, ...points.map((p) => (kind === 'stack' ? p.total : Math.max(0, ...p.values))));
  return Math.max(m, target ?? 0);
}

/** Path of a bar with a 4px rounded data end and a square end on the baseline. */
export function barPath(x: number, y: number, w: number, h: number, end: 'top' | 'right', r = 4): string {
  const rr = Math.max(0, Math.min(r, end === 'top' ? w / 2 : h / 2, end === 'top' ? h : w));
  if (end === 'top') {
    return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
  }
  return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`;
}

export const fmtValue = (v: number, unit?: 'number' | 'pct') =>
  unit === 'pct' ? `${Math.round(v)}%` : Math.round(v).toLocaleString('en');
