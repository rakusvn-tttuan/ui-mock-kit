// Build-time loader: task pages come from the page store (tasks/*.json, SQLite or Postgres — see db/index.ts),
// templates from templates/*.json. Every spec is validated against the catalog and its mock data resolved.
// An invalid spec fails the build with the same short errors the MCP server returns.
import { applyCardDefaults, resolveLayout, tabsOf, tocOf, usesInteractive, validatePage, type Layout, type LayoutInput, type PageSpec, type TocEntry } from '../catalog/index.ts';
import { openStore, storeConfig } from '../../db/index.ts';
import type { Row } from '../stores/source.ts';

const specs = {
  tasks: import.meta.glob<unknown>('/tasks/*.json', { eager: true, import: 'default' }),
  templates: import.meta.glob<unknown>('/templates/*.json', { eager: true, import: 'default' }),
};
const mocks = import.meta.glob<Row[]>('/tasks/mock/*.json', { eager: true, import: 'default' });

export type Kind = keyof typeof specs;
export const kinds = Object.keys(specs) as Kind[];

export type Task = {
  kind: Kind; id: string; page: PageSpec; data: Record<string, Row[]>; toc: TocEntry[];
  /** App mock = has data sources (state bar, persistence). */
  isApp: boolean;
  /** App mocks and pages with interactive blocks (Quiz, Bisect…) hydrate; other documents are static HTML. */
  hydrate: boolean;
  /** Artifact frame settings, resolved (defaults < stored "layout" setting < page.layout); absent = classic page. */
  layout?: Layout;
  tabs: { id: string; label: string }[];
};

/** `MOCKKIT_ONLY=<id>` builds just that task page (scripts/page.ts build <id>). */
export const only = (): string | undefined => process.env.MOCKKIT_ONLY || undefined;

type Loaded = { entries: [string, unknown][]; defaults?: LayoutInput };

async function entriesOf(kind: Kind): Promise<Loaded> {
  const files = (): [string, unknown][] => Object.entries(specs[kind]).map(([file, spec]) => [file.split('/').pop()!.replace(/\.json$/, ''), spec]);
  // Templates are kit files; tasks live in the store.
  if (kind !== 'tasks') return { entries: files() };
  const config = storeConfig();
  const store = await openStore(config);
  try {
    const defaults = (await store.settings()).layout as LayoutInput | undefined;
    // The file driver keeps using the glob, so the dev server reloads on edits.
    if (config.driver === 'file') return { entries: files(), defaults };
    const list = (await store.list()).filter((m) => !only() || m.id === only());
    const pages = await Promise.all(list.map((m) => store.get(m.id)));
    return { entries: pages.flatMap((p) => (p ? [[p.id, p.spec] as [string, unknown]] : [])), defaults };
  } finally {
    await store.close();
  }
}

export async function loadPages(kind: Kind): Promise<Task[]> {
  const { entries, defaults } = await entriesOf(kind);
  return entries
    .filter(([id]) => !only() || (kind === 'tasks' && id === only()))
    .map(([id, spec]) => {
      const result = validatePage(spec);
      if (!result.ok) throw new Error(`${kind}/${id}.json invalid:\n  ${result.errors.join('\n  ')}`);
      const data = resolvePageData(`${kind}/${id}`, result.page.data);
      const isApp = Object.keys(data).length > 0;
      const layout = result.page.layout ? resolveLayout(defaults, result.page.layout) : undefined;
      const page = layout ? { ...result.page, body: applyCardDefaults(result.page.body, layout) } : result.page;
      return {
        kind, id, page, data, toc: tocOf(page), isApp,
        hydrate: isApp || usesInteractive(page.body),
        layout, tabs: layout ? tabsOf(layout, page.body) : [],
      };
    }).sort((a, b) => a.id.localeCompare(b.id));
}

/** Inline rows as-is; "file.json" refs read from tasks/mock/. */
export function resolvePageData(where: string, data: PageSpec['data']): Record<string, Row[]> {
  return Object.fromEntries(Object.entries(data).map(([name, ref]) => {
    if (Array.isArray(ref)) return [name, ref];
    const rows = mocks[`/tasks/mock/${ref}`];
    if (!rows) throw new Error(`${where}.json: mock file "tasks/mock/${ref}" not found`);
    return [name, rows];
  }));
}
