// Page spec = meta + data sources + a tree of blocks. Validation returns short, path-based
// errors ("body[1].cols: ...") so Claude can fix a spec without re-reading the catalog.
import { z } from 'zod';
import { anchorOf, blocks, blockNames, interactiveBlocks, type BlockName, type FormField, type PropsOf } from './blocks.ts';
import { layoutErrors, layoutSchema } from './layout.ts';
import { COMPONENT_NAME, PROJECT, expandInstance, isComponentName, type Components } from './component.ts';
import { SKIN, pageSkin, themeSchema, type Theme } from './theme.ts';
import { componentSchema } from './component.ts';
import { expandWidget, widgetSchema, type Widgets } from './widget.ts';

const row = z.record(z.string(), z.unknown());

export const pageSchema = z.object({
  title: z.string(),
  summary: z.string().optional(),
  eyebrow: z.string().optional(),
  meta: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
  toc: z.string().optional(),
  /** Project whose components / theme / templates the page uses (issue #23). */
  project: z.string().regex(PROJECT, 'project: lowercase letters, digits, - (e.g. cq)').optional(),
  /** Skin of the project theme (default: the theme's default skin). */
  skin: z.string().regex(SKIN).optional(),
  /** Artifact frame (tabs / grid / single, cards, nav tools); absent = classic page with side TOC. */
  layout: layoutSchema.optional(),
  data: z.record(z.string(), z.union([z.string(), z.array(row)])).default({}),
  /** Sources whose added rows are saved to Postgres (when the deployment has DATABASE_URL). */
  persist: z.array(z.string()).optional(),
  /** Extra query params per persisted source, sent to the host's rows API with every read (GET /api/rows?…&days=7). */
  sourceParams: z.record(z.string(), z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))).optional(),
  body: z.array(z.unknown()).min(1),
}).strict();

export type Node = { c: BlockName; children?: Node[] } & Record<string, unknown>;
export type PageSpec = Omit<z.infer<typeof pageSchema>, 'body'> & { body: Node[] };
export type TocEntry = { href: string; tag: string; label: string; group: number };

export type Validation = { ok: true; page: PageSpec } | { ok: false; errors: string[] };

/** What a page of a project may use besides the catalog: its components and theme (see mcp/projects.ts). */
/** anySource: every source a block names counts as declared (a component example has no page, hence no data). */
export type ProjectContext = { components?: Components; widgets?: Widgets; theme?: Theme; anySource?: boolean };

/** A project's stored items (component definitions, theme) → its context; invalid items are skipped. */
export function contextFromItems(items: { kind: string; doc: unknown }[]): ProjectContext {
  const components: Components = {};
  const widgets: Widgets = {};
  let theme: Theme | undefined;
  for (const item of items) {
    if (item.kind === 'component') {
      const parsed = componentSchema.safeParse(item.doc);
      if (parsed.success) components[parsed.data.name] = parsed.data;
    } else if (item.kind === 'widget') {
      const parsed = widgetSchema.safeParse(item.doc);
      if (parsed.success) widgets[parsed.data.name] = parsed.data;
    } else if (item.kind === 'theme') {
      const parsed = themeSchema.safeParse(item.doc);
      if (parsed.success) theme = parsed.data;
    }
  }
  return { components, ...(Object.keys(widgets).length ? { widgets } : {}), ...(theme ? { theme } : {}) };
}

/** Nested component instances deeper than this are a definition loop. */
const MAX_DEPTH = 8;

type Ctx = { sources: Set<string>; errors: string[]; components: Components; widgets: Widgets; project?: string; skins?: Set<string>; anySource?: boolean };

/**
 * Validates a page; with a project context, component instances (`{c: "cq.Decision", …}`) are checked against
 * their definition and expanded, so `page.body` of the result holds catalog blocks only.
 */
export function validatePage(input: unknown, context: ProjectContext = {}): Validation {
  const meta = pageSchema.safeParse(input);
  if (!meta.success) return { ok: false, errors: issues(meta.error, '') };

  const errors: string[] = [];
  const sources = new Set(Object.keys(meta.data.data));
  meta.data.persist?.forEach((s, i) => sources.has(s) || errors.push(`persist[${i}]: unknown source "${s}" (declare it in data)`));
  for (const [s, params] of Object.entries(meta.data.sourceParams ?? {})) {
    if (!meta.data.persist?.includes(s)) errors.push(`sourceParams.${s}: only for persisted sources (list "${s}" in persist)`);
    for (const k of Object.keys(params)) if (k === 'task' || k === 'source') errors.push(`sourceParams.${s}.${k}: reserved by the rows API`);
  }
  const project = meta.data.project;
  const skins = context.theme ? new Set(Object.keys(context.theme.skins)) : undefined;
  if (meta.data.skin && !skins?.has(meta.data.skin)) {
    errors.push(`skin: unknown skin "${meta.data.skin}"${skins ? ` (project "${project}" has: ${[...skins].join(', ')})` : project ? ` (project "${project}" has no theme)` : ' (set "project" to use a project theme)'}`);
  }
  const ctx: Ctx = { sources, errors, components: context.components ?? {}, widgets: context.widgets ?? {}, project, skins, anySource: context.anySource };
  const body = meta.data.body.flatMap((n, i) => validateNode(n, `body[${i}]`, ctx, 0));
  if (meta.data.layout && !errors.length) errors.push(...layoutErrors(meta.data.layout, body));

  return errors.length ? { ok: false, errors } : { ok: true, page: { ...meta.data, body } as PageSpec };
}

/** Skin the page renders with (page.skin, else the theme default). */
export const skinOf = (page: { skin?: string }, theme?: Theme) => pageSkin(theme, page.skin);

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

/** Validates one node; returns it with component instances expanded (an instance may become several blocks). */
function validateNode(node: unknown, path: string, ctx: Ctx, depth: number): Node[] {
  const { errors, sources } = ctx;
  const c = (node as { c?: string })?.c;
  if (isComponentName(c) && ctx.widgets[c]) return expandWidgetNode(node as Node, c, path, ctx);
  if (isComponentName(c)) return expandNode(node as Node, c, path, ctx, depth);
  if (c === 'Widget') {
    errors.push(`${path}.c: "Widget" is internal: use a project widget by name (${Object.keys(ctx.widgets).join(', ') || 'save_widget, then e.g. travel.LiveMap'})`);
    return [];
  }
  if (!c || !(c in blocks)) {
    const own = [...Object.keys(ctx.components), ...Object.keys(ctx.widgets)];
    errors.push(`${path}.c: must be one of ${blockNames.join('|')}${own.length ? `|${own.join('|')}` : ''}`);
    return [];
  }
  // `hidden` and `skin` are accepted on every block: hidden = kept in the spec, left out of the built page
  // (see publishedBody); skin = render this block with another skin of the project theme.
  const { c: _, hidden, skin, ...props } = node as Node;
  if (hidden !== undefined && typeof hidden !== 'boolean') errors.push(`${path}.hidden: must be true or false`);
  if (skin !== undefined && !(typeof skin === 'string' && ctx.skins?.has(skin))) {
    errors.push(`${path}.skin: unknown skin "${String(skin)}"${ctx.skins ? ` (theme skins: ${[...ctx.skins].join(', ')})` : ' (the page has no project theme)'}`);
  }
  const parsed = blocks[c as BlockName].props.strict().safeParse(props);
  if (!parsed.success) {
    errors.push(...issues(parsed.error, path));
    return [];
  }

  errors.push(...(crossChecks[c as BlockName]?.(parsed.data) ?? []).map((e) => `${path}.${e}`));
  for (const ref of sourceRefs(parsed.data)) {
    if (!ctx.anySource && !sources.has(ref)) errors.push(`${path}: unknown source "${ref}" (declare it in data)`);
  }
  if (Array.isArray(props.children)) {
    const children = props.children.flatMap((n, i) => validateNode(n, `${path}.children[${i}]`, ctx, depth));
    return [{ ...(node as Node), children }];
  }
  return [node as Node];
}

/** A widget instance → the internal Widget block (its source props checked against the page data). */
function expandWidgetNode(node: Node, name: string, path: string, ctx: Ctx): Node[] {
  const def = ctx.widgets[name];
  if (COMPONENT_NAME.exec(name)![1] !== ctx.project) {
    ctx.errors.push(`${path}.c: widget "${name}" belongs to project "${COMPONENT_NAME.exec(name)![1]}"`);
    return [];
  }
  if (node.hidden !== undefined && typeof node.hidden !== 'boolean') ctx.errors.push(`${path}.hidden: must be true or false`);
  const r = expandWidget(node, def);
  if (!r.ok) {
    ctx.errors.push(...r.errors.map((e) => `${path}.${e}`));
    return [];
  }
  for (const k of def.sources ?? []) {
    const v = (node as Record<string, unknown>)[k];
    if (typeof v === 'string' && v && !ctx.anySource && !ctx.sources.has(v)) ctx.errors.push(`${path}.${k}: unknown source "${v}" (declare it in data)`);
  }
  return [r.node as Node];
}

function expandNode(node: Node, name: string, path: string, ctx: Ctx, depth: number): Node[] {
  const def = ctx.components[name];
  if (!def) {
    const prefix = COMPONENT_NAME.exec(name)![1];
    const why = !ctx.project ? 'set "project" on the page to use project components'
      : prefix !== ctx.project ? `the page belongs to project "${ctx.project}"`
        : `project "${ctx.project}" has ${Object.keys(ctx.components).join(', ') || 'no components'}`;
    ctx.errors.push(`${path}.c: unknown component "${name}" (${why})`);
    return [];
  }
  if (depth >= MAX_DEPTH) {
    ctx.errors.push(`${path}: components nested deeper than ${MAX_DEPTH} (a component that uses itself?)`);
    return [];
  }
  if (node.hidden !== undefined && typeof node.hidden !== 'boolean') ctx.errors.push(`${path}.hidden: must be true or false`);
  const r = expandInstance(node, def);
  if (!r.ok) {
    ctx.errors.push(...r.errors.map((e) => (e.startsWith(name) ? `${path}: ${e}` : `${path}.${e}`)));
    return [];
  }
  // Errors inside the expansion point at the instance, then the block of the component body.
  return r.nodes.flatMap((n, i) => validateNode(n, `${path}<${name}>[${i}]`, ctx, depth + 1));
}

/** Form fields (Form, DataTable actions): unique names, allowCustom only where there is a list to pick from. */
function fieldChecks(fields: FormField[], at: string): string[] {
  return fields.flatMap((f, i) => [
    ...(fields.findIndex((g) => g.name === f.name) < i ? [`${at}[${i}].name: duplicate "${f.name}"`] : []),
    ...(f.allowCustom && f.type !== 'select' && f.type !== 'multiselect' ? [`${at}[${i}].allowCustom: only for type select | multiselect`] : []),
  ]);
}

/** Reference checks Zod can't express (ids that must exist elsewhere in the same block). */
const crossChecks: Partial<Record<BlockName, (props: any) => string[]>> = {
  Diagram: (p: PropsOf<'Diagram'>) => {
    const ids = new Set(p.nodes.map((n) => n.id));
    return (p.edges ?? []).flatMap((e, i) =>
      [e.from, e.to].filter((id) => !ids.has(id)).map((id) => `edges[${i}]: unknown node "${id}"`));
  },
  Form: (p: PropsOf<'Form'>) => fieldChecks(p.fields, 'fields'),
  DataTable: (p: PropsOf<'DataTable'>) => [
    ...(p.actions?.create ? fieldChecks(p.actions.create.fields, 'actions.create.fields') : []),
    ...(p.actions?.row ?? []).flatMap((a, i) => [
      ...(a.fields?.length || a.confirm ? [] : [`actions.row[${i}]: needs fields (a form) or confirm (a confirm dialog)`]),
      ...fieldChecks(a.fields ?? [], `actions.row[${i}].fields`),
    ]),
  ],
  DataChart: (p: PropsOf<'DataChart'>) => (p.kind === 'scatter' ? []
    : (['xLabel', 'size', 'label', 'color', 'median'] as const).filter((k) => p[k] !== undefined).map((k) => `${k}: only for kind "scatter"`)),
  // Without a source every id must be in the block; with one, rows may bring the missing nodes.
  Flow: (p: PropsOf<'Flow'>) => {
    const nodes = p.nodes ?? [];
    const ids = new Set(nodes.map((n) => n.id));
    const dup = nodes.flatMap((n, i) => (nodes.findIndex((m) => m.id === n.id) < i ? [`nodes[${i}].id: duplicate "${n.id}"`] : []));
    if (p.source) return dup;
    return [
      ...dup,
      ...nodes.flatMap((n, i) => (n.parent && !ids.has(n.parent) ? [`nodes[${i}].parent: unknown node "${n.parent}"`] : [])),
      ...(p.edges ?? []).flatMap((e, i) => [e.from, e.to].filter((id) => !ids.has(id)).map((id) => `edges[${i}]: unknown node "${id}"`)),
    ];
  },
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

/** Items are keyed by id in practice blocks, so ids must be unique. */
function duplicateIds(items: { id: string }[]): string[] {
  const seen = new Set<string>();
  return items.flatMap((it, i) => (seen.has(it.id) ? [`items[${i}].id: duplicate "${it.id}"`] : (seen.add(it.id), [])));
}

/**
 * The tree as published: blocks marked `"hidden": true` (drafts, internal notes) are dropped with their
 * children; the flag itself is removed from the rest. The spec keeps them, so they can be shown again.
 */
export function publishedBody(nodes: Node[]): Node[] {
  return nodes.filter((n) => n.hidden !== true).map((n) => {
    const { hidden: _, ...rest } = n;
    return (Array.isArray(n.children) ? { ...rest, children: publishedBody(n.children) } : rest) as Node;
  });
}

/** What identifies a block when it moves: its kind and its id / title / ref / first text. */
const signatureOf = (n: Node): string => {
  const label = n.id ?? n.ref ?? n.title ?? n.label ?? (typeof n.text === 'string' ? n.text : Array.isArray(n.text) ? n.text[0] : '') ?? '';
  return `${n.c}:${String(label).slice(0, 80)}`;
};

/** Blocks marked hidden (not the ones inside them): path + signature. */
export function hiddenBlocks(nodes: Node[], parent = 'body'): { path: string; sig: string }[] {
  return nodes.flatMap((n, i) => {
    const path = `${parent}[${i}]`;
    if (n.hidden === true) return [{ path, sig: signatureOf(n) }];
    return Array.isArray(n.children) ? hiddenBlocks(n.children, `${path}.children`) : [];
  });
}

/**
 * Blocks hidden in `before` that `after` would publish: matched by signature, so moving a hidden block
 * (builder drag and drop) is not a loss. A block deleted outright is not a loss either (it is not published).
 */
export function unhiddenBlocks(before: Node[], after: Node[]): string[] {
  const stillHidden = hiddenBlocks(after).map((h) => h.sig);
  const present = new Set<string>();
  const walk = (nodes: Node[]) => nodes.forEach((n) => { present.add(signatureOf(n)); if (Array.isArray(n.children)) walk(n.children); });
  walk(after);
  return hiddenBlocks(before).filter((h) => {
    const i = stillHidden.indexOf(h.sig);
    if (i >= 0) { stillHidden.splice(i, 1); return false; }
    return present.has(h.sig);
  }).map((h) => `${h.path} (${h.sig})`);
}

/** Number of blocks marked hidden anywhere in the tree. */
export function hiddenCount(nodes: Node[]): number {
  return nodes.reduce((sum, n) => sum + (n.hidden === true ? 1 : 0) + (Array.isArray(n.children) ? hiddenCount(n.children) : 0), 0);
}

/** True when any block of the tree needs JS (data-bound pages hydrate anyway). */
export function usesInteractive(nodes: Node[]): boolean {
  return nodes.some((n) => interactiveBlocks.has(n.c) || (Array.isArray(n.children) && usesInteractive(n.children)));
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
