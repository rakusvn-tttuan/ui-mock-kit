// Per-page state: all sources + the demo view state (ready/loading/empty/error) + toast notice.
// Created once per page (no module singletons), shared with blocks via Svelte context.
import { atom } from 'nanostores';
import { getContext, setContext } from 'svelte';
import { createSource, type Row, type Source } from './source.ts';

export type ViewState = 'ready' | 'loading' | 'empty' | 'error';

export function createPageState(data: Record<string, Row[]>) {
  const sources: Record<string, Source> = {};
  for (const [name, rows] of Object.entries(data)) sources[name] = createSource(rows);

  const view = atom<ViewState>('ready');
  const notice = atom<string | null>(null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let saved: Record<string, Row[]> | null = null;

  return {
    sources, view, notice,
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
    notify(message: string) {
      notice.set(message);
      clearTimeout(timer);
      timer = setTimeout(() => notice.set(null), 2500);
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
