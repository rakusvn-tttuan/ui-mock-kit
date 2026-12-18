// Catalog → what the page builder needs: per block its doc, group, JSON Schema of the props (for the
// inspector form) and a valid sample to drop on the canvas. Pure: runs at build time (samples harvested from
// the repo's specs) and in the browser (schemas).
import { z } from 'zod';
import { blocks, blockNames, instanceZod, interactiveBlocks, pageSchema, validatePage, type BlockName, type ComponentDef, type Node } from '../catalog/index.ts';

/** The subset of JSON Schema that zod emits for the catalog. */
/** Blocks a person can place: the catalog minus the internal Widget (what a project widget expands to). */
export const PALETTE = blockNames.filter((n) => n !== 'Widget');

export type JSchema = {
  type?: string;
  examples?: unknown[];
  properties?: Record<string, JSchema>;
  required?: string[];
  items?: JSchema;
  prefixItems?: JSchema[];
  anyOf?: JSchema[];
  oneOf?: JSchema[];
  const?: unknown;
  enum?: (string | number)[];
  additionalProperties?: JSchema | boolean;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  maximum?: number;
  description?: string;
  default?: unknown;
};

export type Group = 'project' | 'layout' | 'content' | 'learning' | 'data';
export const GROUPS: { id: Group; label: string }[] = [
  { id: 'project', label: 'Component của dự án' },
  { id: 'layout', label: 'Bố cục (chứa block khác)' },
  { id: 'content', label: 'Nội dung' },
  { id: 'learning', label: 'Bài học / thực hành' },
  { id: 'data', label: 'Dữ liệu (app mock)' },
];

export type BlockInfo = { name: string; doc: string; group: Group; container: boolean; interactive: boolean; schema: JSchema };

const toSchema = (s: z.ZodType) => z.toJSONSchema(s, { unrepresentable: 'any' }) as JSchema;

/** Blocks bound to page.data through a `source` prop (anywhere in their props). */
export function usesSource(schema: JSchema): boolean {
  if (schema.properties?.source) return true;
  return Object.values(schema.properties ?? {}).some((p) => (p.items ? usesSource(p.items) : false));
}

export function blockInfo(): BlockInfo[] {
  return PALETTE.map((name) => {
    const schema = toSchema(blocks[name].props);
    const container = !!schema.properties?.children;
    const interactive = interactiveBlocks.has(name);
    const group: Group = container ? 'layout'
      : usesSource(schema) ? 'data'
      : interactive || ['Steps', 'Terminal', 'LineChart', 'Dialogue'].includes(name) ? 'learning'
      : 'content';
    return { name, doc: blocks[name].doc, group, container, interactive, schema };
  });
}

/** A project component (src/catalog/component.ts) as a palette entry: its instance props form the inspector. */
export function componentInfo(def: ComponentDef): BlockInfo {
  return { name: def.name, doc: def.doc, group: 'project', container: !!def.slot, interactive: false, schema: toSchema(instanceZod(def)) };
}

/** Page-level fields (everything but body), for the page settings form. */
export function pageInfo(): JSchema {
  const schema = toSchema(pageSchema);
  const { body: _, ...properties } = schema.properties ?? {};
  return { ...schema, properties, required: (schema.required ?? []).filter((k) => k !== 'body') };
}

const WORDS: Record<string, string> = {
  title: 'Tiêu đề', label: 'Nhãn', text: 'Nội dung', sub: 'Dòng phụ', q: 'Câu hỏi?', why: 'Giải thích',
  code: '// code', file: 'file.ts', summary: 'Tóm tắt', name: 'name', key: 'key', submit: 'Gửi', note: 'Ghi chú',
  task: 'Đề bài', ref: 'BUG-01', who: '', value: 'Giá trị', t: 'ô', src: '/favicon.svg', caption: 'Chú thích',
};

/** Smallest value a schema accepts (required keys only, minItems items). */
export function sampleOf(schema: JSchema, key = ''): unknown {
  if (schema.const !== undefined) return schema.const;
  if (schema.examples?.length) return schema.examples[0];
  if (schema.enum) return schema.enum[0];
  const union = schema.anyOf ?? schema.oneOf;
  if (union) return sampleOf(union[0], key);
  switch (schema.type) {
    case 'string': return WORDS[key] ?? key ?? '';
    case 'integer':
    case 'number': return schema.minimum ?? 1;
    case 'boolean': return false;
    case 'array': {
      if (schema.prefixItems) return schema.prefixItems.map((s) => sampleOf(s, key));
      if (key === 'children') return [{ c: 'Prose', text: 'Nội dung' }];
      const item = schema.items ?? {};
      return Array.from({ length: schema.minItems ?? 0 }, () => sampleOf(item, key));
    }
    case 'object': {
      const props = schema.properties ?? {};
      return Object.fromEntries((schema.required ?? []).map((k) => [k, sampleOf(props[k] ?? {}, k)]));
    }
    default: return '';
  }
}

export type Sample = { node: Node; data?: Record<string, unknown[]> };

/** Every `source` value in a block's props (not its children). */
export function sourcesOf(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(sourcesOf);
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) => (k === 'source' && typeof v === 'string' ? [v] : k === 'children' ? [] : sourcesOf(v)));
  }
  return [];
}

/** True when the block alone (in a one-block page with its data) passes the catalog. */
export function validSample(sample: Sample): boolean {
  return validatePage({ title: 'x', data: sample.data ?? {}, body: [sample.node] }).ok;
}

const SAMPLE_ROWS = [{ id: 1, name: 'Mục A', status: 'open', amount: 120 }, { id: 2, name: 'Mục B', status: 'done', amount: 80 }];

/**
 * One sample per block: the smallest real usage found in `specs` (templates, tasks, skill lessons) that still
 * validates on its own — containers keep one child — else a sample built from the schema.
 * `rows(spec, source)` resolves a data source of the spec it came from (inline rows or a mock file).
 */
export function pickSamples(specs: unknown[], rows: (spec: unknown, source: string) => unknown[] | undefined = () => undefined): Record<string, Sample> {
  const best = new Map<string, { size: number; sample: Sample }>();
  const visit = (spec: unknown, node: unknown) => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) return;
    const n = node as Node;
    if (Array.isArray(n.children)) n.children.forEach((child) => visit(spec, child));
    if (typeof n.c !== 'string' || !(n.c in blocks)) return;
    const copy = structuredClone(n);
    if (Array.isArray(copy.children)) copy.children = [{ c: 'Prose', text: 'Nội dung' } as Node];
    const sources = sourcesOf(copy);
    const data = sources.length ? Object.fromEntries(sources.map((s) => [s, rows(spec, s) ?? SAMPLE_ROWS])) : undefined;
    const sample: Sample = { node: copy, ...(data ? { data } : {}) };
    const size = JSON.stringify(copy).length;
    const prev = best.get(n.c);
    if ((!prev || size < prev.size) && validSample(sample)) best.set(n.c, { size, sample });
  };
  for (const spec of specs) {
    const body = (spec as { body?: unknown })?.body;
    if (Array.isArray(body)) body.forEach((node) => visit(spec, node));
  }
  return Object.fromEntries(PALETTE.map((name) => {
    const found = best.get(name);
    if (found) return [name, found.sample];
    const node = { c: name, ...(sampleOf(toSchema(blocks[name].props)) as object) } as Node;
    const sources = sourcesOf(node);
    return [name, { node, ...(sources.length ? { data: Object.fromEntries(sources.map((s) => [s, SAMPLE_ROWS])) } : {}) }];
  }));
}
