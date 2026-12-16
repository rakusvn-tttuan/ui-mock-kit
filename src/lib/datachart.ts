// Rows of a data source → what the DataChart block draws: ordered labels and one number per series. Pure, testable.
type Row = Record<string, unknown>; // a source row (stores/source.ts), restated: lib/ does not import stores

export type ChartKind = 'bar' | 'column' | 'stack' | 'line' | 'scatter';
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

// ── scatter ───────────────────────────────────────────────────────────────
export type ScatterPoint = { x: number; y: number; size?: number; label: string; cat?: string; row: number };

const real = (v: unknown): number | null => {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace('%', ''));
  return Number.isFinite(n) ? n : null;
};

/** One point per row with a numeric x and y (rows missing either are skipped); size / label / category when asked. */
export function scatterPoints(rows: Row[], o: { x: string; y: string; size?: string; label?: string; color?: string }): ScatterPoint[] {
  const out: ScatterPoint[] = [];
  rows.forEach((r, i) => {
    const x = real(r[o.x]); const y = real(r[o.y]);
    if (x == null || y == null) return;
    const p: ScatterPoint = { x, y, label: String((o.label ? r[o.label] : undefined) ?? ''), row: i };
    if (o.size) p.size = Math.max(0, real(r[o.size]) ?? 0);
    if (o.color) p.cat = String(r[o.color] ?? '') || '—';
    out.push(p);
  });
  return out;
}

export const OTHER = 'khác';

/** Colour categories: every value when there are at most `slots`, else the most frequent slots-1 + OTHER.
 *  Order: by count (high first), then name. Returns the legend order and a value → category lookup. */
export function scatterCategories(points: ScatterPoint[], slots = 6): { cats: string[]; of: (v?: string) => string } {
  const count = new Map<string, number>();
  for (const p of points) if (p.cat != null) count.set(p.cat, (count.get(p.cat) ?? 0) + 1);
  const all = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c]) => c);
  if (all.length <= slots) return { cats: all, of: (v) => v ?? '' };
  const keep = new Set(all.slice(0, slots - 1));
  return { cats: [...keep, OTHER], of: (v) => (v != null && keep.has(v) ? v : OTHER) };
}

/** Median of numbers (mean of the middle two for an even count); NaN for none. */
export function median(values: number[]): number {
  if (!values.length) return Number.NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Axis extent of scatter values: [min, max], widened when flat; 0 kept in view when all values are ≥ 0 and the
 *  minimum is under a quarter of the maximum (counts, percentages), otherwise the axis starts near the data. */
export function scatterExtent(values: number[]): [number, number] {
  if (!values.length) return [0, 1];
  let lo = Math.min(...values); let hi = Math.max(...values);
  if (lo === hi) { const d = Math.abs(lo) || 1; lo -= d / 2; hi += d / 2; }
  if (lo >= 0 && lo < hi * 0.25) lo = 0;
  return [lo, hi];
}

/** Bubble radius by area (sqrt): the biggest size → rMax, zero → rMin. */
export function radiusScale(sizes: number[], rMin = 4, rMax = 18): (v?: number) => number {
  const max = Math.max(0, ...sizes);
  return (v) => (v == null || max <= 0 ? rMin + (rMax - rMin) * 0.25 : rMin + (rMax - rMin) * Math.sqrt(Math.max(0, v) / max));
}
