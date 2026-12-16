// Client for /api/rows (api/rows.js). Every call resolves to null when the backend is unavailable
// (local `astro dev`, no DATABASE_URL, network error), so pages fall back to in-memory state.
import type { Row } from './source.ts';

export type SourceParams = Record<string, string | number | boolean>;

/** URL of a source's rows; extra query params (page.sourceParams) go after task / source, which they cannot replace. */
export const rowsUrl = (task: string, source: string, params: SourceParams = {}) => {
  const q = new URLSearchParams({ task, source });
  for (const [k, v] of Object.entries(params)) if (k !== 'task' && k !== 'source') q.append(k, String(v));
  return `/api/rows?${q}`;
};
const url = (task: string, source: string) => rowsUrl(task, source);

async function call<T>(input: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(input, { ...init, headers: { 'content-type': 'application/json' } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export const rowsApi = {
  list: (task: string, source: string, params?: SourceParams) => call<{ rows: Row[] }>(rowsUrl(task, source, params)).then((r) => r?.rows ?? null),
  add: (task: string, source: string, row: Row) =>
    call<{ row: Row }>(url(task, source), { method: 'POST', body: JSON.stringify({ row }) }).then((r) => r?.row ?? null),
  clear: (task: string, source: string) =>
    call<{ deleted: number }>(url(task, source), { method: 'DELETE' }).then((r) => r?.deleted ?? null),
};

export type RowsApi = typeof rowsApi;
