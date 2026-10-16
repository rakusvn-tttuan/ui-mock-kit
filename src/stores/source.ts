// A "source" = one list of mock rows + the state around it (search, filters, selection).
// Pure state & actions: no UI, no Svelte.
import { atom, computed, map } from 'nanostores';

export type Row = Record<string, unknown>;

export function createSource(rows: Row[]) {
  const all = atom<Row[]>(rows);
  const query = atom('');
  const filters = map<Record<string, string>>({});
  const selected = atom<Row | null>(null);

  const visible = computed([all, query, filters], (list, q, f) =>
    list.filter((row) => matchesQuery(row, q) && matchesFilters(row, f)),
  );

  return {
    all, query, filters, selected, visible,
    setFilter: (field: string, value: string) => filters.setKey(field, value),
    select: (row: Row | null) => selected.set(row),
    add: (row: Row) => all.set([row, ...all.get()]),
  };
}

export type Source = ReturnType<typeof createSource>;

export function aggregate(rows: Row[], agg: 'count' | 'sum' = 'count', field?: string): number {
  if (agg === 'count' || !field) return rows.length;
  return rows.reduce((total, row) => total + (Number(row[field]) || 0), 0);
}

function matchesQuery(row: Row, q: string): boolean {
  if (!q) return true;
  const needle = q.toLowerCase();
  return Object.values(row).some((v) => String(v).toLowerCase().includes(needle));
}

function matchesFilters(row: Row, f: Record<string, string>): boolean {
  return Object.entries(f).every(([k, v]) => !v || String(row[k]) === v);
}
