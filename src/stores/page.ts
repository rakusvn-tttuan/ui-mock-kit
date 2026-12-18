// Per-page state: all sources + demo view state (ready/loading/empty/error) + toast notice
// + optional persistence of added rows. Created once per page (no module singletons),
// shared with blocks via Svelte context.
import { atom } from 'nanostores';
import { getContext, setContext } from 'svelte';
import { createSource, type Row, type Source } from './source.ts';
import { RowsRefused, rowsApi, type RowsApi, type SourceParams } from './persist.ts';

export type ViewState = 'ready' | 'loading' | 'empty' | 'error';
/** memory = rows live in the browser only; db = added rows are saved to Postgres. */
export type Storage = 'memory' | 'connecting' | 'db';

/** params = page.sourceParams: extra query params per persisted source, sent with every read of its rows. */
/** Result of addRow: ok (saved = written to the backend, false = kept in the browser only) or the reason it was not kept. */
export type AddResult = { ok: true; saved: boolean; row: Row } | { ok: false; error: string };
export const SAVE_FAILED = 'Không lưu được, vui lòng thử lại';

export type PageOptions = { task?: string; persist?: string[]; api?: RowsApi; params?: Record<string, SourceParams> };

/** next rows with every row that is unchanged (same JSON) replaced by the previous object for it, each previous
 *  object used once: a poll that only prepends rows keeps the old objects, so keyed lists move instead of
 *  re-rendering and a selected row stays selected. */
export function reuseRows<R extends Row>(prev: R[], next: R[]): R[] {
  const pool = new Map<string, R[]>();
  for (const r of prev) { const k = JSON.stringify(r); const list = pool.get(k); if (list) list.push(r); else pool.set(k, [r]); }
  return next.map((r) => pool.get(JSON.stringify(r))?.shift() ?? r);
}

export function createPageState(data: Record<string, Row[]>, { task, persist = [], api = rowsApi, params = {} }: PageOptions = {}) {
  const sources: Record<string, Source> = {};
  for (const [name, rows] of Object.entries(data)) sources[name] = createSource(rows);

  const view = atom<ViewState>('ready');
  const notice = atom<string | null>(null);
  // Persisted pages start as "connecting" so the static HTML doesn't claim memory-only before connect().
  const storage = atom<Storage>(task && persist.length ? 'connecting' : 'memory');
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saved: Record<string, Row[]> | null = null;

  const notify = (message: string) => {
    notice.set(message);
    clearTimeout(timer);
    timer = setTimeout(() => notice.set(null), 2500);
  };
  const persisted = (source: string) => !!task && storage.get() === 'db' && persist.includes(source);

  type Poll = { wants: { seconds: number }[]; timer?: ReturnType<typeof setInterval>; busy: boolean; last: string; running?: Promise<boolean> };
  const polls: Record<string, Poll> = {};
  /** force = a read the user asked for (after a write): waits for a read in flight instead of skipping, and runs in a hidden tab. */
  async function refreshSource(source: string, force = false): Promise<boolean> {
    const p = (polls[source] ??= { wants: [], busy: false, last: '' });
    if (!task || !persist.includes(source) || view.get() !== 'ready') return false;
    if (p.busy) {
      if (!force) return false;
      await p.running?.catch(() => false);
      if (p.busy) return false;
    }
    if (!force && typeof document !== 'undefined' && document.hidden) return false;
    p.busy = true;
    const run = readSource(source, p, force);
    p.running = run;
    try {
      return await run;
    } finally {
      p.busy = false;
    }
  }
  /** One read; rows equal to the last read are not set again, unless forced (an optimistic row must make way). */
  async function readSource(source: string, p: Poll, force: boolean): Promise<boolean> {
    const rows = await api.list(task!, source, params[source]);
    if (rows === null || view.get() !== 'ready') return false;
    const key = JSON.stringify(rows);
    if (key === p.last && !force) return false;
    p.last = key;
    const fresh = reuseRows(sources[source].all.get().slice(0, Math.max(0, sources[source].all.get().length - data[source].length)), rows);
    sources[source].all.set([...fresh, ...data[source]]);
    return true;
  }

  return {
    sources, view, notice, storage, notify,

    /** Switch demo state; "empty" temporarily clears every source and restores it afterwards. */
    setView(next: ViewState) {
      if (next === 'empty' && !saved) {
        saved = {};
        for (const [name, s] of Object.entries(sources)) { saved[name] = s.all.get(); s.all.set([]); }
      } else if (next !== 'empty' && saved) {
        for (const [name, rows] of Object.entries(saved)) sources[name].all.set(rows);
        saved = null;
      }
      view.set(next);
    },

    /** Load saved rows (newest first) on top of the spec's mock rows. Stays in memory mode if the API is unavailable. */
    async connect() {
      if (!task || persist.length === 0) return;
      const lists = await Promise.all(persist.map((name) => api.list(task, name, params[name])));
      if (lists.some((rows) => rows === null)) return storage.set('memory');
      persist.forEach((name, i) => {
        sources[name].all.set([...lists[i]!, ...data[name]]);
        (polls[name] ??= { wants: [], busy: false, last: '' }).last = JSON.stringify(lists[i]);
      });
      storage.set('db');
    },

    /** Add a row (optimistic); saved to the database when the source is persisted, rolled back when the save fails
     *  (backend gone: SAVE_FAILED; backend refused the row: its `{ error }` message, in the toast and the result).
     *  replace = a row of the source the new values update in place (row actions): shown merged until the source is
     *  re-read; without a backend the merge is what stays. */
    async addRow(source: string, row: Row, { replace }: { replace?: Row } = {}): Promise<AddResult> {
      const s = sources[source];
      const at = replace ? s.all.get().indexOf(replace) : -1;
      const shown = at >= 0 ? { ...replace, ...row } : row;
      if (at >= 0) {
        s.all.set(s.all.get().map((r) => (r === replace ? shown : r)));
        if (s.selected.get() === replace) s.select(shown);
      } else s.add(shown);
      if (!persisted(source)) {
        notify(at >= 0 ? 'Đã cập nhật (chỉ lưu tạm trong trình duyệt)' : 'Đã thêm (chỉ lưu tạm trong trình duyệt)');
        return { ok: true, saved: false, row: shown };
      }
      let error = SAVE_FAILED;
      try {
        const saved = await api.add(task!, source, row);
        if (saved) { notify('Đã lưu'); return { ok: true, saved: true, row: saved }; }
      } catch (e) {
        if (!(e instanceof RowsRefused)) throw e;
        error = e.message;
      }
      s.all.set(s.all.get().flatMap((r) => (r !== shown ? [r] : at >= 0 ? [replace!] : [])));
      if (at >= 0 && s.selected.get() === shown) s.select(replace!);
      notify(error === SAVE_FAILED ? error : `Không lưu được: ${error}`);
      return { ok: false, error };
    },

    /** Re-read a persisted source now (after a write); waits for a read already running. false = not re-read
     *  (not persisted, no backend, rows unchanged). */
    reload: (source: string) => refreshSource(source, true),

    /** Re-read a persisted source from the backend every `seconds` (live dashboards: Flow `refresh`). Several
     *  callers of one source share a single timer at the shortest interval. Skipped while the tab is hidden, while a
     *  read is still running, and while the reviewer previews another state; a failed read keeps the last rows; rows
     *  equal to the last read are not set again (selections and derived views stay as they are). Returns `stop`. */
    poll(source: string, seconds: number): () => void {
      if (!task || !persist.includes(source) || !(seconds > 0) || !sources[source]) return () => {};
      const p = (polls[source] ??= { wants: [], busy: false, last: '' });
      const want = { seconds };
      p.wants.push(want);
      const restart = () => {
        clearInterval(p.timer);
        p.timer = undefined;
        if (!p.wants.length) return;
        const every = Math.min(...p.wants.map((w) => w.seconds));
        p.timer = setInterval(() => void refreshSource(source), every * 1000);
      };
      restart();
      return () => { p.wants = p.wants.filter((w) => w !== want); restart(); };
    },

    /** One poll step (exported for tests and for a manual "refresh now"). */
    refresh: (source: string) => refreshSource(source),

    /** Delete every saved row of the persisted sources and go back to the spec's mock rows. */
    async resetSaved() {
      if (!task || storage.get() !== 'db') return;
      await Promise.all(persist.map((name) => api.clear(task, name)));
      persist.forEach((name) => sources[name].all.set(data[name]));
      notify('Đã xoá dữ liệu đã lưu');
    },
  };
}

export type PageState = ReturnType<typeof createPageState>;

const KEY = Symbol('page-state');

export const providePage = (state: PageState) => setContext(KEY, state);

export const usePage = () => getContext<PageState>(KEY);

export function useSource(name: string): Source {
  const source = usePage().sources[name];
  if (!source) throw new Error(`Unknown source "${name}"`);
  return source;
}
