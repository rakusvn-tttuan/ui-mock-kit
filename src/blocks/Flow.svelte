<script lang="ts">
  // Animated node / edge diagram (Svelte Flow look, plain SVG): static nodes / edges + rows of a source, laid out in
  // layers (lib/flow.ts), groups drawn around their children. Status colours from tone tokens, online pulses, animated
  // edges move from → to (dashes), an edge whose activity grew since the last read pulses once (a dot runs along it).
  // refresh polls the persisted source through the page state (stores/page.ts poll), not from here.
  // Interactive: drag the background to pan, ctrl / ⌘ + wheel (or pinch, or the buttons) to zoom, drag a node to move
  // it; click / Enter on a node shows its fields. The SVG is complete at build time (static HTML shows the diagram).
  // Groups open / close (▾ / ▸ on the group, or the ⊞ / ⊟ buttons): a closed group is one box, its edges merged onto it
  // (lib/flow.ts collapseFlow); a node's `collapsed` sets the first state, the viewer's choice wins after that (and
  // survives the source's re-reads).
  import { untrack } from 'svelte';
  import { atom } from 'nanostores';
  import Card from '../ui/Card.svelte';
  import Text from '../ui/Text.svelte';
  import { usePage } from '../stores/page.ts';
  import {
    FLOW_STATUSES, activityDiff, collapseFlow, edgeKey, edgePath, fitBox, isCollapsed, layoutFlow, mergeFlow, moveBoxes, parentIds, statusTone, viewTransform, zoomBox,
    type FlowEdge, type FlowNode, type FlowStatus,
  } from '../lib/flow.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let {
    title, height = 420, nodes = [], edges = [], source, refresh, layout = 'lr', legend = true, interactive = true, caption,
  }: PropsOf<'Flow'> = $props();

  const uid = $props.id();
  const page = usePage();
  const rows = (source ? page?.sources[source]?.all : undefined) ?? atom([]);

  // live status: the page state re-reads the source (one timer per source, paused while the tab is hidden)
  $effect(() => {
    if (!source || !refresh) return;
    return page.poll(source, refresh);
  });

  const full = $derived(mergeFlow(nodes as FlowNode[], edges as FlowEdge[], $rows));
  // open / closed groups: the viewer's choices by id (the data's `collapsed` until the first click)
  let closed = $state<Record<string, boolean>>({});
  const parents = $derived(parentIds(full.nodes));
  const flow = $derived(collapseFlow(full, closed));
  const byId = $derived(new Map(full.nodes.map((n) => [n.id, n])));
  const toggle = (id: string) => {
    const n = byId.get(id); if (!n) return;
    closed = { ...closed, [id]: !isCollapsed(n, closed) };
    view = null; // refit: the drawing changed size
    if (selected && !flow.nodes.some((x) => x.id === selected)) selected = null;
  };
  const setAll = (c: boolean) => { closed = Object.fromEntries([...parents].map((id) => [id, c])); selected = null; view = null; };
  const laid = $derived(layoutFlow(flow.nodes, flow.edges, layout));
  let offsets = $state<Record<string, { x: number; y: number }>>({});
  const moved = $derived(moveBoxes(laid.boxes, flow.nodes, offsets));
  const boxes = $derived(moved.boxes);
  const depth = (id: string) => { let d = 0; let p = byId.get(id)?.parent; while (p) { d++; p = byId.get(p)?.parent; } return d; };
  const groups = $derived(flow.nodes.filter((n) => boxes[n.id]?.group).sort((a, b) => depth(a.id) - depth(b.id)));
  const leaves = $derived(flow.nodes.filter((n) => boxes[n.id] && !boxes[n.id].group));

  // ---- edges ----
  const toneOfEdge = (e: FlowEdge) => statusTone(e.status) ?? (e.animated ? 'primary' : 'default');
  const lines = $derived(flow.edges.map((e) => {
    const a = boxes[e.from]; const b = boxes[e.to];
    return { e, key: edgeKey(e), tone: toneOfEdge(e), ...edgePath(a, b, layout) };
  }));

  // pulse an edge once when its activity grew between two reads
  let seen: Record<string, number> = {};
  let pulses = $state<Record<string, number>>({});
  let nonce = 0;
  $effect(() => {
    const { grown, seen: next } = activityDiff(seen, flow.edges);
    seen = next;
    if (!grown.length) return;
    const n = ++nonce;
    untrack(() => { pulses = { ...pulses, ...Object.fromEntries(grown.map((k) => [k, n])) }; });
    setTimeout(() => { pulses = Object.fromEntries(Object.entries(pulses).filter(([, v]) => v !== n)); }, 1600);
  });
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const run = (el: SVGAnimationElement) => { try { el.beginElement(); } catch { /* SMIL unavailable: the glow alone shows */ } };

  // ---- view (viewBox), pan / zoom ----
  let cw = $state(0); let ch = $state(0);
  let view = $state<{ x: number; y: number; w: number; h: number } | null>(null); // null = fit the drawing
  const fit = $derived(fitBox(moved.bounds));
  const vb = $derived(view ?? fit);
  const T = $derived(viewTransform(vb, cw || 800, ch || height));
  let svg = $state<SVGSVGElement>();
  const local = (e: { clientX: number; clientY: number }) => {
    const r = svg!.getBoundingClientRect();
    return T.toSvg(e.clientX - r.left, e.clientY - r.top);
  };
  const zoom = (f: number, at?: { x: number; y: number }) => {
    const c = at ?? { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
    view = zoomBox(vb, f, c.x, c.y, fit);
  };
  $effect(() => {
    if (!svg || !interactive) return;
    const el = svg;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return; // plain wheel scrolls the page
      e.preventDefault();
      zoom(Math.exp(Math.max(-0.5, Math.min(0.5, e.deltaY / 500))), local(e));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  });

  type Drag = { id?: string; pid: number; sx: number; sy: number; start: { x: number; y: number }; moved: boolean };
  let drag: Drag | null = null;
  let selected = $state<string | null>(null);
  const nodeOf = (t: EventTarget | null) => (t as Element | null)?.closest?.('[data-node]')?.getAttribute('data-node') ?? undefined;
  function down(e: PointerEvent) {
    if (e.button !== 0) return;
    const id = nodeOf(e.target);
    if (!id && !interactive) return;
    if (!view) view = { ...fit }; // freeze the view: dragging a node must not refit under the pointer
    drag = { id, pid: e.pointerId, sx: e.clientX, sy: e.clientY, start: id ? { ...(offsets[id] ?? { x: 0, y: 0 }) } : { x: vb.x, y: vb.y }, moved: false };
  }
  function move(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pid) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 4 || !interactive) return;
      drag.moved = true;
      svg?.setPointerCapture(e.pointerId);
    }
    const dx = (e.clientX - drag.sx) / T.s; const dy = (e.clientY - drag.sy) / T.s;
    if (drag.id) offsets = { ...offsets, [drag.id]: { x: drag.start.x + dx, y: drag.start.y + dy } };
    else view = { ...vb, x: drag.start.x - dx, y: drag.start.y - dy };
  }
  function up(e: PointerEvent) {
    if (!drag || e.pointerId !== drag.pid) return;
    const tg = (e.target as Element | null)?.closest?.('[data-toggle]')?.getAttribute('data-toggle');
    if (!drag.moved && tg) toggle(tg);
    else if (!drag.moved) selected = drag.id && drag.id !== selected ? drag.id : null;
    drag = null;
  }
  const toggleKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle(id); }
  };
  function key(e: KeyboardEvent, id: string) {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selected = selected === id ? null : id; return; }
    const step = e.shiftKey ? 40 : 10;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (d && interactive) {
      e.preventDefault();
      if (!view) view = { ...fit };
      const o = offsets[id] ?? { x: 0, y: 0 };
      offsets = { ...offsets, [id]: { x: o.x + d[0], y: o.y + d[1] } };
    }
  }
  const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape' && selected) selected = null; };

  // ---- details popover ----
  const sel = $derived(selected ? byId.get(selected) : undefined);
  const selBox = $derived(selected ? boxes[selected] : undefined);
  const pop = $derived.by(() => {
    if (!selBox) return '';
    const p = T.toScreen(selBox.x + selBox.w, selBox.y);
    const left = Math.max(8, Math.min(p.x + 8, (cw || 800) - 268));
    return `left:${left}px;top:${Math.max(8, Math.min(p.y, height - 120))}px`;
  });
  const links = $derived(sel ? flow.edges.filter((e) => e.from === sel.id || e.to === sel.id).slice(0, 8) : []);
  const KIND: Record<string, string> = { agent: 'agent', hub: 'hub', store: 'kho dữ liệu', service: 'dịch vụ', client: 'client', group: 'nhóm' };
  const anyCollapsible = $derived(interactive && parents.size > 0);

  // ---- text ----
  const fit1 = (s: string, w: number, px: number) => { const n = Math.max(4, Math.floor(w / px)); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
  const ariaNode = (n: FlowNode) => [n.label, n.sub, n.status].filter(Boolean).join(', ');
  const counts = $derived(FLOW_STATUSES.map((s) => ({ s, n: flow.nodes.filter((x) => x.status === s).length })).filter((x) => x.n));
  const anyAnimated = $derived(flow.edges.some((e) => e.animated));
  const summary = $derived(`${title ?? 'Sơ đồ'}: ${leaves.length} nút, ${flow.edges.length} cạnh${counts.length ? `; ${counts.map((c) => `${c.n} ${c.s}`).join(', ')}` : ''}`);
</script>

<svelte:window onkeydown={onEsc} />

<Card {title}>
  {#if flow.nodes.length}
    <div class="flow" style:height="{height}px" bind:clientWidth={cw} bind:clientHeight={ch}>
      <svg bind:this={svg} viewBox="{vb.x} {vb.y} {vb.w} {vb.h}" role="group" aria-label={summary} class:pan={interactive}
        onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up}>
        <defs>
          {#each ['default', 'primary', 'success', 'warn', 'danger', 'neutral'] as t (t)}
            <marker id="{uid}-{t}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,1 L9,5 L0,9 z" class="mk mk-{t}" />
            </marker>
          {/each}
        </defs>

        {#each groups as g (g.id)}
          {@const b = boxes[g.id]}
          <g class="group" class:sel={selected === g.id} data-node={g.id} role="button" tabindex="0" aria-label="Nhóm {g.label}"
            onkeydown={(e) => key(e, g.id)}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="12" />
            {#if interactive && parents.has(g.id)}
              <g class="tg" data-toggle={g.id} role="button" tabindex="0" aria-label="Đóng nhóm {g.label}" aria-expanded="true"
                onkeydown={(e) => toggleKey(e, g.id)}>
                <rect x={b.x + 6} y={b.y + 5} width="18" height="18" rx="4" />
                <path d="M{b.x + 10.5},{b.y + 11.5} l4.5,5 l4.5,-5" />
              </g>
            {/if}
            <text x={b.x + (interactive && parents.has(g.id) ? 30 : 12)} y={b.y + 18}>{fit1(g.label, b.w - 42, 6.6)}{#if g.sub}<tspan class="gsub"> · {g.sub}</tspan>{/if}</text>
          </g>
        {/each}

        {#each lines as l (l.key)}
          <path class="edge e-{l.tone}" class:animated={l.e.animated} class:off={l.e.status === 'offline'} d={l.d} marker-end="url(#{uid}-{l.tone})">
            <title>{byId.get(l.e.from)?.label} → {byId.get(l.e.to)?.label}{l.e.label ? ` · ${l.e.label}` : ''}{l.e.activity != null ? ` · ${l.e.activity}` : ''}</title>
          </path>
          {#if pulses[l.key]}
            {#key pulses[l.key]}
              <path class="pulse e-{l.tone}" d={l.d} />
              {#if !reduced}
                <circle class="spark e-{l.tone}" r="4" cx="0" cy="0">
                  <animateMotion use:run begin="indefinite" dur="1.1s" fill="freeze" path={l.d} />
                </circle>
              {/if}
            {/key}
          {/if}
        {/each}

        {#each leaves as n (n.id)}
          {@const b = boxes[n.id]}
          {@const tone = statusTone(n.status)}
          <g class="node t-{tone ?? 'none'}" class:sel={selected === n.id} class:hub={n.kind === 'hub'} class:off={n.status === 'offline'} class:closed={n.collapsed}
            data-node={n.id} transform="translate({b.x},{b.y})" role="button" tabindex="0" aria-label={ariaNode(n)}
            aria-expanded={selected === n.id} onkeydown={(e) => key(e, n.id)}>
            <rect class="box" width={b.w} height={b.h} rx="8" />
            {#if n.collapsed}<rect class="stack" x="4" y={b.h - 1} width={b.w - 8} height="4" rx="2" />{/if}
            {#if n.collapsed && interactive}
              <g class="tg" data-toggle={n.id} role="button" tabindex="0" aria-label="Mở nhóm {n.label}" aria-expanded="false"
                onkeydown={(e) => toggleKey(e, n.id)}>
                <rect x="7" y={b.h / 2 - 10} width="20" height="20" rx="4" />
                <path d="M{14},{b.h / 2 - 5} l5,5 l-5,5" />
              </g>
            {/if}
            <g class="icon" transform="translate(11,{b.h / 2 - 8})" visibility={n.collapsed && interactive ? 'hidden' : 'visible'}>
              {#if n.collapsed}<rect x="1.5" y="4" width="10" height="9" rx="2" /><path d="M4.5 4V2.5h10v9H11.5" />
              {:else if n.kind === 'agent'}<rect x="2" y="4.5" width="12" height="9" rx="2.5" /><path d="M8 1.5v3" /><circle cx="5.5" cy="9" r="1" class="fill" /><circle cx="10.5" cy="9" r="1" class="fill" />
              {:else if n.kind === 'hub'}<circle cx="8" cy="8" r="2.6" class="fill" /><circle cx="8" cy="8" r="6.4" />
              {:else if n.kind === 'store'}<ellipse cx="8" cy="4" rx="6" ry="2.2" /><path d="M2 4v8c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2V4M2 8c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2" />
              {:else if n.kind === 'service'}<path d="M8 1.5l5.6 3.2v6.6L8 14.5l-5.6-3.2V4.7z" />
              {:else if n.kind === 'client'}<rect x="1.5" y="2.5" width="13" height="9" rx="1.5" /><path d="M5.5 14.5h5M8 11.5v3" />
              {:else}<rect x="3" y="3" width="10" height="10" rx="2.5" />{/if}
            </g>
            <text class="label" x="34" y={n.sub ? 22 : b.h / 2 + 4.5}>{fit1(n.label, b.w - 58, 7.1)}</text>
            {#if n.sub}<text class="sub" x="34" y="39">{fit1(n.sub, b.w - 46, 6.6)}</text>{/if}
            {#if n.status}
              {#if n.status === 'online'}<circle class="ring" cx={b.w - 13} cy="13" r="4.5" />{/if}
              <circle class="dot" cx={b.w - 13} cy="13" r="4.5" />
            {/if}
            <title>{ariaNode(n)}</title>
          </g>
        {/each}

        {#each lines as l (l.key)}
          {#if l.e.label}
            {@const w = l.e.label.length * 6 + 10}
            <g class="elabel" transform="translate({l.mx},{l.my})" pointer-events="none">
              <rect x={-w / 2} y="-8" width={w} height="16" rx="4" />
              <text y="3.5" text-anchor="middle" class="e-{l.tone}">{l.e.label}</text>
            </g>
          {/if}
        {/each}
      </svg>

      {#if interactive}
        <div class="controls" role="toolbar" aria-label="Điều khiển sơ đồ">
          <button type="button" onclick={() => zoom(1 / 1.25)} title="Phóng to" aria-label="Phóng to">+</button>
          <button type="button" onclick={() => zoom(1.25)} title="Thu nhỏ" aria-label="Thu nhỏ">−</button>
          <button type="button" onclick={() => (view = null)} title="Vừa khung" aria-label="Vừa khung">⤢</button>
          {#if anyCollapsible}
            <button type="button" onclick={() => setAll(false)} title="Mở mọi nhóm" aria-label="Mở mọi nhóm">⊞</button>
            <button type="button" onclick={() => setAll(true)} title="Đóng mọi nhóm" aria-label="Đóng mọi nhóm">⊟</button>
          {/if}
          {#if Object.keys(offsets).length}
            <button type="button" onclick={() => { offsets = {}; view = null; }} title="Xếp lại các nút đã kéo" aria-label="Xếp lại các nút đã kéo">↺</button>
          {/if}
        </div>
      {/if}

      {#if sel && selBox}
        <div class="pop" style={pop} role="dialog" aria-label={sel.label}>
          <button type="button" class="x" onclick={() => (selected = null)} aria-label="Đóng">×</button>
          <b>{sel.label}</b>
          {#if sel.sub}<div class="muted">{sel.sub}</div>{/if}
          <dl>
            {#if sel.kind}<dt>Loại</dt><dd>{KIND[sel.kind] ?? sel.kind}</dd>{/if}
            {#if parents.has(sel.id)}<dt>Bên trong</dt><dd>{full.nodes.filter((x) => x.parent === sel.id).length} nút{#if flow.nodes.find((x) => x.id === sel.id)?.collapsed} · {flow.nodes.find((x) => x.id === sel.id)?.hidden} nút lá ẩn · đang đóng{/if}</dd>{/if}
            {#if sel.status}<dt>Trạng thái</dt><dd><i class="sw t-{statusTone(sel.status)}"></i>{sel.status}</dd>{/if}
            {#if sel.parent}<dt>Nhóm</dt><dd>{byId.get(sel.parent)?.label ?? sel.parent}</dd>{/if}
            {#each Object.entries(sel.extra ?? {}) as [k, v] (k)}<dt>{k}</dt><dd>{String(v)}</dd>{/each}
          </dl>
          {#if links.length}
            <ul>
              {#each links as e (edgeKey(e))}
                <li>{e.from === sel.id ? '→' : '←'} {byId.get(e.from === sel.id ? e.to : e.from)?.label}{e.label ? ` · ${e.label}` : ''}{e.activity != null ? ` · ${e.activity}` : ''}</li>
              {/each}
            </ul>
          {/if}
        </div>
      {/if}
    </div>
    {#if legend && (counts.length || anyAnimated)}
      <div class="legend">
        {#each counts as c (c.s)}<span><i class="sw t-{statusTone(c.s as FlowStatus)}"></i>{c.s} <em>{c.n}</em></span>{/each}
        {#if anyAnimated}<span><svg width="22" height="8" aria-hidden="true"><path d="M1 4h20" class="edge e-primary animated" /></svg>đang truyền</span>{/if}
      </div>
    {/if}
    {#if caption}<p class="caption"><Text text={caption} /></p>{/if}
  {:else}
    <p class="muted">Không có dữ liệu</p>
  {/if}
</Card>

<style>
  .flow {
    position: relative; overflow: hidden; border-radius: var(--radius-sm);
    background-color: var(--c-bg);
    background-image: radial-gradient(circle, var(--c-border) 1px, transparent 1.2px);
    background-size: 18px 18px;
  }
  svg { display: block; width: 100%; height: 100%; user-select: none; -webkit-user-select: none; }
  svg.pan { cursor: grab; touch-action: pan-x pan-y; }
  svg.pan:active { cursor: grabbing; }

  /* tones: every colour from tokens */
  .t-success, .e-success { --tc: var(--c-success); --tb: var(--c-success-bg); }
  .t-warn, .e-warn { --tc: var(--c-warn); --tb: var(--c-warn-bg); }
  .t-danger, .e-danger { --tc: var(--c-danger); --tb: var(--c-danger-bg); }
  .t-neutral, .e-neutral { --tc: var(--c-neutral); --tb: var(--c-neutral-bg); }
  .e-primary { --tc: var(--c-primary); }
  .e-default { --tc: var(--c-neutral); }

  .group rect { fill: var(--c-surface-2); fill-opacity: 0.55; stroke: var(--c-border); stroke-width: 1.2; stroke-dasharray: 6 4; }
  .group text { font: 600 11.5px var(--font); fill: var(--c-text-muted); letter-spacing: 0.02em; }
  .group .gsub { font-weight: 400; }
  .group.sel rect, .group:focus-visible rect { stroke: var(--c-primary); stroke-dasharray: none; }
  .tg { cursor: pointer; outline: none; }
  .tg rect, .group .tg rect { fill: var(--c-surface); fill-opacity: 1; stroke: var(--c-border); stroke-width: 1; stroke-dasharray: none; }
  .tg path { fill: none; stroke: var(--c-text-muted); stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
  .tg:hover rect, .tg:focus-visible rect { stroke: var(--c-primary); }
  .tg:hover path, .tg:focus-visible path { stroke: var(--c-primary); }
  .node.closed .box { stroke-dasharray: 6 3; }
  .node .stack { fill: var(--c-surface-2); stroke: var(--c-border); stroke-width: 1; }


  .node { cursor: pointer; outline: none; }
  .node .box { fill: var(--c-surface); stroke: var(--c-border); stroke-width: 1.2; }
  .node:not(.t-none) .box { stroke: color-mix(in srgb, var(--tc) 55%, var(--c-border)); }
  .node.hub .box { stroke-width: 2; stroke: var(--c-primary); }
  .node.sel .box, .node:focus-visible .box { stroke: var(--c-primary); stroke-width: 2.2; }
  .node:hover .box { stroke: var(--c-primary); }
  .node.off .label, .node.off .sub, .node.off .icon { opacity: 0.55; }
  .node.off .box { stroke-dasharray: 4 3; }
  .icon * { fill: none; stroke: var(--c-text-muted); stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; }
  .icon .fill { fill: var(--c-text-muted); stroke: none; }
  .node.hub .icon * { stroke: var(--c-primary); } .node.hub .icon .fill { fill: var(--c-primary); }
  .label { font: 600 12.5px var(--font); fill: var(--c-text); }
  .sub { font: 400 11px var(--font-mono); fill: var(--c-text-muted); }
  .dot { fill: var(--tc); stroke: var(--c-surface); stroke-width: 1.5; }
  .ring { fill: var(--tc); transform-box: fill-box; transform-origin: center; animation: ring 2s ease-out infinite; }
  @keyframes ring { from { transform: scale(1); opacity: 0.55; } to { transform: scale(2.6); opacity: 0; } }

  .edge { fill: none; stroke: var(--tc); stroke-width: 1.5; opacity: 0.85; }
  .edge.animated { stroke-width: 1.8; stroke-dasharray: 6 5; animation: dash 0.7s linear infinite; }
  .edge.off { opacity: 0.45; stroke-dasharray: 3 4; animation: none; }
  @keyframes dash { from { stroke-dashoffset: 11; } to { stroke-dashoffset: 0; } }
  .pulse { fill: none; stroke: var(--tc); stroke-width: 6; stroke-linecap: round; opacity: 0; animation: glow 1.4s ease-out; pointer-events: none; }
  @keyframes glow { 15% { opacity: 0.45; } to { opacity: 0; } }
  .spark { fill: var(--tc); stroke: var(--c-surface); stroke-width: 1.5; pointer-events: none; animation: fade 1.2s ease-in forwards; }
  @keyframes fade { 80% { opacity: 1; } to { opacity: 0; } }
  .mk { fill: var(--c-neutral); }
  .mk-primary { fill: var(--c-primary); } .mk-success { fill: var(--c-success); } .mk-warn { fill: var(--c-warn); }
  .mk-danger { fill: var(--c-danger); } .mk-neutral { fill: var(--c-neutral); }
  .elabel rect { fill: var(--c-surface); stroke: var(--c-border); stroke-width: 0.8; }
  .elabel text { font: 500 10.5px var(--font); fill: var(--tc); }

  @media (prefers-reduced-motion: reduce) {
    .ring, .edge.animated { animation: none; }
    .ring { opacity: 0.3; transform: scale(1.8); }
    .pulse { animation-duration: 2.4s; }
  }

  .controls { position: absolute; top: var(--s-2); right: var(--s-2); display: flex; flex-direction: column; gap: 2px; }
  .controls button {
    width: 28px; height: 28px; font: 600 15px var(--font); line-height: 1; color: var(--c-text); cursor: pointer;
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm); box-shadow: var(--shadow);
  }
  .controls button:hover { border-color: var(--c-primary); color: var(--c-primary); }
  button:focus-visible, .group:focus-visible { outline: 2px solid var(--c-primary); outline-offset: 1px; }

  .pop {
    position: absolute; z-index: 3; width: 252px; max-height: calc(100% - 16px); overflow: auto;
    padding: var(--s-2) var(--s-3); font-size: var(--fs-sm);
    background: var(--c-surface); color: var(--c-text); border: 1px solid var(--c-border); border-radius: var(--radius-sm); box-shadow: 0 6px 24px rgb(0 0 0 / 0.18);
  }
  .pop b { display: block; padding-right: 20px; overflow-wrap: anywhere; }
  .pop .x { position: absolute; top: 4px; right: 6px; font: inherit; font-size: 18px; line-height: 1; color: var(--c-text-muted); background: none; border: 0; cursor: pointer; }
  .pop dl { display: grid; grid-template-columns: auto 1fr; gap: 2px var(--s-2); margin: var(--s-2) 0 0; }
  .pop dt { color: var(--c-text-muted); }
  .pop dd { margin: 0; overflow-wrap: anywhere; font-family: var(--font-mono); font-size: 12.5px; }
  .pop ul { margin: var(--s-2) 0 0; padding: var(--s-2) 0 0; list-style: none; border-top: 1px solid var(--c-border); display: grid; gap: 2px; }
  .muted { color: var(--c-text-muted); }

  .sw { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 6px; background: var(--tc, var(--c-neutral)); vertical-align: baseline; }
  .legend { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; margin-top: var(--s-2); font-size: var(--fs-sm); color: var(--c-text); }
  .legend span { display: inline-flex; align-items: center; }
  .legend em { margin-left: 4px; font-style: normal; color: var(--c-text-muted); font-family: var(--font-mono); }
  .legend svg { width: 22px; height: 8px; margin-right: 6px; }
  .caption { margin-top: var(--s-2); font-size: var(--fs-sm); color: var(--c-text-muted); }
</style>
