// Client for /api/rows (api/rows.js). A call resolves to null when the backend is unavailable (local `astro dev`, no
// DATABASE_URL, a static host, network error), so pages fall back to in-memory state. When a backend answered and
// refused (4xx / 5xx with JSON `{ error }`), `add` rejects with RowsRefused carrying that message, so the page can show
// it and keep the row out; `list` / `clear` still resolve to null then (reads fall back to the spec's rows).
import type { Row } from './source.ts';
import { failureOf } from '../lib/rowactions.ts';

export type SourceParams = Record<string, string | number | boolean>;

/** The backend answered and refused a write: `message` is its `{ error }` text. */
export class RowsRefused extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'RowsRefused';
    this.status = status;
  }
}

/** URL of a source's rows; extra query params (page.sourceParams) go after task / source, which they cannot replace. */
export const rowsUrl = (task: string, source: string, params: SourceParams = {}) => {
  const q = new URLSearchParams({ task, source });
  for (const [k, v] of Object.entries(params)) if (k !== 'task' && k !== 'source') q.append(k, String(v));
  return `/api/rows?${q}`;
};
const url = (task: string, source: string) => rowsUrl(task, source);

/** null = backend unavailable; throws RowsRefused when the backend refused. */
async function call<T>(input: string, init?: RequestInit): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(input, { ...init, headers: { 'content-type': 'application/json' } });
  } catch {
    return null;
  }
  let body: unknown = null;
  try { body = await res.json(); } catch { /* not JSON: a static host's page, an empty answer */ }
  if (res.ok) return (body as T) ?? null;
  const f = failureOf(res.status, body);
  if (f.unavailable) return null;
  throw new RowsRefused(f.message, f.status);
}
const orNull = <T>(p: Promise<T>) => p.catch((e) => { if (e instanceof RowsRefused) return null; throw e; });

export const rowsApi = {
  list: (task: string, source: string, params?: SourceParams) =>
    orNull(call<{ rows: Row[] }>(rowsUrl(task, source, params)).then((r) => r?.rows ?? null)),
  /** Saved row, null when the backend is unavailable; rejects with RowsRefused when the backend refused the row. */
  add: (task: string, source: string, row: Row) =>
    call<{ row: Row }>(url(task, source), { method: 'POST', body: JSON.stringify({ row }) }).then((r) => r?.row ?? null),
  clear: (task: string, source: string) =>
    orNull(call<{ deleted: number }>(url(task, source), { method: 'DELETE' }).then((r) => r?.deleted ?? null)),
};

export type RowsApi = typeof rowsApi;
