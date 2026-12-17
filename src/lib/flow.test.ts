import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  activityDiff, collapseFlow, edgeKey, edgePath, fitBox, GROUP, layers, layoutFlow, mergeFlow, moveBoxes, nodeSize, statusTone, viewTransform, zoomBox,
  type Box, type FlowNode,
} from './flow.ts';

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (k: Box, g: Box) => k.x >= g.x && k.y >= g.y && k.x + k.w <= g.x + g.w && k.y + k.h <= g.y + g.h;

test('mergeFlow: rows update static nodes by id, add new ones, coerce fields, keep the rest as extra', () => {
  const { nodes, edges } = mergeFlow(
    [{ id: 'hub', label: 'Hub', kind: 'hub' }, { id: 'a', label: 'A', status: 'online' }],
    [{ from: 'a', to: 'hub', label: 'MCP' }],
    [
      { type: 'node', id: 'a', status: 'OFFLINE', last_seen: '10:02', sub: '' },
      { type: 'node', id: 'b', label: 'B', kind: 'robot', x: '10', y: 'n/a' },
      { type: 'edge', from: 'a', to: 'hub', activity: '7', animated: 'có' },
      { type: 'edge', id: 'e2', from: 'b', to: 'hub', animated: 0 },
      { type: 'edge', from: 'b', to: 'ghost' }, { type: 'edge', from: 'b', to: 'b' },
      { type: 'node' }, { type: 'other', id: 'z' }, { id: 'no-type' },
    ],
  );
  assert.deepEqual(nodes.map((n) => n.id), ['hub', 'a', 'b']);
  assert.deepEqual(nodes[1], { id: 'a', label: 'A', status: 'offline', extra: { last_seen: '10:02' } });
  assert.deepEqual(nodes[2], { id: 'b', label: 'B', x: 10 }); // unknown kind and bad y dropped
  assert.deepEqual(edges, [
    { from: 'a', to: 'hub', label: 'MCP', activity: 7, animated: true },
    { from: 'b', to: 'hub', id: 'e2', animated: false },
  ]);
  assert.equal(edgeKey(edges[0]), 'a->hub');
  assert.equal(edgeKey(edges[1]), 'e2');
});

test('mergeFlow: unknown parents and a parent cycle is cut', () => {
  const { nodes } = mergeFlow([
    { id: 'g', label: 'G', kind: 'group' }, { id: 'a', label: 'A', parent: 'g' }, { id: 'b', label: 'B', parent: 'nope' },
    { id: 'c', label: 'C', parent: 'd' }, { id: 'd', label: 'D', parent: 'c' },
  ]);
  assert.deepEqual(nodes.map((n) => n.parent), [undefined, 'g', undefined, undefined, 'c']);
});

test('statusTone and nodeSize', () => {
  assert.deepEqual(['online', 'ok', 'idle', 'warn', 'error', 'offline', undefined].map((s) => statusTone(s as never)),
    ['success', 'success', 'warn', 'warn', 'danger', 'neutral', undefined]);
  assert.deepEqual(nodeSize({ label: 'A' }), { w: 132, h: 38 });
  assert.equal(nodeSize({ label: 'x'.repeat(80), sub: 's' }).w, 240);
  assert.equal(nodeSize({ label: 'A', sub: 'b' }).h, 52);
});

test('layers: longest path ranks, cycles do not loop, isolated nodes in the first layer', () => {
  assert.deepEqual(layers(['a', 'b', 'c', 'd'], [['a', 'b'], ['b', 'c'], ['a', 'c']]), [['a', 'd'], ['b'], ['c']]);
  const cyc = layers(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['c', 'a']]);
  assert.deepEqual(cyc.flat().sort(), ['a', 'b', 'c']);
  assert.equal(cyc.length, 3);
  // barycenter: the child of the 2nd root sits after the child of the 1st, whatever the input order
  assert.deepEqual(layers(['r1', 'r2', 'k2', 'k1'], [['r1', 'k1'], ['r2', 'k2']]), [['r1', 'r2'], ['k1', 'k2']]);
});

test('layoutFlow lr: ranks left to right, no overlaps, the hub centred on its agents', () => {
  const nodes: FlowNode[] = [
    { id: 'a1', label: 'agent 1' }, { id: 'a2', label: 'agent 2' }, { id: 'a3', label: 'agent 3' },
    { id: 'hub', label: 'Hub', kind: 'hub' }, { id: 'db', label: 'SQLite', kind: 'store' },
  ];
  const edges = [{ from: 'a1', to: 'hub' }, { from: 'a2', to: 'hub' }, { from: 'a3', to: 'hub' }, { from: 'hub', to: 'db' }];
  const { boxes, width, height } = layoutFlow(nodes, edges, 'lr');
  const b = (id: string) => boxes[id];
  assert.ok(b('a1').x + b('a1').w < b('hub').x && b('hub').x + b('hub').w < b('db').x);
  const all = Object.values(boxes);
  for (const x of all) for (const y of all) if (x !== y) assert.ok(!overlap(x, y), `${x.id} overlaps ${y.id}`);
  const mid = (x: Box) => x.y + x.h / 2;
  assert.ok(Math.abs(mid(b('hub')) - mid(b('a2'))) < 1);
  assert.ok(width >= Math.max(...all.map((x) => x.x + x.w)) && height >= Math.max(...all.map((x) => x.y + x.h)));
});

test('layoutFlow tb + groups: children inside their group, groups sized around them, fixed x/y kept', () => {
  const nodes: FlowNode[] = [
    { id: 'm1', label: 'Machine 1', kind: 'group' }, { id: 'a', label: 'A', parent: 'm1' }, { id: 'b', label: 'B', parent: 'm1' },
    { id: 'hub', label: 'Hub' }, { id: 'empty', label: 'Empty group', kind: 'group' },
  ];
  const { boxes } = layoutFlow(nodes, [{ from: 'a', to: 'hub' }, { from: 'b', to: 'hub' }], 'tb');
  assert.ok(boxes.m1.group && boxes.empty.group && !boxes.a.group);
  assert.ok(inside(boxes.a, boxes.m1) && inside(boxes.b, boxes.m1));
  assert.ok(boxes.m1.y + boxes.m1.h < boxes.hub.y, 'the group is a layer above the hub');
  assert.ok(boxes.empty.w >= GROUP.minW && boxes.empty.h >= GROUP.minH);

  const fixed = layoutFlow([{ id: 'p', label: 'P', x: 100, y: 40 }, { id: 'q', label: 'Q' }], [], 'lr');
  assert.deepEqual([fixed.boxes.p.x, fixed.boxes.p.y], [116, 56]); // + margin
  assert.ok(fixed.boxes.q.x > fixed.boxes.p.x + fixed.boxes.p.w, 'automatic nodes go right of fixed ones');
});

test('moveBoxes: a node moves with its group; a group grows around a child dragged out of it', () => {
  const nodes: FlowNode[] = [{ id: 'g', label: 'G', kind: 'group' }, { id: 'a', label: 'A', parent: 'g' }, { id: 'z', label: 'Z' }];
  const { boxes } = layoutFlow(nodes, [], 'lr');
  const moved = moveBoxes(boxes, nodes, { g: { x: 10, y: 5 } });
  assert.deepEqual([moved.boxes.a.x - boxes.a.x, moved.boxes.a.y - boxes.a.y], [10, 5]);
  assert.deepEqual([moved.boxes.z.x, moved.boxes.z.y], [boxes.z.x, boxes.z.y]);
  const out = moveBoxes(boxes, nodes, { a: { x: 0, y: 300 } });
  assert.ok(inside(out.boxes.a, out.boxes.g));
  assert.ok(out.bounds.h >= out.boxes.g.h);
});

test('edgePath: leaves the facing sides, label at the midpoint', () => {
  const a: Box = { id: 'a', x: 0, y: 0, w: 100, h: 40, group: false };
  const right: Box = { id: 'b', x: 200, y: 0, w: 100, h: 40, group: false };
  const below: Box = { id: 'c', x: 0, y: 200, w: 100, h: 40, group: false };
  const p = edgePath(a, right);
  assert.match(p.d, /^M100,20 C/);
  assert.match(p.d, / 200,20$/);
  assert.deepEqual([p.mx, p.my], [150, 20]);
  assert.match(edgePath(a, below, 'tb').d, /^M50,40 C.* 50,200$/);
  assert.match(edgePath(right, a).d, /^M200,20 C.* 100,20$/);
});

test('activityDiff: only growth since the previous look pulses; first sight never does', () => {
  const first = activityDiff({}, [{ from: 'a', to: 'b', activity: 3 }, { from: 'b', to: 'c' }]);
  assert.deepEqual(first, { grown: [], seen: { 'a->b': 3 } });
  const second = activityDiff(first.seen, [{ from: 'a', to: 'b', activity: 5 }, { id: 'n', from: 'c', to: 'a', activity: 1 }]);
  assert.deepEqual(second.grown, ['a->b']);
  assert.deepEqual(activityDiff(second.seen, [{ from: 'a', to: 'b', activity: 5 }]).grown, []);
});

test('fitBox / zoomBox: margin and minimum size; zoom keeps the point under the cursor, clamped', () => {
  assert.deepEqual(fitBox({ x: 0, y: 0, w: 1000, h: 400 }, 10), { x: -10, y: -10, w: 1020, h: 420 });
  const small = fitBox({ x: 0, y: 0, w: 10, h: 10 });
  assert.deepEqual([small.w, small.h, small.x + small.w / 2], [320, 160, 5]);
  const vb = { x: 0, y: 0, w: 100, h: 50 };
  const z = zoomBox(vb, 0.5, 50, 25, vb);
  assert.deepEqual(z, { x: 25, y: 12.5, w: 50, h: 25 });
  assert.equal(zoomBox(vb, 0.01, 0, 0, vb).w, 25);
  assert.equal(zoomBox(vb, 100, 0, 0, vb).w, 400);
});

test('viewTransform: meet scaling centres the drawing; toSvg inverts toScreen', () => {
  const t = viewTransform({ x: 10, y: 0, w: 200, h: 100 }, 400, 400); // limited by width: s = 2, 100px band above
  assert.equal(t.s, 2);
  assert.deepEqual(t.toScreen(10, 0), { x: 0, y: 100 });
  assert.deepEqual(t.toSvg(400, 300), { x: 210, y: 100 });
});

test('collapseFlow: a closed group hides its subtree, edges re-attach to it and merge, inner edges vanish', () => {
  const flow = mergeFlow([], [], [
    { type: 'node', id: 'm1', label: 'BOX-1', kind: 'group', collapsed: 'true' },
    { type: 'node', id: 'p1', label: 'alpha', kind: 'group', parent: 'm1', collapsed: true },
    { type: 'node', id: 'a1', label: 'agent 1', parent: 'p1', status: 'online' },
    { type: 'node', id: 'a2', label: 'agent 2', parent: 'p1', status: 'idle' },
    { type: 'node', id: 'hub', label: 'hub', kind: 'hub' },
    { type: 'edge', from: 'a1', to: 'hub', activity: 3, animated: true, status: 'ok' },
    { type: 'edge', from: 'a2', to: 'hub', activity: 2, status: 'warn' },
    { type: 'edge', from: 'a1', to: 'a2' },
  ]);
  assert.equal(flow.nodes.find((n) => n.id === 'm1')!.collapsed, true, 'collapsed read from the row');
  const closed = collapseFlow(flow);
  assert.deepEqual(closed.nodes.map((n) => n.id).sort(), ['hub', 'm1']);
  const m1 = closed.nodes.find((n) => n.id === 'm1')!;
  assert.equal(m1.collapsed, true); assert.equal(m1.hidden, 2, 'two agents inside');
  assert.equal(closed.edges.length, 1);
  assert.deepEqual({ ...closed.edges[0] }, { ...closed.edges[0], from: 'm1', to: 'hub', activity: 5, animated: true, status: 'warn', label: '2 đường · 5' });
  // the viewer opens the machine: the project box shows, still closed
  const one = collapseFlow(flow, { m1: false });
  assert.deepEqual(one.nodes.map((n) => n.id).sort(), ['hub', 'm1', 'p1']);
  assert.equal(one.nodes.find((n) => n.id === 'm1')!.collapsed, undefined);
  assert.equal(one.edges[0].from, 'p1');
  // everything open: original edges, ids kept
  const open = collapseFlow(flow, { m1: false, p1: false });
  assert.equal(open.nodes.length, 5); assert.equal(open.edges.length, 3);
  // a closed group is laid out as a leaf box (not an empty group frame)
  const laid = layoutFlow(closed.nodes, closed.edges, 'tb');
  assert.equal(laid.boxes.m1.group, false);
  assert.equal(laid.boxes.m1.h, nodeSize({ label: 'BOX-1' }).h);
});
