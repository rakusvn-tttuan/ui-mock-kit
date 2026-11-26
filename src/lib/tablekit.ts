// Table tools as a pure state machine: search, multi-column sort, multi-value column filters,
// hidden columns. Rows are plain text cells; the Svelte component (ui/DataGrid) only renders the result.

export type Tool = 'search' | 'sort' | 'filter' | 'columns';
export type Sort = { col: number; dir: 1 | -1 };
export type TableState = {
  query: string;
  /** In priority order: the first entry is the main sort. */
  sorts: Sort[];
  /** col → values still shown; a column without an entry shows everything. */
  filters: Record<number, string[]>;
  hidden: number[];
};
export type SortValue = string | number | null | undefined;

/** Filter label of an empty cell. */
export const EMPTY = '(trống)';

const collator = new Intl.Collator('vi', { numeric: true, sensitivity: 'base' });

export const initial = (hidden: number[] = []): TableState => ({ query: '', sorts: [], filters: {}, hidden });

/** Spec text without its inline markup, so `code`, **bold** and [links](#x) sort and filter by what is shown. */
export function plainText(text: string): string {
  return text.replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').trim();
}

/** Empty values last; numbers (and numeric strings) by value; the rest by Vietnamese collation. */
export function compare(a: SortValue, b: SortValue): number {
  const x = a == null || a === '—' ? '' : a;
  const y = b == null || b === '—' ? '' : b;
  if (x === '' || y === '') return x === y ? 0 : x === '' ? 1 : -1;
  const nx = Number(x);
  const ny = Number(y);
  if (!Number.isNaN(nx) && !Number.isNaN(ny)) return nx - ny;
  return collator.compare(String(x), String(y));
}

/**
 * Click on a header. Plain click: sort by that column only (asc → desc → off).
 * With `add` (Shift + click): add it as a secondary sort (asc → desc → removed), keeping the others.
 */
export function toggleSort(state: TableState, col: number, add = false): TableState {
  const at = state.sorts.findIndex((s) => s.col === col);
  const current = state.sorts[at];
  let sorts: Sort[];
  if (add) {
    if (!current) sorts = [...state.sorts, { col, dir: 1 }];
    else if (current.dir === 1) sorts = state.sorts.map((s) => (s.col === col ? { col, dir: -1 as const } : s));
    else sorts = state.sorts.filter((s) => s.col !== col);
  } else if (current && state.sorts.length === 1) {
    sorts = current.dir === 1 ? [{ col, dir: -1 }] : [];
  } else {
    sorts = [{ col, dir: 1 }];
  }
  return { ...state, sorts };
}

/** `values` = what stays visible in that column; null (or every value) removes the filter. */
export function setFilter(state: TableState, col: number, values: string[] | null, total?: number): TableState {
  const filters = { ...state.filters };
  if (values === null || (total !== undefined && values.length >= total)) delete filters[col];
  else filters[col] = values;
  return { ...state, filters };
}

export function toggleColumn(state: TableState, col: number): TableState {
  const hidden = state.hidden.includes(col) ? state.hidden.filter((c) => c !== col) : [...state.hidden, col];
  return { ...state, hidden };
}

/** Drop search, filters and sorts; hidden columns are a layout choice and stay. */
export const clear = (state: TableState): TableState => ({ ...initial(state.hidden) });

export const isDirty = (state: TableState) =>
  state.query.trim() !== '' || state.sorts.length > 0 || Object.keys(state.filters).length > 0;

const filterValue = (cell: string | undefined) => (cell === undefined || cell === '' || cell === '—' ? EMPTY : cell);

/** Distinct values of a column with their row counts, sorted like the column would be. */
export function valuesOf(rows: string[][], col: number): [value: string, count: number][] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const v = filterValue(row[col]);
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts].sort(([a], [b]) => compare(a === EMPTY ? '' : a, b === EMPTY ? '' : b));
}

/**
 * Indexes of the rows to show, in display order. `sortValues` lets a column sort by its raw value
 * (a number behind "1.200.000 ₫") while filters and search use the shown text.
 */
export function view(rows: string[][], state: TableState, sortValues: SortValue[][] = rows): number[] {
  const q = state.query.trim().toLowerCase();
  const filters = Object.entries(state.filters).map(([col, values]) => [Number(col), new Set(values)] as const);
  const shown = rows
    .map((_, i) => i)
    .filter((i) => {
      const row = rows[i];
      if (q && !row.some((cell) => cell.toLowerCase().includes(q))) return false;
      return filters.every(([col, values]) => values.has(filterValue(row[col])));
    });
  if (state.sorts.length === 0) return shown;
  return shown.sort((a, b) => {
    for (const { col, dir } of state.sorts) {
      const r = compare(sortValues[a]?.[col], sortValues[b]?.[col]);
      if (r) return r * dir;
    }
    return a - b;
  });
}

/** Header marker of a column: ▲ / ▼, plus its rank when several columns sort. */
export function sortMark(state: TableState, col: number): string {
  const at = state.sorts.findIndex((s) => s.col === col);
  if (at < 0) return '';
  return (state.sorts[at].dir === 1 ? '▲' : '▼') + (state.sorts.length > 1 ? at + 1 : '');
}

export function ariaSort(state: TableState, col: number): 'none' | 'ascending' | 'descending' {
  const s = state.sorts.find((x) => x.col === col);
  return !s ? 'none' : s.dir === 1 ? 'ascending' : 'descending';
}

/** "Đang hiện 12 / 165 dòng · lọc 2 cột · sắp xếp 1 cột" */
export function summary(state: TableState, shown: number, total: number): string {
  const filtered = Object.keys(state.filters).length;
  return [
    `Đang hiện ${shown} / ${total} dòng`,
    ...(filtered ? [`lọc ${filtered} cột`] : []),
    ...(state.sorts.length ? [`sắp xếp ${state.sorts.length} cột`] : []),
  ].join(' · ');
}
