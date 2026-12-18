// Project scope (issue #23): templates, components and theme of a project, kept in the page store
// (mk_project_items / projects/<project>/), shared by the MCP tools, the HTTP API and the build.
//
// - template  : a starter page spec; get_template looks in the project, then the shared "_" templates in the store,
//               then the kit's templates/*.json.
// - component : a composite block made of catalog blocks (src/catalog/component.ts), expanded before validation.
// - widget    : a component with its own HTML / JS run in a sandboxed iframe (src/catalog/widget.ts); approved by a person
//               when it asks for network / location / writes / popups.
// - theme     : design tokens per skin (src/catalog/theme.ts), applied to the project's pages at build time.
//
// Writes are checked like pages: an existing item is replaced only against the version read (428 / 409).
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  PROJECT, SHARED_PROJECT, componentSchema, contextFromItems, componentSignature, definitionErrors, expandInstance, issues, themeErrors,
  themeSchema, validatePage, type ComponentDef, type Components, type ProjectContext, type Theme,
  widgetSchema, widgetErrors, widgetSignature, needsApproval, isApproved, expandWidget, type WidgetDef,
} from '../src/catalog/index.ts';
import { ConflictError, ID, type ItemKind, type ItemMeta, type PageDoc, type PageStore } from '../db/index.ts';
import { ROOT, checkTask } from './repo.ts';

export const KIT_TEMPLATES = join(ROOT, 'templates');
export const THEME_NAME = 'theme';

export type ItemResult = { ok: true; item: ItemMeta } | { ok: false; errors: string[]; conflict?: number; precondition?: boolean };
export type ItemWrite = { expectVersion?: number; requireVersion?: boolean; note?: string };

const checkProject = (project: unknown, shared = false): string | null =>
  typeof project === 'string' && (PROJECT.test(project) || (shared && project === SHARED_PROJECT))
    ? null : `project: "${String(project)}" is not a project key (lowercase letters, digits, -${shared ? '; "_" = shared' : ''})`;

/** Components and theme of a project, as the catalog needs them to validate / build its pages. */
export async function projectContext(store: PageStore, project: string | undefined): Promise<ProjectContext> {
  if (!project || !PROJECT.test(project)) return {};
  const items = await Promise.all((await store.listItems({ project }))
    .filter((m) => m.kind !== 'template')
    .map((m) => store.getItem(project, m.kind, m.name)));
  return contextFromItems(items.flatMap((i) => (i ? [i] : [])));
}

const projectOfSpec = (spec: unknown): string | undefined => {
  const p = (spec as { project?: unknown } | null)?.project;
  return typeof p === 'string' ? p : undefined;
};

/** Context of the project a spec declares (`"project": "cq"`); empty without one. */
export const contextOf = (store: PageStore, spec: unknown) => projectContext(store, projectOfSpec(spec));

async function write(store: PageStore, project: string, kind: ItemKind, name: string, doc: PageDoc, opts: ItemWrite): Promise<ItemResult> {
  if (opts.requireVersion && opts.expectVersion === undefined) {
    const current = await store.getItem(project, kind, name);
    if (current) return { ok: false, precondition: true, conflict: current.version, errors: [`${kind} "${project}/${name}" exists (v${current.version}): read it first and send that version`] };
  }
  try {
    return { ok: true, item: await store.putItem(project, kind, name, doc, { expectVersion: opts.expectVersion, note: opts.note }) };
  } catch (e) {
    if (e instanceof ConflictError) return { ok: false, conflict: e.current, errors: [`conflict: ${kind} "${project}/${name}" is at v${e.current}, you sent v${opts.expectVersion} — read it again`] };
    throw e;
  }
}

// ── templates ──────────────────────────────────────────────────────────────

/** Validate a template against the catalog + the project's components / theme, then store it. */
export async function saveTemplate(store: PageStore, project: string, name: string, spec: unknown, opts: ItemWrite = {}, context?: ProjectContext): Promise<ItemResult> {
  const bad = checkProject(project, true) ?? (ID.test(name) ? null : `name: "${name}" (letters, digits, - or _)`);
  if (bad) return { ok: false, errors: [bad] };
  const declared = projectOfSpec(spec);
  if (project !== SHARED_PROJECT && declared !== undefined && declared !== project) {
    return { ok: false, errors: [`project: the template declares "${declared}", it is saved in "${project}"`] };
  }
  const r = checkTask(spec, undefined, context ?? await projectContext(store, project === SHARED_PROJECT ? declared : project));
  if (!r.ok) return r;
  return write(store, project, 'template', name, spec as PageDoc, opts);
}

export type TemplateHit = { name: string; source: 'project' | 'shared' | 'kit'; project?: string; version?: number; spec: PageDoc };

/** Project template first, then the shared ones in the store, then the kit's templates/<name>.json. */
export async function getTemplate(store: PageStore, name: string, project?: string): Promise<TemplateHit | null> {
  if (!ID.test(name)) return null;
  if (project && PROJECT.test(project)) {
    const own = await store.getItem(project, 'template', name);
    if (own) return { name, source: 'project', project, version: own.version, spec: own.doc };
  }
  const shared = await store.getItem(SHARED_PROJECT, 'template', name);
  if (shared) return { name, source: store.driver === 'file' ? 'kit' : 'shared', version: shared.version, spec: shared.doc };
  const text = await readFile(join(KIT_TEMPLATES, `${name}.json`), 'utf8').catch(() => null);
  return text === null ? null : { name, source: 'kit', spec: JSON.parse(text) as PageDoc };
}

export type StoreTemplate = { project: string; name: string; version: number; updatedAt: string; title?: string; summary?: string };

/** Every template kept in the store, of every project ("_" = shared), with its title — what the home gallery and the
 *  page builder list next to the kit's templates/*.json. The file driver keeps "_" in templates/ (the kit): left out. */
export async function listStoreTemplates(store: PageStore): Promise<StoreTemplate[]> {
  const metas = (await store.listItems({ kind: 'template' })).filter((m) => !(store.driver === 'file' && m.project === SHARED_PROJECT));
  const out = await Promise.all(metas.map(async (m) => {
    const doc = (await store.getItem(m.project, 'template', m.name))?.doc as { title?: unknown; summary?: unknown } | undefined;
    return {
      project: m.project, name: m.name, version: m.version, updatedAt: m.updatedAt,
      ...(typeof doc?.title === 'string' ? { title: doc.title } : {}), ...(typeof doc?.summary === 'string' ? { summary: doc.summary } : {}),
    };
  }));
  return out.sort((a, b) => a.project.localeCompare(b.project) || a.name.localeCompare(b.name));
}

/** Template names visible to a project: its own, then shared / kit ones (deduplicated, first wins). */
export async function listTemplates(store: PageStore, project?: string): Promise<{ name: string; source: TemplateHit['source']; version?: number }[]> {
  const out = new Map<string, { name: string; source: TemplateHit['source']; version?: number }>();
  if (project && PROJECT.test(project)) {
    for (const m of await store.listItems({ project, kind: 'template' })) out.set(m.name, { name: m.name, source: 'project', version: m.version });
  }
  for (const m of await store.listItems({ project: SHARED_PROJECT, kind: 'template' })) {
    if (!out.has(m.name)) out.set(m.name, { name: m.name, source: store.driver === 'file' ? 'kit' : 'shared', version: m.version });
  }
  for (const f of (await readdir(KIT_TEMPLATES).catch(() => [] as string[])).filter((f) => f.endsWith('.json')).sort()) {
    const name = f.slice(0, -5);
    if (!out.has(name)) out.set(name, { name, source: 'kit' });
  }
  return [...out.values()];
}

// ── components ─────────────────────────────────────────────────────────────

/** Definition checks + the example expanded and validated as a page, with the project's other components. */
export function checkComponent(def: unknown, project: string, others: Components = {}, theme?: Theme): { ok: true; def: ComponentDef; expanded: unknown[] } | { ok: false; errors: string[] } {
  const parsed = componentSchema.safeParse(def);
  if (!parsed.success) return { ok: false, errors: issues(parsed.error, '') };
  const errors = definitionErrors(parsed.data, project);
  if (errors.length) return { ok: false, errors };
  const components = { ...others, [parsed.data.name]: parsed.data };
  const page = { title: 'example', project, body: [{ ...parsed.data.example, c: parsed.data.name }] };
  // The example stands alone (no page data), so data-bound blocks (DataTable, StatCards…) may name any source.
  const r = validatePage(page, { components, theme, anySource: true });
  if (!r.ok) return { ok: false, errors: r.errors.map((e) => e.replace(/^body\[0\]/, 'example')) };
  return { ok: true, def: parsed.data, expanded: r.page.body };
}

export async function saveComponent(store: PageStore, project: string, def: unknown, opts: ItemWrite = {}): Promise<ItemResult & { expanded?: unknown[] }> {
  const bad = checkProject(project);
  if (bad) return { ok: false, errors: [bad] };
  const { components, theme } = await projectContext(store, project);
  const r = checkComponent(def, project, components, theme);
  if (!r.ok) return r;
  const w = await write(store, project, 'component', r.def.name, r.def as unknown as PageDoc, opts);
  return w.ok ? { ...w, expanded: r.expanded } : w;
}

export type ComponentView = { def: ComponentDef; version: number; signature: string; expanded: unknown[] };

/** A component with its example expanded to catalog blocks (what an agent checks before using it). */
export async function getComponentDef(store: PageStore, name: string, project?: string): Promise<ComponentView | null> {
  const prefix = name.split('.')[0];
  if (!PROJECT.test(prefix) || (project && project !== prefix)) return null;
  const item = await store.getItem(prefix, 'component', name).catch(() => null);
  if (!item) return null;
  const def = item.doc as unknown as ComponentDef;
  const { components, theme } = await projectContext(store, prefix);
  const r = validatePage({ title: 'example', project: prefix, body: [{ ...def.example, c: name }] }, { components, theme });
  const direct = expandInstance({ ...def.example, c: name }, def);
  return { def, version: item.version, signature: componentSignature(def), expanded: r.ok ? r.page.body : direct.ok ? direct.nodes : [] };
}

/** Catalog lines a project adds: one signature per component. */
export async function projectCatalog(store: PageStore, project: string): Promise<string> {
  const { components, widgets, theme } = await projectContext(store, project);
  const lines = [...Object.values(components).map(componentSignature), ...Object.values(widgets ?? {}).map(widgetSignature)];
  const skins = theme ? Object.keys(theme.skins) : [];
  return [
    `\n# project ${project}: page "project": "${project}"${skins.length ? `; skins: ${skins.join('|')} (page "skin", or "skin" on any block; default ${theme?.default ?? skins[0]})` : '; no theme'}`,
    ...(lines.length ? lines : ['(no components yet: save_component)']),
  ].join('\n');
}

// ── widgets ────────────────────────────────────────────────────────────────

/** Definition checks + the example validated as an instance. `approved` is never taken from the caller. */
export function checkWidget(def: unknown, project: string): { ok: true; def: WidgetDef; expanded: unknown } | { ok: false; errors: string[] } {
  const parsed = widgetSchema.safeParse(def);
  if (!parsed.success) return { ok: false, errors: issues(parsed.error, '') };
  const { approved: _, ...clean } = parsed.data;
  const errors = widgetErrors(clean, project);
  if (errors.length) return { ok: false, errors };
  const r = expandWidget({ ...clean.example, c: clean.name }, { ...clean, approved: { by: 'check', at: '' } });
  if (!r.ok) return { ok: false, errors: r.errors.map((e) => `example.${e}`) };
  return { ok: true, def: clean, expanded: { ...r.node, html: `(${clean.html.length} chars)` } };
}

export async function saveWidget(store: PageStore, project: string, def: unknown, opts: ItemWrite = {}): Promise<ItemResult & { expanded?: unknown; approval?: string }> {
  const bad = checkProject(project);
  if (bad) return { ok: false, errors: [bad] };
  const r = checkWidget(def, project);
  if (!r.ok) return r;
  const { components } = await projectContext(store, project);
  if (components?.[r.def.name]) return { ok: false, errors: [`name: "${r.def.name}" is already a component of project "${project}"`] };
  const w = await write(store, project, 'widget', r.def.name, r.def as unknown as PageDoc, opts);
  const approval = needsApproval(r.def)
    ? `waits for approval (it asks for network / location / writes / popups): a person runs "npm run page -- widget-approve ${r.def.name}"; until then pages show a "chờ duyệt" note`
    : 'no capability outside the frame: usable at once';
  return w.ok ? { ...w, expanded: r.expanded, approval } : w;
}

export type WidgetView = { def: WidgetDef; version: number; signature: string; approved: boolean };

export async function getWidgetDef(store: PageStore, name: string): Promise<WidgetView | null> {
  const prefix = name.split('.')[0];
  if (!PROJECT.test(prefix)) return null;
  const item = await store.getItem(prefix, 'widget', name).catch(() => null);
  if (!item) return null;
  const def = widgetSchema.parse(item.doc);
  return { def, version: item.version, signature: widgetSignature(def), approved: isApproved(def) };
}

/** A person approves the widget as stored now (version read); saving it again drops the approval. */
export async function approveWidget(store: PageStore, name: string, by: string, expectVersion?: number): Promise<ItemResult> {
  const view = await getWidgetDef(store, name);
  if (!view) return { ok: false, errors: [`widget "${name}" not found`] };
  const doc = { ...view.def, approved: { by, at: new Date().toISOString() } };
  return write(store, name.split('.')[0], 'widget', name, doc as unknown as PageDoc, { expectVersion: expectVersion ?? view.version, note: `approved by ${by}` });
}

// ── theme ──────────────────────────────────────────────────────────────────

export function checkTheme(theme: unknown): { ok: true; theme: Theme } | { ok: false; errors: string[] } {
  const parsed = themeSchema.safeParse(theme);
  if (!parsed.success) return { ok: false, errors: issues(parsed.error, 'theme') };
  const errors = themeErrors(parsed.data).map((e) => `theme.${e}`);
  return errors.length ? { ok: false, errors } : { ok: true, theme: parsed.data };
}

export async function saveTheme(store: PageStore, project: string, theme: unknown, opts: ItemWrite = {}): Promise<ItemResult> {
  const bad = checkProject(project);
  if (bad) return { ok: false, errors: [bad] };
  const r = checkTheme(theme);
  if (!r.ok) return r;
  // Pages and templates of the project that use a skin the new theme drops would stop building.
  const used = await skinsInUse(store, project);
  const missing = [...used.keys()].filter((s) => !r.theme.skins[s]);
  if (missing.length) return { ok: false, errors: missing.map((s) => `theme.skins: "${s}" is used by ${[...(used.get(s) ?? [])].join(', ')}; keep it`) };
  return write(store, project, 'theme', THEME_NAME, r.theme as unknown as PageDoc, opts);
}

/** skin → where it is used (pages of the project, its components / templates). */
async function skinsInUse(store: PageStore, project: string): Promise<Map<string, Set<string>>> {
  const used = new Map<string, Set<string>>();
  const add = (skin: unknown, where: string) => { if (typeof skin === 'string') { if (!used.has(skin)) used.set(skin, new Set()); used.get(skin)!.add(where); } };
  const walk = (value: unknown, where: string): void => {
    if (Array.isArray(value)) return value.forEach((v) => walk(v, where));
    if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) (k === 'skin' ? add(v, where) : walk(v, where));
  };
  for (const m of await store.list()) {
    const page = await store.get(m.id);
    if (page && projectOfSpec(page.spec) === project) walk(page.spec, `page ${m.id}`);
  }
  for (const m of await store.listItems({ project })) {
    if (m.kind === 'theme') continue;
    walk((await store.getItem(project, m.kind, m.name))?.doc, `${m.kind} ${m.name}`);
  }
  return used;
}

// ── projects ───────────────────────────────────────────────────────────────

export type ProjectSummary = { project: string; templates: number; components: number; theme: boolean; pages: number };

export async function listProjects(store: PageStore): Promise<ProjectSummary[]> {
  const out = new Map<string, ProjectSummary>();
  const of = (project: string) => out.get(project) ?? out.set(project, { project, templates: 0, components: 0, theme: false, pages: 0 }).get(project)!;
  for (const m of await store.listItems()) {
    if (m.project === SHARED_PROJECT) continue;
    const s = of(m.project);
    if (m.kind === 'template') s.templates++;
    else if (m.kind === 'component' || m.kind === 'widget') s.components++;
    else s.theme = true;
  }
  for (const m of await store.list()) {
    const p = projectOfSpec((await store.get(m.id))?.spec);
    if (p && PROJECT.test(p)) of(p).pages++;
  }
  return [...out.values()].sort((a, b) => a.project.localeCompare(b.project));
}

/**
 * A project's design system as one JSON bundle, generated by the project's own agent from its repo (single
 * source of truth) and pushed whenever it changes: { theme?, components?: Def[], templates?: {name: spec} }.
 */
export type Bundle = { theme?: unknown; components?: unknown[]; templates?: Record<string, unknown> };

export type ImportResult =
  | { ok: true; created: string[]; updated: string[]; unchanged: string[]; removed: string[]; dryRun: boolean }
  | { ok: false; errors: string[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Validates the whole bundle first (theme, then every component against the bundle's components, then every
 * template against both); writes nothing unless all of it is valid. Unchanged items keep their version;
 * prune removes the project's items the bundle no longer has. The bundle replaces the store copy (the repo
 * is the source of truth), so no per-item version is needed.
 */
export async function importProject(store: PageStore, project: string, bundle: unknown, opts: { prune?: boolean; dryRun?: boolean; note?: string } = {}): Promise<ImportResult> {
  const bad = checkProject(project);
  if (bad) return { ok: false, errors: [bad] };
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) return { ok: false, errors: ['bundle: must be an object {theme?, components?, templates?}'] };
  const extra = Object.keys(bundle).filter((k) => !['theme', 'components', 'templates'].includes(k));
  if (extra.length) return { ok: false, errors: extra.map((k) => `bundle.${k}: unknown key (theme | components | templates)`) };
  const b = bundle as Bundle;
  const errors: string[] = [];

  // Theme: the bundle's, else the stored one (components / templates may use its skins).
  let theme: Theme | undefined;
  if (b.theme !== undefined) {
    const r = checkTheme(b.theme);
    if (r.ok) theme = r.theme; else errors.push(...r.errors.map((e) => `bundle.${e}`));
  } else theme = (await projectContext(store, project)).theme;

  // Components: parse all, then check each with all of them (they may use each other).
  const defs: ComponentDef[] = [];
  if (b.components !== undefined && !Array.isArray(b.components)) errors.push('bundle.components: must be an array of definitions');
  (Array.isArray(b.components) ? b.components : []).forEach((d, i) => {
    const parsed = componentSchema.safeParse(d);
    if (!parsed.success) return void errors.push(...issues(parsed.error, `bundle.components[${i}]`));
    if (defs.some((x) => x.name === parsed.data.name)) return void errors.push(`bundle.components[${i}].name: duplicate "${parsed.data.name}"`);
    defs.push(parsed.data);
  });
  const stored = opts.prune ? {} : (await projectContext(store, project)).components ?? {};
  const components: Components = { ...stored, ...Object.fromEntries(defs.map((d) => [d.name, d])) };
  defs.forEach((d) => {
    const i = (b.components as unknown[]).findIndex((x) => (x as { name?: unknown })?.name === d.name);
    const r = checkComponent(d, project, components, theme);
    if (!r.ok) errors.push(...r.errors.map((e) => `bundle.components[${i}] (${d.name}).${e.replace(/^\(root\): /, '')}`));
  });

  const templates = Object.entries(b.templates ?? {});
  if (b.templates !== undefined && (typeof b.templates !== 'object' || Array.isArray(b.templates))) errors.push('bundle.templates: must be {name: spec}');
  for (const [name, spec] of templates) {
    if (!ID.test(name)) { errors.push(`bundle.templates.${name}: invalid name (letters, digits, - or _)`); continue; }
    const declared = projectOfSpec(spec);
    if (declared !== undefined && declared !== project) { errors.push(`bundle.templates.${name}.project: "${declared}", the bundle is for "${project}"`); continue; }
    const r = checkTask(spec, undefined, { components, theme });
    if (!r.ok) errors.push(...r.errors.map((e) => `bundle.templates.${name}.${e}`));
  }
  if (errors.length) return { ok: false, errors };

  const wanted: [ItemKind, string, unknown][] = [
    ...(theme && b.theme !== undefined ? [['theme', THEME_NAME, theme] as [ItemKind, string, unknown]] : []),
    ...defs.map((d) => ['component', d.name, d] as [ItemKind, string, unknown]),
    ...templates.map(([name, spec]) => ['template', name, spec] as [ItemKind, string, unknown]),
  ];
  const result = { ok: true as const, created: [] as string[], updated: [] as string[], unchanged: [] as string[], removed: [] as string[], dryRun: !!opts.dryRun };
  for (const [kind, name, doc] of wanted) {
    const current = await store.getItem(project, kind, name);
    const label = `${kind} ${name}`;
    if (current && same(current.doc, doc)) { result.unchanged.push(label); continue; }
    (current ? result.updated : result.created).push(label);
    if (!opts.dryRun) await store.putItem(project, kind, name, doc as PageDoc, { note: opts.note ?? 'import_project' });
  }
  if (opts.prune) {
    const keep = new Set(wanted.map(([k, n]) => `${k} ${n}`));
    for (const m of await store.listItems({ project })) {
      const label = `${m.kind} ${m.name}`;
      if (keep.has(label) || (m.kind === 'theme' && b.theme === undefined)) continue;
      result.removed.push(label);
      if (!opts.dryRun) await store.removeItem(project, m.kind, m.name);
    }
  }
  return result;
}

/** The project's items as a bundle (round-trips through importProject). */
export async function exportProject(store: PageStore, project: string): Promise<Bundle> {
  const out: Bundle = {};
  const items = await store.listItems({ project });
  for (const m of items) {
    const doc = (await store.getItem(project, m.kind, m.name))?.doc;
    if (m.kind === 'theme') out.theme = doc;
    else if (m.kind === 'component') (out.components ??= []).push(doc);
    else (out.templates ??= {})[m.name] = doc;
  }
  return out;
}
