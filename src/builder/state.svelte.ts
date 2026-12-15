// Page builder state (Svelte 5 runes): the spec being edited, selection, drag and drop, undo/redo, the
// validation result and where the spec is saved. Tree edits are the pure functions of model.ts.
import { hiddenCount, isComponentName, publishedBody, validatePage, type Node, type ProjectContext } from '../catalog/index.ts';
import {
  History, blankSpec, dropSlot, duplicate, errorsByNode, getNode, insert, isPrefix, move, pathKey, remove, replace, withAssetBase, withData,
  type Path, type Spec, type Where,
} from './model.ts';
import { componentInfo, type BlockInfo, type Sample } from './schema.ts';

export type Target =
  | { kind: 'none' }
  | { kind: 'page'; id: string; version?: number }
  /** project: kept in that project's store (PUT /api/projects/<p>/templates/<id>); absent = shared ("_") */
  | { kind: 'template'; id: string; project?: string; version?: number }
  | { kind: 'lesson'; skill: string; slug: string; version?: number };

export type Drag = { kind: 'new'; name: string } | { kind: 'move'; path: Path };
export type Hover = { key: string; where: Where } | { key: 'end'; where: 'after' };

const DRAFT = 'mk-builder-draft';

export function targetLabel(t: Target): string {
  if (t.kind === 'page') return `Trang ${t.id}${t.version ? ` · v${t.version}` : t.version === 0 ? ' · mới' : ''}`;
  if (t.kind === 'template') return `Template ${t.project ? `${t.project}/` : ''}${t.id}${t.version ? ` · v${t.version}` : ''}`;
  if (t.kind === 'lesson') return `Bài ${t.skill}/${t.slug}`;
  return 'Bản nháp (chưa lưu)';
}

export class Builder {
  spec = $state.raw<Spec>(blankSpec());
  selected = $state.raw<Path | null>(null);
  target = $state.raw<Target>({ kind: 'none' });
  dirty = $state(false);
  drag = $state.raw<Drag | null>(null);
  hover = $state.raw<Hover | null>(null);
  mode = $state<'edit' | 'preview'>('edit');
  /** Bumped on every commit / undo so canUndo / canRedo re-read. */
  tick = $state(0);
  /** Components + theme of the page's project (fetched from the API when spec.project is set). */
  context = $state.raw<ProjectContext>({});
  /** Project whose context is loaded ('' = none). */
  project = $state('');
  validation = $derived(validatePage(this.spec, this.context));
  errors = $derived(this.validation.ok ? [] : this.validation.errors);
  byNode = $derived(errorsByNode(this.errors));
  selectedNode = $derived(this.selected ? getNode(this.spec.body, this.selected) : undefined);
  /** Blocks marked hidden: kept in the spec, left out of the published build. */
  hidden = $derived(hiddenCount(this.spec.body));
  /** Where the open page's images are on this site (the full build copies public/tasks/<id>/ there). */
  assetBase = $derived(this.target.kind === 'page' ? `${import.meta.env.BASE_URL}tasks/${this.target.id}/` : null);
  /** Body as shown in the preview: published (no hidden blocks), images resolved. */
  published = $derived.by(() => {
    // Valid: project components expanded to catalog blocks. Invalid: the raw tree (unknown blocks show as broken).
    const body = publishedBody(this.validation.ok ? this.validation.page.body : this.spec.body);
    return this.assetBase ? withAssetBase(body, this.assetBase) : body;
  });

  info = $state.raw<Record<string, BlockInfo>>({});
  samples: Record<string, Sample>;
  private readonly catalogInfo: Record<string, BlockInfo>;
  private readonly catalogSamples: Record<string, Sample>;
  private history = new History<Spec>();
  private lastMerge: { key: string; at: number } | null = null;

  constructor(info: BlockInfo[], samples: Record<string, Sample>) {
    this.catalogInfo = Object.fromEntries(info.map((b) => [b.name, b]));
    this.catalogSamples = samples;
    this.info = this.catalogInfo;
    this.samples = samples;
    try {
      const draft = JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as { spec: Spec; target: Target } | null;
      if (draft?.spec?.body) { this.spec = draft.spec; this.target = draft.target ?? { kind: 'none' }; }
    } catch { /* no draft */ }
  }

  get canUndo() { void this.tick; return this.history.canUndo; }
  get canRedo() { void this.tick; return this.history.canRedo; }

  /** Every edit goes through here. `merge`: typing in one field within 1 s is one undo step. */
  commit(next: Spec, opts: { select?: Path | null; merge?: string } = {}) {
    const now = Date.now();
    const merged = opts.merge && this.lastMerge?.key === opts.merge && now - this.lastMerge.at < 1000;
    if (!merged) this.history.push(this.spec);
    this.lastMerge = opts.merge ? { key: opts.merge, at: now } : null;
    this.spec = next;
    if (opts.select !== undefined) this.selected = opts.select;
    this.dirty = true;
    this.tick++;
    this.saveDraft();
  }

  undo() { const prev = this.history.undo(this.spec); if (prev) { this.spec = prev; this.afterJump(); } }
  redo() { const next = this.history.redo(this.spec); if (next) { this.spec = next; this.afterJump(); } }
  private afterJump() {
    if (this.selected && !getNode(this.spec.body, this.selected)) this.selected = null;
    this.lastMerge = null;
    this.dirty = true;
    this.tick++;
    this.saveDraft();
  }

  saveDraft() {
    try { localStorage.setItem(DRAFT, JSON.stringify({ spec: this.spec, target: this.target })); } catch { /* quota */ }
  }

  /** Open a spec (template, stored page, lesson, pasted JSON). */
  load(spec: Spec, target: Target) {
    this.history.push(this.spec);
    this.spec = $state.snapshot(spec) as Spec; // specs may come from reactive state (dialogs)
    this.target = target;
    this.selected = null;
    this.dirty = false;
    this.lastMerge = null;
    this.tick++;
    this.saveDraft();
  }

  /** Use a project's components (palette group, inspector, canvas) and theme (validation of skins). */
  useProject(project: string, context: ProjectContext) {
    const defs = Object.values(context.components ?? {});
    this.project = project;
    this.context = context;
    this.info = { ...Object.fromEntries(defs.map((d) => [d.name, componentInfo(d)])), ...this.catalogInfo };
    this.samples = { ...this.catalogSamples, ...Object.fromEntries(defs.map((d) => [d.name, { node: { ...d.example, c: d.name } as Node }])) };
  }

  /** A component instance as catalog blocks (canvas preview); [] when it does not expand. */
  expand(node: Node): Node[] {
    if (!isComponentName(node.c)) return [node];
    const r = validatePage({ title: 'x', project: this.project || undefined, data: this.spec.data ?? {}, body: [{ ...node, hidden: undefined }] }, this.context);
    return r.ok ? r.page.body : [];
  }

  saved(target: Target) { this.target = target; this.dirty = false; this.saveDraft(); }

  select(path: Path | null) { this.selected = path; }

  /** A node as drawn on the canvas (image names resolved). */
  shown(node: Node): Node { return this.assetBase ? withAssetBase([node], this.assetBase)[0] : node; }

  // ── hide / show when publishing ──
  isHidden(path: Path) { return getNode(this.spec.body, path)?.hidden === true; }
  /** Hidden itself or inside a hidden block. */
  hiddenAt(path: Path) { return path.some((_, n) => this.isHidden(path.slice(0, n + 1))); }
  toggleHidden(path: Path) {
    const node = getNode(this.spec.body, path);
    if (!node) return;
    const next = { ...node } as Node;
    if (node.hidden === true) delete next.hidden; else next.hidden = true;
    this.updateNode(path, next);
  }

  // ── tree edits ──
  updateNode(path: Path, node: Node, merge?: string) { this.commit({ ...this.spec, body: replace(this.spec.body, path, node) }, { merge }); }
  setPage(fields: Record<string, unknown>, merge?: string) {
    const next = { ...this.spec, ...fields } as Spec;
    for (const [k, v] of Object.entries(fields)) if (v === undefined) delete next[k];
    this.commit(next, { merge });
  }
  removeAt(path: Path) { this.commit({ ...this.spec, body: remove(this.spec.body, path) }, { select: null }); }
  duplicateAt(path: Path) { const r = duplicate(this.spec.body, path); this.commit({ ...this.spec, body: r.body }, { select: r.path }); }
  shift(path: Path, by: -1 | 1) {
    const i = path.at(-1)! + by;
    const siblings = path.length === 1 ? this.spec.body : getNode(this.spec.body, path.slice(0, -1))?.children ?? [];
    if (i < 0 || i >= siblings.length) return;
    const r = move(this.spec.body, path, path.slice(0, -1), by > 0 ? i + 1 : i);
    this.commit({ ...this.spec, body: r.body }, { select: r.path });
  }

  /** Insert a block from the palette: at a slot, or after / inside the selection, or at the end. */
  add(name: string, slot?: { parent: Path; index: number }) {
    const sample = this.samples[name];
    if (!sample) return;
    if (!slot) {
      const sel = this.selected;
      const node = sel ? getNode(this.spec.body, sel) : undefined;
      slot = !sel || !node ? { parent: [], index: this.spec.body.length }
        : this.info[node.c]?.container ? dropSlot(sel, 'inside', node.children?.length ?? 0)
        : dropSlot(sel, 'after');
    }
    const r = insert(this.spec.body, slot.parent, slot.index, sample.node);
    this.commit(withData({ ...this.spec, body: r.body }, sample.data), { select: r.path });
  }

  // ── drag and drop (canvas and outline share it) ──
  /** Where the pointer is over a node element: edges = before / after, middle of a container = inside. */
  whereOver(el: HTMLElement, clientY: number, container: boolean): Where {
    const r = el.getBoundingClientRect();
    const y = (clientY - r.top) / Math.max(r.height, 1);
    if (!container) return y < 0.5 ? 'before' : 'after';
    return y < 0.2 ? 'before' : y > 0.8 ? 'after' : 'inside';
  }

  canDrop(path: Path): boolean {
    return !(this.drag?.kind === 'move' && isPrefix(this.drag.path, path));
  }

  dropOn(path: Path | 'end', where: Where) {
    const drag = this.drag;
    this.drag = null;
    this.hover = null;
    if (!drag) return;
    const slot = path === 'end'
      ? { parent: [], index: this.spec.body.length }
      : dropSlot(path, where, getNode(this.spec.body, path)?.children?.length ?? 0);
    if (drag.kind === 'new') return this.add(drag.name, slot);
    if (path !== 'end' && !this.canDrop(path)) return;
    const r = move(this.spec.body, drag.path, slot.parent, slot.index);
    if (r.body !== this.spec.body) this.commit({ ...this.spec, body: r.body }, { select: r.path });
  }

  hoverKey(path: Path | 'end') { return path === 'end' ? 'end' : pathKey(path); }
}
