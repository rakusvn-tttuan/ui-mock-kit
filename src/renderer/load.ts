// Build-time loader: task pages come from the page store (tasks/*.json, SQLite or Postgres — see db/index.ts),
// templates from templates/*.json plus the ones kept in the store: shared ("_", same name replaces the kit file, as
// get_template does) and per project (id "<project>.<name>"). Every spec is validated against the catalog and its mock data resolved.
// An invalid spec fails the build with the same short errors the MCP server returns.
import {
  applyCardDefaults, contextFromItems, publishedBody, resolveLayout, skinOf, tabsOf, themeCss, tocOf, usesInteractive, validatePage,
  type Layout, type LayoutInput, type PageSpec, type ProjectContext, type TocEntry,
} from '../catalog/index.ts';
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
  tabs: { id: string; label: string; icon?: string; color?: string }[];
  /** Store version the page was built from (SQL stores; the file driver's glob has none). */
  version?: number;
  /** JSON embedded in the built HTML (<script id="mk-spec">): the published spec + id/version, so the page
   *  builder can reopen a built page (and fetch the full spec, hidden blocks included, from the store). */
  embed: string;
  /** Project theme as CSS (src/catalog/theme.ts) and the skin set on <html data-skin>; absent without a theme. */
  themeCss?: string;
  skin?: string;
};

/** `MOCKKIT_SHOW_HIDDEN=1` builds blocks marked hidden too (internal review build). */
const showHidden = () => process.env.MOCKKIT_SHOW_HIDDEN === '1';

/** JSON safe inside <script>: no "</script", no U+2028/9 surprises. */
const UNSAFE = new RegExp(`[<${String.fromCharCode(0x2028, 0x2029)}]`, "g");
export const embedJson = (value: unknown) =>
  JSON.stringify(value).replace(UNSAFE, (c) => `${String.fromCharCode(92)}u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** `MOCKKIT_ONLY=<id>` builds just that task page (scripts/page.ts build <id>). */
export const only = (): string | undefined => process.env.MOCKKIT_ONLY || undefined;

/** `MOCKKIT_HOME=1` builds just the home page (index.html): the task / template / skill / builder routes render
 *  nothing, while the home page still reads every spec for its cards (mcp/pages.ts buildHome). */
export const homeOnly = (): boolean => process.env.MOCKKIT_HOME === '1';

/** [id, spec, store version?, from the store?] — a stored template that no longer validates is skipped, not fatal. */
type Entry = [string, unknown, number?, boolean?];
type Loaded = { entries: Entry[]; defaults?: LayoutInput; contexts: Map<string, ProjectContext> };

/** Id of a stored template on the site and in builder links: the name for shared ones, "<project>.<name>" otherwise. */
export const templateId = (project: string, name: string) => (project === '_' ? name : `${project}.${name}`);

/** Components + theme of every project the specs declare (`"project"`), from the page store. */
async function contextsOf(store: Awaited<ReturnType<typeof openStore>>, specs: unknown[]): Promise<Map<string, ProjectContext>> {
  const projects = new Set(specs.flatMap((s) => {
    const p = (s as { project?: unknown } | null)?.project;
    return typeof p === 'string' ? [p] : [];
  }));
  const out = new Map<string, ProjectContext>();
  for (const project of projects) {
    const metas = (await store.listItems({ project }).catch(() => [])).filter((m) => m.kind !== 'template');
    const items = await Promise.all(metas.map((m) => store.getItem(project, m.kind, m.name)));
    out.set(project, contextFromItems(items.flatMap((i) => (i ? [i] : []))));
  }
  return out;
}

async function entriesOf(kind: Kind): Promise<Loaded> {
  const files = (): Entry[] => Object.entries(specs[kind]).map(([file, spec]) => [file.split('/').pop()!.replace(/\.json$/, ''), spec]);
  // Templates are kit files; tasks live in the store. Project components / themes always come from the store.
  const config = storeConfig();
  const store = await openStore(config);
  try {
    if (kind !== 'tasks') {
      const byId = new Map(files().map((e) => [e[0], e] as const));
      for (const m of await store.listItems({ kind: 'template' }).catch(() => [])) {
        if (m.project === '_' && config.driver === 'file') continue; // the file driver keeps "_" in templates/: already there
        const item = await store.getItem(m.project, 'template', m.name);
        if (!item) continue;
        const doc = item.doc as { project?: unknown };
        // a project template may omit "project": it still renders with that project's components / theme
        const spec = m.project === '_' || typeof doc.project === 'string' ? item.doc : { project: m.project, ...item.doc };
        const id = templateId(m.project, m.name);
        byId.set(id, [id, spec, item.version, true]);
      }
      const entries = [...byId.values()];
      return { entries, contexts: await contextsOf(store, entries.map((e) => e[1])) };
    }
    const defaults = (await store.settings()).layout as LayoutInput | undefined;
    // The file driver keeps using the glob, so the dev server reloads on edits.
    let entries: Entry[];
    if (config.driver === 'file') entries = files();
    else {
      const list = (await store.list()).filter((m) => !only() || m.id === only());
      const pages = await Promise.all(list.map((m) => store.get(m.id)));
      entries = pages.flatMap((p) => (p ? [[p.id, p.spec, p.version] as Entry] : []));
    }
    const wanted = entries.filter(([id]) => !only() || (kind === 'tasks' && id === only()));
    return { entries, defaults, contexts: await contextsOf(store, wanted.map((e) => e[1])) };
  } finally {
    await store.close();
  }
}

export async function loadPages(kind: Kind): Promise<Task[]> {
  const { entries, defaults, contexts } = await entriesOf(kind);
  return entries
    .filter(([id]) => !only() || (kind === 'tasks' && id === only()))
    .flatMap(([id, spec, version, stored]) => {
      const project = (spec as { project?: string }).project;
      const context = (project && contexts.get(project)) || {};
      const result = validatePage(spec, context);
      if (!result.ok && stored && kind === 'templates') {
        console.warn(`[mock-kit] stored template ${id} skipped (no longer valid):\n  ${result.errors.join('\n  ')}`);
        return [];
      }
      if (!result.ok) throw new Error(`${kind}/${id}.json invalid:\n  ${result.errors.join('\n  ')}`);
      const data = resolvePageData(`${kind}/${id}`, result.page.data);
      const isApp = Object.keys(data).length > 0;
      const layout = result.page.layout ? resolveLayout(defaults, result.page.layout) : undefined;
      const published = showHidden() ? result.page.body : publishedBody(result.page.body);
      const page = { ...result.page, body: layout ? applyCardDefaults(published, layout) : published };
      // Embedded for the builder: the spec as written (no zod / card defaults) minus hidden blocks.
      const authored = spec as Record<string, unknown>;
      const body = showHidden() ? authored.body : publishedBody(authored.body as PageSpec['body']);
      const embed = embedJson({ kind, id, ...(version !== undefined ? { version } : {}), spec: { ...authored, body } });
      return {
        kind, id, page, data, toc: tocOf(page), isApp,
        hydrate: isApp || usesInteractive(page.body),
        layout, tabs: layout ? tabsOf(layout, page.body) : [], version, embed,
        ...(context.theme ? { themeCss: themeCss(context.theme), skin: skinOf(page, context.theme) } : {}),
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
