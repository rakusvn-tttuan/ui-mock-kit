// Client for /api/rows (api/rows.js). Every call resolves to null when the backend is unavailable
// (local `astro dev`, no DATABASE_URL, network error), so pages fall back to in-memory state.
import type { Row } from './source.ts';

const url = (task: string, source: string) =>
  `/api/rows?task=${encodeURIComponent(task)}&source=${encodeURIComponent(source)}`;

async function call<T>(input: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(input, { ...init, headers: { 'content-type': 'application/json' } });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

export const rowsApi = {
  list: (task: string, source: string) => call<{ rows: Row[] }>(url(task, source)).then((r) => r?.rows ?? null),
  add: (task: string, source: string, row: Row) =>
    call<{ row: Row }>(url(task, source), { method: 'POST', body: JSON.stringify({ row }) }).then((r) => r?.row ?? null),
  clear: (task: string, source: string) =>
    call<{ deleted: number }>(url(task, source), { method: 'DELETE' }).then((r) => r?.deleted ?? null),
};

export type RowsApi = typeof rowsApi;
