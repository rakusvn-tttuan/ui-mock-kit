// Page spec = meta + data sources + a tree of blocks. Validation returns short, path-based
// errors ("body[1].cols: ...") so Claude can fix a spec without re-reading the catalog.
import { z } from 'zod';
import { anchorOf, blocks, blockNames, isInteractive, type BlockName, type PropsOf } from './blocks.ts';

const row = z.record(z.string(), z.unknown());

export const pageSchema = z.object({
  title: z.string(),
  summary: z.string().optional(),
  eyebrow: z.string().optional(),
  meta: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
  toc: z.string().optional(),
  /** tabs = every top-level Section is a tab of a sticky bar (with contents, open/close all, theme); default = one long page with a side TOC. */
  layout: z.enum(['doc', 'tabs']).optional(),
  data: z.record(z.string(), z.union([z.string(), z.array(row)])).default({}),
  /** Sources whose added rows are saved to Postgres (when the deployment has DATABASE_URL). */
  persist: z.array(z.string()).optional(),
  body: z.array(z.unknown()).min(1),
}).strict();

export type Node = { c: BlockName; children?: Node[] } & Record<string, unknown>;
export type PageSpec = Omit<z.infer<typeof pageSchema>, 'body'> & { body: Node[] };
export type TocEntry = { href: string; tag: string; label: string; group: number };

export type Validation = { ok: true; page: PageSpec } | { ok: false; errors: string[] };

export function validatePage(input: unknown): Validation {
  const meta = pageSchema.safeParse(input);
  if (!meta.success) return { ok: false, errors: issues(meta.error, '') };

  const errors: string[] = [];
  const sources = new Set(Object.keys(meta.data.data));
  meta.data.persist?.forEach((s, i) => sources.has(s) || errors.push(`persist[${i}]: unknown source "${s}" (declare it in data)`));
  meta.data.body.forEach((n, i) => validateNode(n, `body[${i}]`, sources, errors));
  if (meta.data.layout === 'tabs') {
    meta.data.body.forEach((n, i) => {
      const node = n as { c?: string; id?: unknown };
      if (node?.c !== 'Section' || typeof node.id !== 'string') errors.push(`body[${i}]: tabs layout needs a Section with an id here (each top-level block is one tab)`);
    });
  }

  return errors.length ? { ok: false, errors } : { ok: true, page: meta.data as PageSpec };
}

/** Tabs of a `layout: "tabs"` page: one per top-level Section, labelled by its toc (or title). Empty for other layouts. */
export function tabsOf(page: PageSpec): { href: string; label: string }[] {
  if (page.layout !== 'tabs') return [];
  return page.body.map((n) => ({ href: `#${n.id}`, label: String(n.toc ?? n.title) }));
}

/** Side table of contents: page header + top-level blocks with `toc`; a new group starts when the block type changes. */
export function tocOf(page: PageSpec): TocEntry[] {
  const entries: (TocEntry & { kind: string })[] = [];
  if (page.toc) entries.push({ href: '#top', tag: '—', label: page.toc, group: 0, kind: 'Section' });
  for (const node of page.body) {
    const href = anchorOf(node);
    if (typeof node.toc !== 'string' || !href) continue;
    const prev = entries.at(-1);
    const group = !prev ? 0 : prev.kind === node.c ? prev.group : prev.group + 1;
    entries.push({ href: `#${href}`, tag: node.c === 'Ticket' ? String(node.ref) : '—', label: node.toc, group, kind: node.c });
  }
  return entries.map(({ kind: _, ...e }) => e);
}

/** Errors of one block (and its children) on its own, e.g. while editing it in the catalog playground. */
export function validateBlock(node: unknown, sources: string[] = []): string[] {
  const errors: string[] = [];
  validateNode(node, 'block', new Set(sources), errors);
  return errors;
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

  errors.push(...(crossChecks[c as BlockName]?.(parsed.data) ?? []).map((e) => `${path}.${e}`));
  for (const ref of sourceRefs(parsed.data)) {
    if (!sources.has(ref)) errors.push(`${path}: unknown source "${ref}" (declare it in data)`);
  }
  if (Array.isArray(props.children)) {
    props.children.forEach((n, i) => validateNode(n, `${path}.children[${i}]`, sources, errors));
  }
}

/** Reference checks Zod can't express (ids that must exist elsewhere in the same block). */
const crossChecks: Partial<Record<BlockName, (props: any) => string[]>> = {
  Diagram: (p: PropsOf<'Diagram'>) => {
    const ids = new Set(p.nodes.map((n) => n.id));
    return (p.edges ?? []).flatMap((e, i) =>
      [e.from, e.to].filter((id) => !ids.has(id)).map((id) => `edges[${i}]: unknown node "${id}"`));
  },
  Table: (p: PropsOf<'Table'>) => [
    ...unknownColumns(p.hide, p.cols.map((c) => (typeof c === 'string' ? c : c.label))),
    ...(p.hide && !p.tools?.includes('columns') ? ['hide: needs "columns" in tools (the reader could not show them again)'] : []),
    ...(p.tools ? p.rows.flatMap((row, r) => (row.some((cell) => typeof cell === 'object' && cell.span) ? [`rows[${r}]: span cannot be used with tools`] : [])) : []),
    ...(p.tools ? p.rows.flatMap((row, r) => (row.length === p.cols.length ? [] : [`rows[${r}]: ${row.length} cells but ${p.cols.length} cols (tools need full rows)`])) : []),
  ],
  DataTable: (p: PropsOf<'DataTable'>) => [
    ...unknownColumns(p.hide, p.cols.map((c) => c.label)),
    ...(p.hide && !p.tools?.includes('columns') ? ['hide: needs "columns" in tools (the reader could not show them again)'] : []),
  ],
  Matrix: (p: PropsOf<'Matrix'>) =>
    p.cells.flatMap(([r, c], i) => (p.rows.includes(r) && p.cols.includes(c) ? [] : [`cells[${i}]: "${r} → ${c}" not in rows/cols`])),
  Quiz: (p: PropsOf<'Quiz'>) =>
    p.items.flatMap((q, i) => (q.answer < q.choices.length ? [] : [`items[${i}].answer: ${q.answer} but only ${q.choices.length} choices`])),
  Bisect: (p: PropsOf<'Bisect'>) => {
    const ids = p.items.map((it) => it.id);
    const at = ids.indexOf(p.firstBad);
    return [
      ...(at < 0 ? [`firstBad: unknown item "${p.firstBad}"`] : at === 0 ? ['firstBad: the first item is the known good one'] : []),
      ...(p.skip ?? []).flatMap((s, i) => (ids.includes(s) ? [] : [`skip[${i}]: unknown item "${s}"`])),
      ...(p.skip?.includes(p.firstBad) ? ['skip: firstBad cannot be skipped'] : []),
      ...duplicateIds(p.items),
    ];
  },
  Reduce: (p: PropsOf<'Reduce'>) => {
    const ids = new Set(p.items.map((it) => it.id));
    return [
      ...p.culprits.flatMap((set, i) => set.filter((id) => !ids.has(id)).map((id) => `culprits[${i}]: unknown item "${id}"`)),
      ...duplicateIds(p.items),
    ];
  },
  Threads: (p: PropsOf<'Threads'>) =>
    p.threads.flatMap((t, ti) => t.steps.flatMap((s, si) => {
      const path = `threads[${ti}].steps[${si}]`;
      if (s.op === 'add') return s.value === undefined ? [`${path}.value: add needs a value`] : [];
      if (!s.var) return [`${path}.var: ${s.op} needs a var`];
      return (s.op === 'load' || s.op === 'store') && !(s.var in p.vars) ? [`${path}.var: unknown var "${s.var}"`] : [];
    })),
  DebugTrace: (p: PropsOf<'DebugTrace'>) => {
    const lines = p.code.split('\n').length;
    return [
      ...(p.answer > lines ? [`answer: line ${p.answer} but code has ${lines} lines`] : []),
      ...p.trace.flatMap((e, i) => (e.line > lines ? [`trace[${i}].line: ${e.line} > ${lines}`] : [])),
    ];
  },
  AlgoTrace: (p: PropsOf<'AlgoTrace'>) => {
    const errors: string[] = [];
    const graph = p.view === 'graph';
    const ids = new Set((p.nodes ?? []).map((n) => n.id));
    if (graph && ids.size === 0) errors.push('nodes: graph view needs nodes');
    const edgeErrors = (edges: [string, string][] | undefined, path: string) =>
      (edges ?? []).flatMap(([a, b], i) => [a, b].filter((id) => !ids.has(id)).map((id) => `${path}[${i}]: unknown node "${id}"`));
    if (graph) errors.push(...edgeErrors(p.edges, 'edges'));
    // Cells carry over between frames, so a key is valid against the latest values.
    let size = 0;
    p.frames.forEach((f, i) => {
      const at = `frames[${i}]`;
      if (!graph && Array.isArray(f.values)) size = f.values.length;
      if (!graph && f.values && !Array.isArray(f.values)) errors.push(`${at}.values: array view needs an array`);
      if (graph && Array.isArray(f.values)) errors.push(`${at}.values: graph view needs {node id: value}`);
      const valid = (k: string | number) => (graph ? ids.has(String(k)) : Number.isInteger(Number(k)) && Number(k) >= 0 && Number(k) < size);
      if (graph) {
        errors.push(...edgeErrors(f.edges, `${at}.edges`), ...edgeErrors(f.path, `${at}.path`));
        Object.keys(f.values ?? {}).filter((k) => !ids.has(k)).forEach((k) => errors.push(`${at}.values: unknown node "${k}"`));
      }
      Object.keys(f.marks ?? {}).filter((k) => !valid(k)).forEach((k) => errors.push(`${at}.marks: "${k}" is not a ${graph ? 'node' : 'cell'}`));
      Object.entries(f.pointers ?? {}).filter(([, v]) => !valid(v)).forEach(([k, v]) => errors.push(`${at}.pointers.${k}: "${v}" is not a ${graph ? 'node' : 'cell'}`));
      if (f.pick !== undefined && !valid(f.pick)) errors.push(`${at}.pick: "${f.pick}" is not a ${graph ? 'node' : 'cell'}`);
      if (p.mode === 'do' && i > 0 && f.pick === undefined) errors.push(`${at}.pick: do mode needs a pick on every frame after the first`);
    });
    if (!graph && size === 0) errors.push('frames[0].values: array view needs cell values');
    return errors;
  },
  LineChart: (p: PropsOf<'LineChart'>) =>
    p.log ? p.series.flatMap((s, i) => (s.points.some(([, y]) => y <= 0) ? [`series[${i}]: log scale needs y > 0`] : [])) : [],
};

function unknownColumns(hide: string[] | undefined, labels: string[]): string[] {
  return (hide ?? []).flatMap((h, i) => (labels.includes(h) ? [] : [`hide[${i}]: no column labelled "${h}"`]));
}

/** Items are keyed by id in practice blocks, so ids must be unique. */
function duplicateIds(items: { id: string }[]): string[] {
  const seen = new Set<string>();
  return items.flatMap((it, i) => (seen.has(it.id) ? [`items[${i}].id: duplicate "${it.id}"`] : (seen.add(it.id), [])));
}

/** True when any block of the tree needs JS (data-bound pages hydrate anyway). */
export function usesInteractive(nodes: Node[]): boolean {
  return nodes.some((n) => isInteractive(n) || (Array.isArray(n.children) && usesInteractive(n.children)));
}

/** True when the tree has a Quiz with a pass mark, i.e. the page can mark its lesson as passed. */
export function hasPassMark(nodes: Node[]): boolean {
  return nodes.some((n) => (n.c === 'Quiz' && n.pass !== undefined) || (Array.isArray(n.children) && hasPassMark(n.children)));
}

/** Distinct speakers (`who`) of every Dialogue in the tree, in order of first appearance. */
export function speakersOf(nodes: Node[]): string[] {
  const walk = (list: Node[]): string[] => list.flatMap((n) => [
    ...(n.c === 'Dialogue' && Array.isArray(n.lines) ? (n.lines as { who?: string }[]).flatMap((l) => (l.who ? [l.who] : [])) : []),
    ...(Array.isArray(n.children) ? walk(n.children) : []),
  ]);
  return [...new Set(walk(nodes))];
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

export function issues(error: z.ZodError, base: string): string[] {
  return error.issues.map((i) => {
    const path = i.path.reduce<string>((p, k) => (typeof k === 'number' ? `${p}[${k}]` : `${p}.${String(k)}`), base);
    return `${path.replace(/^\./, '') || '(root)'}: ${i.message}`;
  });
}
