<script lang="ts">
  // Static SVG node/edge diagram (renders fully at build time, no JS needed).
  // Geometry: nodes are fixed-size boxes centred on (x, y); edges are straight lines clipped to the boxes.
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, width, height, nodes, edges = [], groups = [], legend = [], caption }: PropsOf<'Diagram'> = $props();

  const W = 184, H = 58;
  const uid = $props.id();
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const kinds = ['default', 'bad', 'warn', 'contract', 'new'] as const;

  type P = { x: number; y: number };
  /** Point where the segment a→b leaves the box around a. */
  const clip = (a: P, b: P): P => {
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.min((W / 2 + 4) / Math.abs(dx || 1e-9), (H / 2 + 4) / Math.abs(dy || 1e-9));
    return { x: a.x + dx * t, y: a.y + dy * t };
  };

  const lines = edges.map((e) => {
    const a = byId[e.from], b = byId[e.to], off = e.offset ?? 0;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = (-(b.y - a.y) / len) * off, ny = ((b.x - a.x) / len) * off;
    const A = { x: a.x + nx, y: a.y + ny }, B = { x: b.x + nx, y: b.y + ny };
    const p1 = clip(A, B), p2 = clip(B, A), f = e.at ?? 0.5;
    const kind = e.kind ?? 'default';
    // Label box width estimated from text length (no DOM measuring on a static page).
    const lw = (e.label?.length ?? 0) * 5.4 + 8;
    return { p1, p2, kind, label: e.label, lx: p1.x + (p2.x - p1.x) * f + nx * 0.9, ly: p1.y + (p2.y - p1.y) * f + ny * 0.9, lw };
  });
</script>

<figure>
  {#if title}<div class="title">{title}</div>{/if}
  {#if legend.length}
    <div class="legend">
      {#each legend as item, i (i)}
        <span>
          {#if item.edge}
            <svg width="34" height="10" class="d"><line x1="1" y1="5" x2="33" y2="5" class="e e-{item.edge}" /></svg>
          {:else if item.node}
            <svg width="22" height="14" class="d"><rect x="1" y="1" width="20" height="12" rx="3" class="n n-{item.node}" /></svg>
          {:else if item.group}
            <svg width="22" height="14" class="d"><rect x="1" y="1" width="20" height="12" rx="3" class="g g-{item.group}" /></svg>
          {/if}
          {item.label}
        </span>
      {/each}
    </div>
  {/if}
  <div class="scroll">
    <svg class="d" viewBox="0 0 {width} {height}" style:min-width="{Math.round(width * 0.75)}px" role="img" aria-label={title ?? 'diagram'}>
      <defs>
        {#each kinds as k (k)}
          <marker id="{uid}-{k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" class="mk-{k}" />
          </marker>
        {/each}
      </defs>
      {#each groups as g, i (i)}
        <rect x={g.x} y={g.y} width={g.w} height={g.h} rx="14" class="g g-{g.tone ?? 'neutral'}" />
        {#if g.label}<text x={g.x + 12} y={g.y + g.h - 8} class="t-group">{g.label}</text>{/if}
      {/each}
      {#each lines as l, i (i)}
        <line x1={l.p1.x} y1={l.p1.y} x2={l.p2.x} y2={l.p2.y} class="e e-{l.kind}" marker-end="url(#{uid}-{l.kind})" />
      {/each}
      {#each nodes as n (n.id)}
        <rect x={n.x - W / 2} y={n.y - H / 2} width={W} height={H} rx="6" class="n n-{n.style ?? 'default'}" />
        <text x={n.x} y={n.y - 4} text-anchor="middle" class="t-name">{n.label}</text>
        {#if n.tag}<text x={n.x} y={n.y + 13} text-anchor="middle" class="t-tag">{n.tag}</text>{/if}
      {/each}
      {#each lines as l, i (i)}
        {#if l.label}
          <rect x={l.lx - l.lw / 2} y={l.ly - 8} width={l.lw} height="15" rx="3" class="lbl-bg" />
          <text x={l.lx} y={l.ly + 3.5} text-anchor="middle" class="t-lbl t-{l.kind}">{l.label}</text>
        {/if}
      {/each}
    </svg>
  </div>
  {#if caption}<figcaption><Text text={caption} /></figcaption>{/if}
</figure>

<style>
  figure { margin: 0; display: grid; gap: var(--s-3); }
  .title { font: 600 12px var(--font-mono); color: var(--c-text-muted); letter-spacing: 0.04em; }
  .legend { display: flex; flex-wrap: wrap; gap: var(--s-2) 18px; font-size: 12.5px; color: var(--c-text-muted); }
  .legend span { display: inline-flex; align-items: center; gap: 6px; }
  .scroll { overflow: auto; background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius); padding: var(--s-3); }
  .scroll svg { display: block; width: 100%; height: auto; }
  figcaption { font-size: var(--fs-sm); color: var(--c-text-muted); max-width: 90ch; }

  /* every colour from tokens */
  .d .n { fill: var(--c-surface); stroke: var(--c-neutral); stroke-width: 1.2; }
  .d .n-ext { fill: var(--c-neutral-bg); }
  .d .n-hub { stroke: var(--c-danger); stroke-width: 2.2; }
  .d .n-done { stroke: var(--c-success); stroke-width: 2.4; }
  .d .g { stroke-width: 1.2; stroke-dasharray: 6 4; }
  .d .g-danger { fill: var(--c-danger-bg); stroke: var(--c-danger); }
  .d .g-warn { fill: var(--c-warn-bg); stroke: var(--c-warn); }
  .d .g-success { fill: var(--c-success-bg); stroke: var(--c-success); }
  .d .g-info { fill: var(--c-info-bg); stroke: var(--c-info); }
  .d .g-neutral { fill: var(--c-neutral-bg); stroke: var(--c-border); }
  .d .e { fill: none; stroke: var(--c-neutral); stroke-width: 1.3; }
  .d .e-bad { stroke: var(--c-danger); stroke-width: 1.9; }
  .d .e-warn { stroke: var(--c-warn); stroke-width: 1.7; }
  .d .e-contract { stroke: var(--c-warn); stroke-width: 1.7; stroke-dasharray: 6 4; }
  .d .e-new { stroke: var(--c-primary); stroke-width: 1.6; }
  .mk-default { fill: var(--c-neutral); }
  .mk-bad { fill: var(--c-danger); }
  .mk-warn, .mk-contract { fill: var(--c-warn); }
  .mk-new { fill: var(--c-primary); }
  .t-name { font: 600 11.5px var(--font-mono); fill: var(--c-text); }
  .t-tag { font: 400 10.5px var(--font); fill: var(--c-text-muted); }
  .t-group { font: 400 11px var(--font); fill: var(--c-text-muted); }
  .lbl-bg { fill: var(--c-surface); opacity: 0.94; }
  .t-lbl { font: 500 10px var(--font); fill: var(--c-text-muted); }
  .t-bad { fill: var(--c-danger); }
  .t-warn, .t-contract { fill: var(--c-warn); }
  .t-new { fill: var(--c-primary); }
</style>
