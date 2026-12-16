// DataTable view state: multi-column sort, shown / hidden columns and column widths. Pure, testable; the block only renders it.
//   sort   = ordered keys, first = primary. Click a header: that column alone (asc → desc → off);
//            shift+click: add it as the next key, or cycle it in place (asc → desc → removed).
//   hidden = column keys not shown (at least one column always stays).
//   widths = px per column key the user resized (drag a header edge); absent = automatic width.
type Row = Record<string, unknown>; // a source row (stores/source.ts), restated: lib/ does not import stores

export type SortDir = 'asc' | 'desc';
export type SortKey = { key: string; dir: SortDir };
export type TableCol = { key: string; label: string; format?: string };
export type TableView = { sort: SortKey[]; hidden: string[]; widths: Record<string, number> };

/** Narrowest / widest a resized column may be (px). */
export const COL_MIN = 48;
export const COL_MAX = 1200;
const clampWidth = (px: number) => Math.round(Math.min(COL_MAX, Math.max(COL_MIN, px)));

/** Set one column's width (clamped to COL_MIN..COL_MAX); a non-finite value is ignored. */
export const setWidth = (widths: Record<string, number>, key: string, px: number): Record<string, number> =>
  Number.isFinite(px) ? { ...widths, [key]: clampWidth(px) } : widths;

/** Back to automatic width for one column (double-click on its handle) or for all of them (no key). */
export const resetWidth = (widths: Record<string, number>, key?: string): Record<string, number> =>
  key == null ? {} : Object.fromEntries(Object.entries(widths).filter(([k]) => k !== key));

/** Widths to start a drag from: the measured px of every shown column that has none yet (so that resizing one
 *  column does not let the browser reflow the others), the ones already set kept. */
export const freezeWidths = (widths: Record<string, number>, measured: Record<string, number>): Record<string, number> => {
  const out = { ...widths };
  for (const [k, px] of Object.entries(measured)) if (out[k] == null && Number.isFinite(px) && px > 0) out[k] = clampWidth(px);
  return out;
};

/** Next sort after activating the header of `key`; `add` = shift+click / shift+Enter (multi-column). */
export function toggleSort(sort: SortKey[], key: string, add = false): SortKey[] {
  const at = sort.findIndex((s) => s.key === key);
  if (!add) {
    // sorted by this column alone → cycle it; anything else (other columns, or a multi-column sort) → this one, asc
    if (at !== 0 || sort.length > 1) return [{ key, dir: 'asc' }];
    return sort[0].dir === 'asc' ? [{ key, dir: 'desc' }] : [];
  }
  if (at === -1) return [...sort, { key, dir: 'asc' }];
  return sort[at].dir === 'asc' ? sort.map((s, i) => (i === at ? { key, dir: 'desc' } : s)) : sort.filter((_, i) => i !== at);
}

/** Flip one key's direction, keeping its priority. */
export const flipSort = (sort: SortKey[], key: string): SortKey[] =>
  sort.map((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : s));

export const removeSort = (sort: SortKey[], key: string): SortKey[] => sort.filter((s) => s.key !== key);

/** Add `key` as the lowest-priority key (no-op if already sorted by it). */
export const addSort = (sort: SortKey[], key: string, dir: SortDir = 'asc'): SortKey[] =>
  sort.some((s) => s.key === key) ? sort : [...sort, { key, dir }];

const empty = (v: unknown) => v == null || (typeof v === 'string' && v.trim() === '');
const asNumber = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/\s+/g, '');
  if (!/^[-+]?(\d+([.,]\d+)?|\.\d+)%?$/.test(t)) return null;
  const n = Number(t.replace('%', '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const ISO = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const asDate = (v: unknown, format?: string): number | null => {
  if (v instanceof Date) return v.getTime();
  if (typeof v !== 'string') return null;
  if (!ISO.test(v.trim()) && format !== 'date') return null;
  const iso = v.trim().replace(' ', 'T');
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00` : iso); // date only = local midnight, like times beside it
  return Number.isFinite(t) ? t : null;
};
const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

/** Compare two cell values ascending: numbers as numbers, ISO dates (or format date) by time, the rest as text
 *  (Vietnamese collation, digits inside text by value). Empty values are not ordered here: sortRows puts them last. */
export function compareValues(a: unknown, b: unknown, format?: string): number {
  const na = asNumber(a); const nb = asNumber(b);
  if (na != null && nb != null) return na - nb;
  const da = asDate(a, format); const db = asDate(b, format);
  if (da != null && db != null) return da - db;
  return collator.compare(String(a), String(b));
}

/** Rows ordered by every key in turn (stable: equal rows keep the source order). Empty cells go last in both
 *  directions. Returns the same array when there is nothing to sort, a new one otherwise. */
export function sortRows<R extends Row>(rows: R[], sort: SortKey[], cols: TableCol[] = []): R[] {
  if (!sort.length) return rows;
  const fmt = new Map(cols.map((c) => [c.key, c.format]));
  return rows
    .map((row, i) => ({ row, i }))
    .sort((x, y) => {
      for (const { key, dir } of sort) {
        const a = x.row[key]; const b = y.row[key];
        const ea = empty(a); const eb = empty(b);
        if (ea || eb) { if (ea && eb) continue; return ea ? 1 : -1; }
        const c = compareValues(a, b, fmt.get(key));
        if (c) return dir === 'asc' ? c : -c;
      }
      return x.i - y.i;
    })
    .map((x) => x.row);
}

/** Columns to draw, in spec order. */
export const shownCols = <C extends TableCol>(cols: C[], hidden: string[]): C[] => {
  const shown = cols.filter((c) => !hidden.includes(c.key));
  return shown.length ? shown : cols.slice(0, 1);
};

/** Show / hide one column; hiding the last shown column is refused (returns the same list). */
export function toggleCol(cols: TableCol[], hidden: string[], key: string): string[] {
  if (hidden.includes(key)) return hidden.filter((k) => k !== key);
  if (cols.filter((c) => !hidden.includes(c.key) && c.key !== key).length === 0) return hidden;
  return [...hidden, key];
}

/** Starting view from the spec: sortBy (default direction asc) and hiddenCols, unknown keys dropped; widths of
 *  unknown columns dropped, the rest clamped. */
export function initialView(cols: TableCol[], sortBy: { key: string; dir?: SortDir }[] = [], hiddenCols: string[] = [], widths: Record<string, number> = {}): TableView {
  const keys = new Set(cols.map((c) => c.key));
  const sort: SortKey[] = [];
  for (const s of sortBy) if (keys.has(s.key) && !sort.some((x) => x.key === s.key)) sort.push({ key: s.key, dir: s.dir ?? 'asc' });
  let hidden = [...new Set(hiddenCols.filter((k) => keys.has(k)))];
  if (hidden.length >= cols.length) hidden = hidden.slice(1);
  const w: Record<string, number> = {};
  for (const [k, px] of Object.entries(widths)) if (keys.has(k) && typeof px === 'number' && Number.isFinite(px)) w[k] = clampWidth(px);
  return { sort, hidden, widths: w };
}

/** localStorage value of a view (versioned; widths only when some are set, so older values read the same). */
export const encodeView = (v: TableView): string =>
  JSON.stringify({ v: 1, sort: v.sort, hidden: v.hidden, ...(Object.keys(v.widths ?? {}).length ? { widths: v.widths } : {}) });

/** A stored view checked against the current columns; null when missing, unreadable or of another version. */
export function decodeView(raw: string | null | undefined, cols: TableCol[]): TableView | null {
  if (!raw) return null;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || typeof data !== 'object' || (data as { v?: unknown }).v !== 1) return null;
  const { sort, hidden, widths } = data as { sort?: unknown; hidden?: unknown; widths?: unknown };
  const sortBy = Array.isArray(sort)
    ? sort.filter((s): s is SortKey => !!s && typeof s.key === 'string' && (s.dir === 'asc' || s.dir === 'desc'))
    : [];
  const hiddenCols = Array.isArray(hidden) ? hidden.filter((k): k is string => typeof k === 'string') : [];
  const w = widths && typeof widths === 'object' && !Array.isArray(widths) ? (widths as Record<string, number>) : {};
  return initialView(cols, sortBy, hiddenCols, w);
}

/** Words for one sort key ("Phiên giảm dần"), for labels and the live region. */
export const describeSort = (sort: SortKey[], cols: TableCol[]): string =>
  sort.map((s) => `${cols.find((c) => c.key === s.key)?.label ?? s.key} ${s.dir === 'asc' ? 'tăng dần' : 'giảm dần'}`).join(', ');

// ── paging (pageSize): only one page of the sorted, filtered rows is drawn ──
/** Number of pages (at least 1, so an empty table still has page 1). */
export const pageCount = (rows: number, size: number): number => Math.max(1, Math.ceil(rows / Math.max(1, size)));

/** A page index (0-based) kept inside 0..pageCount-1. */
export const clampPage = (page: number, rows: number, size: number): number =>
  Math.min(Math.max(0, Math.floor(page) || 0), pageCount(rows, size) - 1);

/** Rows of one page; the first / last row number (1-based) for the "1–50 / 2 873" label. */
export function pageOf<R>(rows: R[], page: number, size: number): { rows: R[]; page: number; pages: number; from: number; to: number } {
  const p = clampPage(page, rows.length, size);
  const start = p * size;
  const slice = rows.slice(start, start + size);
  return { rows: slice, page: p, pages: pageCount(rows.length, size), from: slice.length ? start + 1 : 0, to: start + slice.length };
}

/** Stable keys for a keyed list of row objects: the same object keeps its key across renders (a poll that only
 *  prepends rows then moves DOM instead of rewriting every cell); a repeated object gets "#n" so keys stay unique. */
export function rowKeys(rows: object[], ids: WeakMap<object, number>, next: { n: number }): string[] {
  const seen = new Map<number, number>();
  return rows.map((r) => {
    let id = ids.get(r);
    if (id == null) { id = ++next.n; ids.set(r, id); }
    const k = seen.get(id) ?? 0;
    seen.set(id, k + 1);
    return k ? `${id}#${k}` : String(id);
  });
}
