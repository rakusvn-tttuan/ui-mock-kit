// Table grid edits for the builder (pure, tested in table.test.ts). A row is an array of cells; a cell with
// `span` covers several columns, so row positions and column numbers differ: column edits work on columns.
export type Tone = 'danger' | 'warn' | 'success' | 'info' | 'neutral';
export type CellObj = { t: string; tone?: Tone; badge?: boolean; mono?: boolean; span?: number };
export type Cell = string | CellObj;
export type Col = string | { label: string; mono?: boolean };
export type TableProps = { cols: Col[]; rows: Cell[][] };

export const cellText = (c: Cell | undefined): string => (c === undefined ? '' : typeof c === 'string' ? c : c.t);
export const cellOpts = (c: Cell | undefined): Omit<CellObj, 't'> => (c && typeof c === 'object' ? (({ t: _, ...o }) => o)(c) : {});
export const spanOf = (c: Cell | undefined): number => (c && typeof c === 'object' && c.span ? c.span : 1);
export const colLabel = (c: Col): string => (typeof c === 'string' ? c : c.label);
export const colMono = (c: Col): boolean => typeof c === 'object' && !!c.mono;

/** A cell with these options; back to a plain string when it has none (the shortest spec). */
export function makeCell(t: string, opts: Omit<CellObj, 't'> = {}): Cell {
  const o: Omit<CellObj, 't'> = {};
  if (opts.tone) o.tone = opts.tone;
  if (opts.badge) o.badge = true;
  if (opts.mono) o.mono = true;
  if (opts.span && opts.span >= 2) o.span = opts.span;
  return Object.keys(o).length ? { t, ...o } : t;
}
export const makeCol = (label: string, mono = false): Col => (mono ? { label, mono: true } : label);

/** Row position of the cell covering column `col`, and the column that cell starts at; -1 past the row's end. */
export function cellAt(row: Cell[], col: number): { index: number; start: number } {
  let start = 0;
  for (let i = 0; i < row.length; i++) {
    const end = start + spanOf(row[i]);
    if (col < end) return { index: i, start };
    start = end;
  }
  return { index: -1, start };
}

const blankRow = (cols: number): Cell[] => Array.from({ length: cols }, () => '');
const setSpan = (c: Cell, span: number): Cell => makeCell(cellText(c), { ...cellOpts(c), span });

export function addRow(t: TableProps, at = t.rows.length): TableProps {
  const rows = [...t.rows];
  rows.splice(at, 0, blankRow(t.cols.length));
  return { ...t, rows };
}
export function removeRow(t: TableProps, i: number): TableProps {
  if (t.rows.length <= 1) return { ...t, rows: [blankRow(t.cols.length)] }; // a Table needs one row
  return { ...t, rows: t.rows.filter((_, k) => k !== i) };
}
export function moveRow(t: TableProps, i: number, by: -1 | 1): TableProps {
  const j = i + by;
  if (j < 0 || j >= t.rows.length) return t;
  const rows = [...t.rows];
  [rows[i], rows[j]] = [rows[j], rows[i]];
  return { ...t, rows };
}

export function addCol(t: TableProps, at = t.cols.length, label = `Cột ${t.cols.length + 1}`): TableProps {
  const cols = [...t.cols];
  cols.splice(at, 0, label);
  const rows = t.rows.map((row) => {
    const { index, start } = cellAt(row, at);
    if (index < 0) return [...row, ''];
    if (start === at) return [...row.slice(0, index), '', ...row.slice(index)];
    return row.map((c, k) => (k === index ? setSpan(c, spanOf(c) + 1) : c)); // inside a merged cell: widen it
  });
  return { cols, rows };
}
export function removeCol(t: TableProps, at: number): TableProps {
  if (t.cols.length <= 1) return t; // a Table needs one column
  const cols = t.cols.filter((_, k) => k !== at);
  const rows = t.rows.map((row) => {
    const { index } = cellAt(row, at);
    if (index < 0) return row;
    const c = row[index];
    return spanOf(c) > 1 ? row.map((x, k) => (k === index ? setSpan(x, spanOf(x) - 1) : x)) : row.filter((_, k) => k !== index);
  });
  return { cols, rows };
}
/** Swap column `at` with its neighbour; rows where either column is part of a merged cell stay as they are. */
export function moveCol(t: TableProps, at: number, by: -1 | 1): TableProps {
  const to = at + by;
  if (to < 0 || to >= t.cols.length) return t;
  const cols = [...t.cols];
  [cols[at], cols[to]] = [cols[to], cols[at]];
  const rows = t.rows.map((row) => {
    const a = cellAt(row, at);
    const b = cellAt(row, to);
    if (a.index < 0 || b.index < 0 || spanOf(row[a.index]) > 1 || spanOf(row[b.index]) > 1) return row;
    const next = [...row];
    [next[a.index], next[b.index]] = [next[b.index], next[a.index]];
    return next;
  });
  return { cols, rows };
}

/** Set the cell at row `r`, row position `i` (pads the row when it is short). */
export function setCell(t: TableProps, r: number, i: number, cell: Cell): TableProps {
  const rows = t.rows.map((row, k) => {
    if (k !== r) return row;
    const next = [...row];
    while (next.length <= i) next.push('');
    next[i] = cell;
    return next;
  });
  return { ...t, rows };
}
export const setCol = (t: TableProps, j: number, col: Col): TableProps => ({ ...t, cols: t.cols.map((c, k) => (k === j ? col : c)) });

/** Columns a row covers; rows shorter than the header leave blank columns, longer ones overflow. */
export const rowWidth = (row: Cell[]): number => row.reduce((n, c) => n + spanOf(c), 0);

/** Tab-separated text (copied from a spreadsheet): first line = column labels. Plain text cells. */
export function fromTsv(text: string): TableProps | null {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim() !== '');
  if (lines.length < 2) return null;
  const grid = lines.map((l) => l.split('\t').map((c) => c.trim()));
  const width = Math.max(...grid.map((r) => r.length));
  const pad = (r: string[]) => [...r, ...blankRow(width - r.length)] as string[];
  return { cols: pad(grid[0]), rows: grid.slice(1).map(pad) };
}
/** The table as tab-separated text (cell text only), for copying back to a spreadsheet. */
export const toTsv = (t: TableProps): string =>
  [t.cols.map(colLabel), ...t.rows.map((r) => r.map(cellText))].map((r) => r.join('\t')).join('\n');
