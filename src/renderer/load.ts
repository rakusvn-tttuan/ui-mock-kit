// Build-time loader: reads tasks/*.json and templates/*.json, validates against the catalog,
// resolves mock data. An invalid spec fails the build with the same short errors the MCP server returns.
import { tocOf, validatePage, type PageSpec, type TocEntry } from '../catalog/index.ts';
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
  /** App mocks (with data sources) hydrate; documents are static HTML. */
  isApp: boolean;
};

export function loadPages(kind: Kind): Task[] {
  return Object.entries(specs[kind]).map(([file, spec]) => {
    const id = file.split('/').pop()!.replace(/\.json$/, '');
    const result = validatePage(spec);
    if (!result.ok) throw new Error(`${kind}/${id}.json invalid:\n  ${result.errors.join('\n  ')}`);
    const data = resolveData(`${kind}/${id}`, result.page.data);
    return { kind, id, page: result.page, data, toc: tocOf(result.page), isApp: Object.keys(data).length > 0 };
  }).sort((a, b) => a.id.localeCompare(b.id));
}

function resolveData(where: string, data: PageSpec['data']): Record<string, Row[]> {
  return Object.fromEntries(Object.entries(data).map(([name, ref]) => {
    if (Array.isArray(ref)) return [name, ref];
    const rows = mocks[`/tasks/mock/${ref}`];
    if (!rows) throw new Error(`${where}.json: mock file "tasks/mock/${ref}" not found`);
    return [name, rows];
  }));
}
