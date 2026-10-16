// Page spec = meta + data sources + a tree of blocks. Validation returns short, path-based
// errors ("body[1].cols: ...") so Claude can fix a spec without re-reading the catalog.
import { z } from 'zod';
import { blocks, blockNames, type BlockName } from './blocks.ts';

const row = z.record(z.string(), z.unknown());

export const pageSchema = z.object({
  title: z.string(),
  summary: z.string().optional(),
  data: z.record(z.string(), z.union([z.string(), z.array(row)])).default({}),
  body: z.array(z.unknown()).min(1),
}).strict();

export type Node = { c: BlockName } & Record<string, unknown>;
export type PageSpec = Omit<z.infer<typeof pageSchema>, 'body'> & { body: Node[] };

export type Validation = { ok: true; page: PageSpec } | { ok: false; errors: string[] };

export function validatePage(input: unknown): Validation {
  const meta = pageSchema.safeParse(input);
  if (!meta.success) return { ok: false, errors: issues(meta.error, '') };

  const errors: string[] = [];
  const sources = new Set(Object.keys(meta.data.data));
  meta.data.body.forEach((n, i) => validateNode(n, `body[${i}]`, sources, errors));

  return errors.length ? { ok: false, errors } : { ok: true, page: meta.data as PageSpec };
}

function validateNode(node: unknown, path: string, sources: Set<string>, errors: string[]): void {
  const c = (node as { c?: string })?.c;
  if (!c || !(c in blocks)) {
    errors.push(`${path}.c: must be one of ${blockNames.join('|')}`);
    return;
  }
  const { c: _, ...props } = node as Node;
  const parsed = blocks[c as BlockName].props.strict().safeParse(props);
  if (!parsed.success) return void errors.push(...issues(parsed.error, path));

  for (const ref of sourceRefs(parsed.data)) {
    if (!sources.has(ref)) errors.push(`${path}: unknown source "${ref}" (declare it in data)`);
  }
  if (c === 'Grid') {
    (props.children as unknown[]).forEach((n, i) => validateNode(n, `${path}.children[${i}]`, sources, errors));
  }
}

/** Every `source` value found anywhere in a block's props. */
function sourceRefs(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(sourceRefs);
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([k, v]) =>
      k === 'source' && typeof v === 'string' ? [v] : k === 'children' ? [] : sourceRefs(v));
  }
  return [];
}

function issues(error: z.ZodError, base: string): string[] {
  return error.issues.map((i) => {
    const path = i.path.reduce<string>((p, k) => (typeof k === 'number' ? `${p}[${k}]` : `${p}.${String(k)}`), base);
    return `${path.replace(/^\./, '') || '(root)'}: ${i.message}`;
  });
}
