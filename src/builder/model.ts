// Page builder model: immutable edits of a page spec's block tree, addressed by paths of child indexes
// ([] = body, [2, 0] = body[2].children[0]), plus undo/redo. Pure, unit-tested in model.test.ts.
import type { Node } from '../catalog/index.ts';

export type Path = number[];
export type Where = 'before' | 'after' | 'inside';
export type Spec = { title: string; body: Node[] } & Record<string, unknown>;

const clone = <T>(v: T): T => structuredClone(v);
export const samePath = (a: Path, b: Path) => a.length === b.length && a.every((x, i) => x === b[i]);
/** a is b or one of b's ancestors. */
export const isPrefix = (a: Path, b: Path) => a.length <= b.length && a.every((x, i) => x === b[i]);
export const pathKey = (p: Path) => p.join('.');

/** The list a parent path holds: [] → body, else that node's children (created if missing). */
function listAt(body: Node[], parent: Path, create = false): Node[] | undefined {
  let list = body;
  for (const i of parent) {
    const node = list[i];
    if (!node) return undefined;
    if (!Array.isArray(node.children)) {
      if (!create) return undefined;
      node.children = [];
    }
    list = node.children!;
  }
  return list;
}

export function getNode(body: Node[], path: Path): Node | undefined {
  if (path.length === 0) return undefined;
  return listAt(body, path.slice(0, -1))?.[path.at(-1)!];
}

export function insert(body: Node[], parent: Path, index: number, node: Node): { body: Node[]; path: Path } {
  const next = clone(body);
  const list = listAt(next, parent, true);
  if (!list) throw new Error(`no node at ${pathKey(parent)}`);
  const at = Math.max(0, Math.min(index, list.length));
  list.splice(at, 0, clone(node));
  return { body: next, path: [...parent, at] };
}

export function remove(body: Node[], path: Path): Node[] {
  const next = clone(body);
  listAt(next, path.slice(0, -1))?.splice(path.at(-1)!, 1);
  return next;
}

export function replace(body: Node[], path: Path, node: Node): Node[] {
  const next = clone(body);
  const list = listAt(next, path.slice(0, -1));
  if (!list || !list[path.at(-1)!]) throw new Error(`no node at ${pathKey(path)}`);
  list[path.at(-1)!] = clone(node);
  return next;
}

export function duplicate(body: Node[], path: Path): { body: Node[]; path: Path } {
  const node = getNode(body, path);
  if (!node) return { body, path };
  return insert(body, path.slice(0, -1), path.at(-1)! + 1, node);
}

/** Where a drop lands: before / after a node, or appended inside a container. */
export function dropSlot(path: Path, where: Where, childCount = 0): { parent: Path; index: number } {
  if (where === 'inside') return { parent: path, index: childCount };
  return { parent: path.slice(0, -1), index: path.at(-1)! + (where === 'after' ? 1 : 0) };
}

/**
 * Move a node to (parent, index) given in the coordinates of the tree before the move. Returns the tree
 * unchanged when the target is inside the moved node itself.
 */
export function move(body: Node[], from: Path, parent: Path, index: number): { body: Node[]; path: Path } {
  if (isPrefix(from, parent)) return { body, path: from };
  const node = getNode(body, from);
  if (!node) return { body, path: from };
  const without = remove(body, from);
  // Removing `from` shifts later siblings (and the target, when it sits after `from` under the same parent).
  const fromParent = from.slice(0, -1);
  const at = from.at(-1)!;
  const target = [...parent];
  let i = index;
  if (isPrefix(fromParent, parent) && parent.length > fromParent.length && target[fromParent.length] > at) target[fromParent.length]--;
  if (samePath(fromParent, parent) && index > at) i--;
  return insert(without, target, i, node);
}

/** Validation errors ("body[1].children[0].cols: …") grouped by node path key ("1.0"). */
export function errorsByNode(errors: string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const e of errors) {
    const m = e.match(/^body((?:\[\d+\](?:\.children)?)*)/);
    if (!m) { out.set('', [...(out.get('') ?? []), e]); continue; }
    const indexes = [...m[1].matchAll(/\[(\d+)\]/g)].map((x) => Number(x[1]));
    const key = pathKey(indexes);
    out.set(key, [...(out.get(key) ?? []), e.slice(m[0].length).replace(/^[.:]\s*/, '') || e]);
  }
  return out;
}

/** Undo / redo over whole specs (cheap enough: specs are small JSON). */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private limit: number;
  constructor(limit = 100) { this.limit = limit; }
  push(state: T) { this.past.push(clone(state)); if (this.past.length > this.limit) this.past.shift(); this.future = []; }
  undo(current: T): T | undefined {
    const prev = this.past.pop();
    if (prev !== undefined) this.future.push(clone(current));
    return prev;
  }
  redo(current: T): T | undefined {
    const next = this.future.pop();
    if (next !== undefined) this.past.push(clone(current));
    return next;
  }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
}

/** Blank page to start from. */
export const blankSpec = (): Spec => ({
  title: 'Trang mới',
  body: [{ c: 'Section', id: 'tong-quan', title: 'Tổng quan', children: [{ c: 'Prose', text: 'Kéo block từ bảng bên trái vào đây.' }] } as Node],
});

/** Data sources the spec does not declare yet get the sample's rows (data-bound blocks). */
export function withData(spec: Spec, data: Record<string, unknown[]> | undefined): Spec {
  if (!data) return spec;
  const current = (spec.data ?? {}) as Record<string, unknown>;
  const missing = Object.entries(data).filter(([k]) => !(k in current));
  return missing.length ? { ...spec, data: { ...current, ...Object.fromEntries(missing) } } : spec;
}

/**
 * Image file names (Gallery / Steps items[].src, UiMock rows) → URLs under `base` (the page's folder on the site), so the
 * canvas and preview at /builder/ show them; absolute, root-relative and data: sources stay as they are.
 */
export function withAssetBase(nodes: Node[], base: string): Node[] {
  const rel = (src: unknown) => typeof src === 'string' && src !== '' && !/^([a-z]+:|\/)/i.test(src);
  return nodes.map((n) => {
    let next = n;
    if ((n.c === 'Gallery' || n.c === 'Steps') && Array.isArray(n.items) && n.items.some((i) => rel((i as { src?: unknown })?.src))) {
      next = { ...n, items: n.items.map((i) => (rel((i as { src?: unknown })?.src) ? { ...(i as object), src: `${base}${(i as { src: string }).src}` } : i)) };
    }
    if (n.c === 'UiMock' && JSON.stringify(n.rows ?? []).includes('"src"')) {
      // image rows and slot images, any depth of the rows
      const fix = (v: unknown): unknown => (Array.isArray(v) ? v.map(fix) : v && typeof v === 'object'
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'src' && rel(x) ? `${base}${x as string}` : fix(x)])) : v);
      next = { ...next, rows: fix(n.rows) };
    }
    return Array.isArray(n.children) ? { ...next, children: withAssetBase(n.children as Node[], base) } : next;
  });
}
