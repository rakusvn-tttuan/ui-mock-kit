// Build-time loader: reads tasks/*.json, validates against the catalog, resolves mock data.
// An invalid spec fails the build with the same short errors the MCP server returns.
import { tocOf, validatePage, type PageSpec, type TocEntry } from '../catalog/index.ts';
import type { Row } from '../stores/source.ts';

const specs = import.meta.glob<unknown>('/tasks/*.json', { eager: true, import: 'default' });
const mocks = import.meta.glob<Row[]>('/tasks/mock/*.json', { eager: true, import: 'default' });

export type Task = { id: string; page: PageSpec; data: Record<string, Row[]>; toc: TocEntry[] };

export function loadTasks(): Task[] {
  return Object.entries(specs).map(([file, spec]) => {
    const id = file.split('/').pop()!.replace(/\.json$/, '');
    const result = validatePage(spec);
    if (!result.ok) throw new Error(`tasks/${id}.json invalid:\n  ${result.errors.join('\n  ')}`);
    return { id, page: result.page, data: resolveData(id, result.page.data), toc: tocOf(result.page) };
  }).sort((a, b) => a.id.localeCompare(b.id));
}

function resolveData(id: string, data: PageSpec['data']): Record<string, Row[]> {
  return Object.fromEntries(Object.entries(data).map(([name, ref]) => {
    if (Array.isArray(ref)) return [name, ref];
    const rows = mocks[`/tasks/mock/${ref}`];
    if (!rows) throw new Error(`tasks/${id}.json: mock file "tasks/mock/${ref}" not found`);
    return [name, rows];
  }));
}
