// Flow block: nodes / edges → boxes and paths. Pure, testable; the block only renders it.
//   mergeFlow    static nodes / edges + rows of a source ({ type: 'node' | 'edge', ...fields }), rows win by id
//   collapseFlow what is visible when some groups are closed: their descendants hidden, edges re-attached to the
//                closed group and merged, the group drawn as one box
//   layoutFlow   layered layout (lr | tb) for nodes without x / y; groups are laid out inside and sized around
//                their children; x / y = top-left of the node, relative to its group (like React Flow)
//   moveBoxes    the layout after dragging nodes (a group carries its children and grows around a moved child)
//   edgePath     a curved path between two boxes + the point where its label goes
//   activityDiff edges whose activity grew since the last look (to pulse them once)
type Row = Record<string, unknown>; // a source row (stores/source.ts), restated: lib/ does not import stores

export const FLOW_KINDS = ['agent', 'hub', 'store', 'service', 'client', 'group'] as const;
export const FLOW_STATUSES = ['online', 'idle', 'offline', 'ok', 'warn', 'error'] as const;
export type FlowKind = (typeof FLOW_KINDS)[number];
export type FlowStatus = (typeof FLOW_STATUSES)[number];
export type FlowDir = 'lr' | 'tb';

export type FlowNode = {
  id: string; label: string; sub?: string; kind?: FlowKind; parent?: string; status?: FlowStatus; x?: number; y?: number;
  /** Group drawn closed (one box, children hidden). From the data: the initial state; the viewer's clicks win. */
  collapsed?: boolean;
  /** collapseFlow: leaf nodes hidden inside this closed group. */
  hidden?: number;
  /** Other fields of the source row (shown in the node's details). */
  extra?: Record<string, unknown>;
};
export type FlowEdge = {
  id?: string; from: string; to: string; label?: string; animated?: boolean; status?: FlowStatus; activity?: number;
  extra?: Record<string, unknown>;
};
export type Box = { id: string; x: number; y: number; w: number; h: number; group: boolean };
export type FlowLayout = { boxes: Record<string, Box>; width: number; height: number };

/** Tone (token family) of a status: online / ok → success, idle / warn → warn, error → danger, offline → neutral. */
export const statusTone = (s?: FlowStatus): 'success' | 'warn' | 'danger' | 'neutral' | undefined =>
  s === 'online' || s === 'ok' ? 'success' : s === 'idle' || s === 'warn' ? 'warn' : s === 'error' ? 'danger' : s === 'offline' ? 'neutral' : undefined;

export const edgeKey = (e: { id?: string; from: string; to: string }) => e.id || `${e.from}->${e.to}`;

// ── merge ─────────────────────────────────────────────────────────────────
const NODE_KEYS = new Set(['type', 'id', 'label', 'sub', 'kind', 'parent', 'status', 'x', 'y', 'collapsed']);
const EDGE_KEYS = new Set(['type', 'id', 'from', 'to', 'label', 'animated', 'status', 'activity']);
const str = (v: unknown) => (v == null || v === '' ? undefined : String(v));
const num = (v: unknown) => { if (v == null || v === '') return undefined; const n = Number(v); return Number.isFinite(n) ? n : undefined; };
const bool = (v: unknown) => (v == null || v === '' ? undefined : v === true || /^(1|true|yes|y|có|co|x)$/i.test(String(v).trim()));
const oneOf = <T extends string>(list: readonly T[], v: unknown) => { const s = str(v)?.toLowerCase(); return list.includes(s as T) ? (s as T) : undefined; };
const defined = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
const extras = (row: Row, known: Set<string>) => {
  const out = Object.fromEntries(Object.entries(row).filter(([k, v]) => !known.has(k) && v != null && v !== ''));
  return Object.keys(out).length ? out : undefined;
};

type NodeIn = Omit<FlowNode, 'label'> & { label?: string };

function nodeOfRow(row: Row): NodeIn | null {
  const id = str(row.id);
  if (!id) return null;
  return {
    id,
    ...defined({ label: str(row.label), sub: str(row.sub), kind: oneOf(FLOW_KINDS, row.kind), parent: str(row.parent), status: oneOf(FLOW_STATUSES, row.status), x: num(row.x), y: num(row.y), collapsed: bool(row.collapsed), extra: extras(row, NODE_KEYS) }),
  };
}

function edgeOfRow(row: Row): FlowEdge | null {
  const from = str(row.from); const to = str(row.to);
  if (!from || !to) return null;
  return {
    from, to,
    ...defined({ id: str(row.id), label: str(row.label), animated: bool(row.animated), status: oneOf(FLOW_STATUSES, row.status), activity: num(row.activity), extra: extras(row, EDGE_KEYS) }),
  };
}

/** Static nodes / edges, then the source rows on top: a row with the id of a static node (or edge id / from->to)
 *  updates it field by field, a new id adds it (label defaults to the id). Edges to unknown nodes, self loops and
 *  parents that do not exist are dropped; a parent cycle is cut at its first node. */
export function mergeFlow(nodes: FlowNode[] = [], edges: FlowEdge[] = [], rows: Row[] = []): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const byId = new Map<string, FlowNode>();
  const add = (n: NodeIn) => {
    const merged = { ...byId.get(n.id), ...n };
    byId.set(n.id, { ...merged, label: merged.label ?? n.id });
  };
  nodes.forEach(add);
  const byKey = new Map<string, FlowEdge>();
  const addEdge = (e: FlowEdge) => byKey.set(edgeKey(e), { ...byKey.get(edgeKey(e)), ...e });
  edges.forEach(addEdge);
  for (const row of rows) {
    const type = str(row.type)?.toLowerCase();
    if (type === 'node') { const n = nodeOfRow(row); if (n) add(n); }
    else if (type === 'edge') { const e = edgeOfRow(row); if (e) addEdge(e); }
  }
  const out = [...byId.values()].map((n) => ({ ...n }));
  const ids = new Map(out.map((n) => [n.id, n]));
  for (const n of out) {
    if (!n.parent) continue;
    // walk up: an unknown parent or a cycle drops this node's parent link
    let p = n.parent; const seen = new Set([n.id]); let ok = true;
    while (p) { if (seen.has(p) || !ids.has(p)) { ok = false; break; } seen.add(p); p = ids.get(p)!.parent ?? ''; }
    if (!ok) delete n.parent;
  }
  return { nodes: out, edges: [...byKey.values()].filter((e) => e.from !== e.to && ids.has(e.from) && ids.has(e.to)) };
}

// ── collapse ──────────────────────────────────────────────────────────────
/** Ids of the nodes that have children (the groups a viewer can open / close). */
export function parentIds(nodes: FlowNode[]): Set<string> {
  return new Set(nodes.map((n) => n.parent).filter((p): p is string => !!p));
}

/** Is a group closed: the viewer's choice (`state`), else the node's own `collapsed`. */
export const isCollapsed = (n: FlowNode, state: Record<string, boolean> = {}) => state[n.id] ?? n.collapsed ?? false;

const EDGE_RANK: Record<string, number> = { error: 5, warn: 4, ok: 3, online: 2, idle: 1, offline: 0 };

/** The flow as drawn with some groups closed: descendants of a closed group are left out, the closed group stays as
 *  one box (`collapsed: true`, `hidden` = leaf nodes inside), edges whose end is hidden go to its outermost closed
 *  ancestor; edges that end up between the same two boxes merge (activity summed, animated if any is, the most
 *  urgent status, label "n đường · activity"), edges inside one closed group disappear. */
export function collapseFlow(flow: { nodes: FlowNode[]; edges: FlowEdge[] }, state: Record<string, boolean> = {}): { nodes: FlowNode[]; edges: FlowEdge[] } {
  const byId = new Map(flow.nodes.map((n) => [n.id, n]));
  const groups = parentIds(flow.nodes);
  // the box that stands for a node: its outermost closed ancestor, else itself
  const shown = (id: string) => {
    let out = id; let p = byId.get(id)?.parent;
    while (p) { const g = byId.get(p); if (g && groups.has(p) && isCollapsed(g, state)) out = p; p = g?.parent; }
    return out;
  };
  const hidden = new Map<string, number>();
  const nodes: FlowNode[] = [];
  for (const n of flow.nodes) {
    const s = shown(n.id);
    if (s !== n.id) { if (!groups.has(n.id)) hidden.set(s, (hidden.get(s) ?? 0) + 1); continue; }
    nodes.push(groups.has(n.id) && isCollapsed(n, state) ? { ...n, collapsed: true } : { ...n, collapsed: undefined });
  }
  for (const n of nodes) if (n.collapsed) n.hidden = hidden.get(n.id) ?? 0;
  const merged = new Map<string, { e: FlowEdge; n: number }>();
  for (const e of flow.edges) {
    const from = shown(e.from); const to = shown(e.to);
    if (from === to) continue;
    if (from === e.from && to === e.to) { merged.set(edgeKey(e), { e, n: 1 }); continue; }
    const key = `${from}->${to}`;
    const cur = merged.get(key);
    if (!cur) { merged.set(key, { e: { ...e, id: key, from, to }, n: 1 }); continue; }
    const a = cur.e;
    const activity = a.activity != null || e.activity != null ? (a.activity ?? 0) + (e.activity ?? 0) : undefined;
    const status = (EDGE_RANK[e.status ?? ''] ?? -1) > (EDGE_RANK[a.status ?? ''] ?? -1) ? e.status : a.status;
    cur.n += 1;
    cur.e = { ...a, animated: a.animated || e.animated, status, activity, label: `${cur.n} đường${activity ? ` · ${activity}` : ''}` };
  }
  return { nodes, edges: [...merged.values()].map((x) => x.e) };
}

// ── layout ────────────────────────────────────────────────────────────────
export const NODE = { minW: 132, maxW: 240, h: 38, hSub: 52 };
export const GROUP = { pad: 16, head: 28, minW: 160, minH: 72 };
export const GAP = { rank: 72, node: 18, margin: 16 };

/** Box size of a leaf node, from its text (no DOM measuring: the layout runs at build time too). */
export function nodeSize(n: Pick<FlowNode, 'label' | 'sub'>): { w: number; h: number } {
  const text = Math.max(n.label.length * 7.2, (n.sub?.length ?? 0) * 6.6 - 12);
  return { w: Math.round(Math.min(NODE.maxW, Math.max(NODE.minW, text + 66))), h: n.sub ? NODE.hSub : NODE.h };
}

type Size = { w: number; h: number };
type Pos = { x: number; y: number };

/** Layers by longest path from the roots (back edges of cycles ignored), each layer ordered by a few barycenter sweeps. */
export function layers(ids: string[], edges: [string, string][]): string[][] {
  const out = new Map(ids.map((id) => [id, [] as string[]]));
  for (const [a, b] of edges) if (a !== b && out.has(a) && out.has(b)) out.get(a)!.push(b);
  // DFS in input order; an edge to a node still on the stack closes a cycle and is ignored
  const state = new Map<string, 1 | 2>(); const forward: [string, string][] = [];
  const visit = (v: string) => {
    state.set(v, 1);
    for (const w of out.get(v)!) {
      if (state.get(w) === 1) continue;
      forward.push([v, w]);
      if (!state.has(w)) visit(w);
    }
    state.set(v, 2);
  };
  ids.forEach((v) => state.has(v) || visit(v));
  // longest path over the remaining DAG (Kahn order)
  const indeg = new Map(ids.map((id) => [id, 0]));
  const next = new Map(ids.map((id) => [id, [] as string[]]));
  for (const [a, b] of forward) { indeg.set(b, indeg.get(b)! + 1); next.get(a)!.push(b); }
  const rank = new Map(ids.map((id) => [id, 0]));
  const queue = ids.filter((id) => indeg.get(id) === 0);
  while (queue.length) {
    const v = queue.shift()!;
    for (const w of next.get(v)!) {
      rank.set(w, Math.max(rank.get(w)!, rank.get(v)! + 1));
      indeg.set(w, indeg.get(w)! - 1);
      if (indeg.get(w) === 0) queue.push(w);
    }
  }
  const layered: string[][] = [];
  for (const id of ids) (layered[rank.get(id)!] ??= []).push(id);
  const all = layered.filter(Boolean);
  // crossing reduction: order each layer by the mean position of its neighbours in the layer before (down), after (up)
  const nb = new Map(ids.map((id) => [id, new Set<string>()]));
  for (const [a, b] of edges) if (nb.has(a) && nb.has(b) && a !== b) { nb.get(a)!.add(b); nb.get(b)!.add(a); }
  const sweep = (layer: string[], ref: string[]) => {
    const at = new Map(ref.map((id, i) => [id, i]));
    const score = layer.map((id, i) => {
      const ps = [...nb.get(id)!].filter((n) => at.has(n)).map((n) => at.get(n)!);
      return { id, i, s: ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : (i / Math.max(1, layer.length - 1)) * Math.max(0, ref.length - 1) };
    });
    return score.sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.id);
  };
  for (let it = 0; it < 4; it++) {
    for (let i = 1; i < all.length; i++) all[i] = sweep(all[i], all[i - 1]);
    for (let i = all.length - 2; i >= 0; i--) all[i] = sweep(all[i], all[i + 1]);
  }
  return all;
}

/** Positions (top-left) of boxes in layers: layers along the main axis, nodes of a layer along the cross axis,
 *  each node pulled toward the median of its neighbours in earlier layers, never overlapping. */
function placeLayers(all: string[][], size: Map<string, Size>, edges: [string, string][], dir: FlowDir): Map<string, Pos> {
  const main = (s: Size) => (dir === 'lr' ? s.w : s.h);
  const cross = (s: Size) => (dir === 'lr' ? s.h : s.w);
  const nb = new Map<string, string[]>();
  for (const [a, b] of edges) { (nb.get(a) ?? nb.set(a, []).get(a)!).push(b); (nb.get(b) ?? nb.set(b, []).get(b)!).push(a); }
  const center = new Map<string, number>(); // cross-axis centre
  const extentOf = (layer: string[]) => layer.reduce((t, id) => t + cross(size.get(id)!), 0) + GAP.node * (layer.length - 1);
  const widest = Math.max(...all.map(extentOf));
  const pos = new Map<string, Pos>();
  let m = 0;
  all.forEach((layer, li) => {
    // start centred on the widest layer
    let c = (widest - extentOf(layer)) / 2;
    const base = layer.map((id) => { const s = cross(size.get(id)!); const mid = c + s / 2; c += s + GAP.node; return mid; });
    let mids = base;
    if (li > 0) {
      const want = layer.map((id, i) => {
        const ps = (nb.get(id) ?? []).filter((n) => center.has(n)).map((n) => center.get(n)!).sort((a, b) => a - b);
        return ps.length ? ps[Math.floor((ps.length - 1) / 2)] + (ps.length % 2 ? 0 : (ps[ps.length / 2] - ps[(ps.length - 1) >> 1]) / 2) : base[i];
      });
      // closest positions to `want` keeping order and gaps: push forward, push backward, average (both feasible)
      const gapAt = (i: number) => (cross(size.get(layer[i - 1])!) + cross(size.get(layer[i])!)) / 2 + GAP.node;
      const fwd = [...want]; for (let i = 1; i < fwd.length; i++) fwd[i] = Math.max(fwd[i], fwd[i - 1] + gapAt(i));
      const bwd = [...want]; for (let i = bwd.length - 2; i >= 0; i--) bwd[i] = Math.min(bwd[i], bwd[i + 1] - gapAt(i + 1));
      mids = fwd.map((v, i) => (v + bwd[i]) / 2);
    }
    const depth = Math.max(...layer.map((id) => main(size.get(id)!)));
    layer.forEach((id, i) => {
      const s = size.get(id)!;
      center.set(id, mids[i]);
      const a = m + (depth - main(s)) / 2; const b = mids[i] - cross(s) / 2;
      pos.set(id, dir === 'lr' ? { x: a, y: b } : { x: b, y: a });
    });
    m += depth + GAP.rank;
  });
  return pos;
}

/** Layout of every node: absolute boxes (groups included) and the size of the whole drawing. */
export function layoutFlow(nodes: FlowNode[], edges: FlowEdge[], dir: FlowDir = 'lr'): FlowLayout {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const kids = new Map<string, string[]>([['', []]]);
  for (const n of nodes) {
    const p = n.parent && byId.has(n.parent) ? n.parent : '';
    (kids.get(p) ?? kids.set(p, []).get(p)!).push(n.id);
  }
  const isGroup = (id: string) => (byId.get(id)?.kind === 'group' && !byId.get(id)?.collapsed) || (kids.get(id)?.length ?? 0) > 0;
  const chain = (id: string) => { const out = [id]; let p = byId.get(id)?.parent; while (p && byId.has(p)) { out.unshift(p); p = byId.get(p)!.parent; } return out; };
  const chains = new Map(nodes.map((n) => [n.id, chain(n.id)]));
  const rel = new Map<string, Pos>();
  const size = new Map<string, Size>();

  // lay out the children of one container, return the size of their content
  const place = (container: string, depth: number): Size => {
    const ids = kids.get(container) ?? [];
    for (const id of ids) {
      if (isGroup(id)) {
        const inner = place(id, depth + 1);
        size.set(id, { w: Math.max(GROUP.minW, inner.w + GROUP.pad * 2), h: Math.max(GROUP.minH, inner.h + GROUP.head + GROUP.pad) });
      } else size.set(id, nodeSize(byId.get(id)!));
    }
    if (!ids.length) return { w: 0, h: 0 };
    // edges lifted to this level: each end replaced by its ancestor that is a direct child of the container
    const local = new Set(ids);
    const lifted: [string, string][] = [];
    for (const e of edges) {
      const a = chains.get(e.from)?.[depth]; const b = chains.get(e.to)?.[depth];
      if (a && b && a !== b && local.has(a) && local.has(b)) lifted.push([a, b]);
    }
    const fixed = ids.filter((id) => byId.get(id)!.x != null && byId.get(id)!.y != null);
    const auto = ids.filter((id) => !fixed.includes(id));
    for (const id of fixed) rel.set(id, { x: byId.get(id)!.x!, y: byId.get(id)!.y! });
    if (auto.length) {
      const set = new Set(auto);
      const pos = placeLayers(layers(auto, lifted.filter(([a, b]) => set.has(a) && set.has(b))), size, lifted, dir);
      // automatic nodes go after the fixed ones (right of them in lr, below in tb), never on top of them
      const end = fixed.length ? Math.max(...fixed.map((id) => (dir === 'lr' ? rel.get(id)!.x + size.get(id)!.w : rel.get(id)!.y + size.get(id)!.h))) + GAP.rank : 0;
      for (const [id, p] of pos) rel.set(id, dir === 'lr' ? { x: p.x + end, y: p.y } : { x: p.x, y: p.y + end });
    }
    // automatic content starts at 0,0; fixed coordinates stay as given unless something lies left of / above 0
    const minX = Math.min(...ids.map((id) => rel.get(id)!.x)); const minY = Math.min(...ids.map((id) => rel.get(id)!.y));
    const dx = fixed.length ? Math.min(minX, 0) : minX; const dy = fixed.length ? Math.min(minY, 0) : minY;
    if (dx || dy) for (const id of ids) { const p = rel.get(id)!; rel.set(id, { x: p.x - dx, y: p.y - dy }); }
    return {
      w: Math.max(...ids.map((id) => rel.get(id)!.x + size.get(id)!.w)),
      h: Math.max(...ids.map((id) => rel.get(id)!.y + size.get(id)!.h)),
    };
  };
  const total = place('', 0);

  const boxes: Record<string, Box> = {};
  const absolute = (container: string, ox: number, oy: number) => {
    for (const id of kids.get(container) ?? []) {
      const p = rel.get(id)!; const s = size.get(id)!;
      const b = { id, x: ox + p.x, y: oy + p.y, w: s.w, h: s.h, group: isGroup(id) };
      boxes[id] = b;
      if (b.group) absolute(id, b.x + GROUP.pad, b.y + GROUP.head);
    }
  };
  absolute('', GAP.margin, GAP.margin);
  return { boxes, width: total.w + GAP.margin * 2, height: total.h + GAP.margin * 2 };
}

/** Boxes after dragging: `offsets` per node id; a node moves with its groups, a group grows to keep a moved child
 *  inside. Returns new boxes and the bounds of the drawing. */
export function moveBoxes(boxes: Record<string, Box>, nodes: FlowNode[], offsets: Record<string, Pos>): { boxes: Record<string, Box>; bounds: { x: number; y: number; w: number; h: number } } {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const shift = (id: string): Pos => {
    let x = 0; let y = 0; let cur: string | undefined = id;
    while (cur) { const o = offsets[cur]; if (o) { x += o.x; y += o.y; } cur = byId.get(cur)?.parent; }
    return { x, y };
  };
  const out: Record<string, Box> = {};
  for (const [id, b] of Object.entries(boxes)) { const s = shift(id); out[id] = { ...b, x: b.x + s.x, y: b.y + s.y }; }
  // groups, deepest first: union of their own box and their children (+ padding)
  const depth = (id: string) => { let d = 0; let p = byId.get(id)?.parent; while (p) { d++; p = byId.get(p)?.parent; } return d; };
  const groups = Object.values(out).filter((b) => b.group).sort((a, b) => depth(b.id) - depth(a.id));
  for (const g of groups) {
    const kids = nodes.filter((n) => n.parent === g.id && out[n.id]).map((n) => out[n.id]);
    if (!kids.length) continue;
    const x0 = Math.min(g.x, ...kids.map((k) => k.x - GROUP.pad));
    const y0 = Math.min(g.y, ...kids.map((k) => k.y - GROUP.head));
    const x1 = Math.max(g.x + g.w, ...kids.map((k) => k.x + k.w + GROUP.pad));
    const y1 = Math.max(g.y + g.h, ...kids.map((k) => k.y + k.h + GROUP.pad));
    out[g.id] = { ...g, x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  const all = Object.values(out);
  if (!all.length) return { boxes: out, bounds: { x: 0, y: 0, w: 0, h: 0 } };
  const x = Math.min(...all.map((b) => b.x)); const y = Math.min(...all.map((b) => b.y));
  return { boxes: out, bounds: { x, y, w: Math.max(...all.map((b) => b.x + b.w)) - x, h: Math.max(...all.map((b) => b.y + b.h)) - y } };
}

// ── edges ─────────────────────────────────────────────────────────────────
type Side = 'l' | 'r' | 't' | 'b';
const port = (b: Box, s: Side): Pos & { nx: number; ny: number } =>
  s === 'r' ? { x: b.x + b.w, y: b.y + b.h / 2, nx: 1, ny: 0 } : s === 'l' ? { x: b.x, y: b.y + b.h / 2, nx: -1, ny: 0 }
    : s === 'b' ? { x: b.x + b.w / 2, y: b.y + b.h, nx: 0, ny: 1 } : { x: b.x + b.w / 2, y: b.y, nx: 0, ny: -1 };

/** Curved path from box a to box b (sides chosen from where b lies; `dir` breaks ties) and its midpoint for a label. */
export function edgePath(a: Box, b: Box, dir: FlowDir = 'lr'): { d: string; mx: number; my: number } {
  const horiz = b.x >= a.x + a.w || b.x + b.w <= a.x;
  const vert = b.y >= a.y + a.h || b.y + b.h <= a.y;
  const useH = horiz && (!vert || dir === 'lr');
  let sa: Side; let sb: Side;
  if (useH) { const right = b.x >= a.x + a.w; sa = right ? 'r' : 'l'; sb = right ? 'l' : 'r'; }
  else if (vert) { const down = b.y >= a.y + a.h; sa = down ? 'b' : 't'; sb = down ? 't' : 'b'; }
  else { // overlapping boxes (a node and its own group): leave by the side facing the other centre
    const dx = b.x + b.w / 2 - (a.x + a.w / 2); const dy = b.y + b.h / 2 - (a.y + a.h / 2);
    if (Math.abs(dx) >= Math.abs(dy)) { sa = dx >= 0 ? 'r' : 'l'; sb = sa; } else { sa = dy >= 0 ? 'b' : 't'; sb = sa; }
  }
  const p = port(a, sa); const q = port(b, sb);
  const k = Math.max(24, Math.min(160, (Math.abs(q.x - p.x) * (p.nx ? 1 : 0.3) + Math.abs(q.y - p.y) * (p.ny ? 1 : 0.3)) / 2));
  const c1 = { x: p.x + p.nx * k, y: p.y + p.ny * k }; const c2 = { x: q.x + q.nx * k, y: q.y + q.ny * k };
  const f = (v: number) => Number(v.toFixed(1));
  return {
    d: `M${f(p.x)},${f(p.y)} C${f(c1.x)},${f(c1.y)} ${f(c2.x)},${f(c2.y)} ${f(q.x)},${f(q.y)}`,
    mx: f((p.x + 3 * c1.x + 3 * c2.x + q.x) / 8), my: f((p.y + 3 * c1.y + 3 * c2.y + q.y) / 8),
  };
}

/** Edges whose activity grew since `seen` (the previous look); the first look of an edge never counts. */
export function activityDiff(seen: Record<string, number>, edges: FlowEdge[]): { grown: string[]; seen: Record<string, number> } {
  const next: Record<string, number> = {}; const grown: string[] = [];
  for (const e of edges) {
    if (e.activity == null) continue;
    const k = edgeKey(e);
    next[k] = e.activity;
    if (k in seen && e.activity > seen[k]) grown.push(k);
  }
  return { grown, seen: next };
}

/** viewBox that shows `bounds` with a margin (min size keeps a tiny diagram from being blown up). */
export function fitBox(bounds: { x: number; y: number; w: number; h: number }, margin = GAP.margin): { x: number; y: number; w: number; h: number } {
  const w = Math.max(bounds.w + margin * 2, 320); const h = Math.max(bounds.h + margin * 2, 160);
  return { x: bounds.x - margin - (w - bounds.w - margin * 2) / 2, y: bounds.y - margin - (h - bounds.h - margin * 2) / 2, w, h };
}

/** How an SVG of cw×ch px shows viewBox `vb` (preserveAspectRatio xMidYMid meet): scale and offset, so that
 *  screen = o + (svg - vb.xy) * s. Used for popover placement and pointer → drawing coordinates. */
export function viewTransform(vb: { x: number; y: number; w: number; h: number }, cw: number, ch: number) {
  const s = Math.min(cw / vb.w, ch / vb.h) || 1;
  const ox = (cw - vb.w * s) / 2; const oy = (ch - vb.h * s) / 2;
  return {
    s,
    toScreen: (x: number, y: number) => ({ x: ox + (x - vb.x) * s, y: oy + (y - vb.y) * s }),
    toSvg: (x: number, y: number) => ({ x: vb.x + (x - ox) / s, y: vb.y + (y - oy) / s }),
  };
}

/** Zoom a viewBox by `f` (< 1 = closer) around the point (cx, cy), the size kept within [min, max] times `base`. */
export function zoomBox(vb: { x: number; y: number; w: number; h: number }, f: number, cx: number, cy: number, base: { w: number }, min = 0.25, max = 4) {
  const w = Math.min(base.w * max, Math.max(base.w * min, vb.w * f));
  const g = w / vb.w;
  return { x: cx - (cx - vb.x) * g, y: cy - (cy - vb.y) * g, w, h: vb.h * g };
}
