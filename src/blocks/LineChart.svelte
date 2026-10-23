<script lang="ts">
  // Static line chart: series of [x, y] points, linear x, linear or log y (src/lib/chart.ts).
  import Text from '../ui/Text.svelte';
  import { linearScale, logScale, shortNumber } from '../lib/chart.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, xLabel, yLabel, log = false, series, caption }: PropsOf<'LineChart'> = $props();

  const W = 640;
  const H = 320;
  const pad = { l: 56, r: 16, t: 16, b: 44 };
  const pts = series.flatMap((s) => s.points);
  const xs = pts.map(([x]) => x);
  const ys = pts.map(([, y]) => y);
  const x = linearScale(Math.min(...xs), Math.max(...xs), pad.l, W - pad.r, 5, true);
  const y = log ? logScale(Math.min(...ys), Math.max(...ys), H - pad.b, pad.t) : linearScale(Math.min(0, ...ys), Math.max(...ys), H - pad.b, pad.t);
  const lines = series.map((s) => ({ label: s.label, d: s.points.map(([px, py], i) => `${i ? 'L' : 'M'}${x.map(px).toFixed(1)},${y.map(py).toFixed(1)}`).join(' ') }));
</script>

<figure>
  {#if title}<figcaption class="title">{title}</figcaption>{/if}
  <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title ?? 'chart'}>
    {#each y.ticks as t (t)}
      <line class="grid" x1={pad.l} x2={W - pad.r} y1={y.map(t)} y2={y.map(t)} />
      <text class="tick" x={pad.l - 6} y={y.map(t) + 4} text-anchor="end">{shortNumber(t)}</text>
    {/each}
    {#each x.ticks as t (t)}
      <text class="tick" x={x.map(t)} y={H - pad.b + 16} text-anchor="middle">{shortNumber(t)}</text>
    {/each}
    <line class="axis" x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} />
    <line class="axis" x1={pad.l} x2={pad.l} y1={pad.t} y2={H - pad.b} />
    {#if xLabel}<text class="axis-label" x={(pad.l + W - pad.r) / 2} y={H - 6} text-anchor="middle">{xLabel}</text>{/if}
    {#if yLabel}<text class="axis-label" x={14} y={(pad.t + H - pad.b) / 2} text-anchor="middle" transform={`rotate(-90 14 ${(pad.t + H - pad.b) / 2})`}>{yLabel}{log ? ' (log)' : ''}</text>{/if}
    {#each lines as l, i (i)}<path class="line s{i}" d={l.d} />{/each}
  </svg>
  <div class="legend">
    {#each lines as l, i (i)}<span><i class="sw s{i}"></i>{l.label}</span>{/each}
  </div>
  {#if caption}<p class="caption"><Text text={caption} /></p>{/if}
</figure>

<style>
  figure { margin: 0; display: grid; gap: var(--s-2); max-width: 760px; }
  .title { font-weight: 600; }
  svg { width: 100%; height: auto; display: block; background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm); }
  .grid { stroke: var(--c-border); stroke-dasharray: 3 4; }
  .axis { stroke: var(--c-text-muted); }
  .tick { font: 11px var(--font-mono); fill: var(--c-text-muted); }
  .axis-label { font: 12px var(--font); fill: var(--c-text-muted); }
  .line { fill: none; stroke-width: 2.5; stroke-linejoin: round; }
  .s0 { --c: var(--c-info); } .s1 { --c: var(--c-danger); } .s2 { --c: var(--c-success); }
  .s3 { --c: var(--c-warn); } .s4 { --c: var(--c-neutral); } .s5 { --c: var(--c-text); }
  .line { stroke: var(--c); }
  .legend { display: flex; flex-wrap: wrap; gap: 4px 16px; font-size: var(--fs-sm); }
  .sw { display: inline-block; width: 14px; height: 3px; margin-right: 6px; vertical-align: middle; background: var(--c); }
  .caption { font-size: var(--fs-sm); color: var(--c-text-muted); }
</style>
