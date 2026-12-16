<script lang="ts">
  // Live chart of a data source (filtered rows, like DataTable): bar = horizontal ranking, column = grouped columns over
  // x, stack = stacked columns (parts of a whole per x), line = lines over x. Zero baseline, one value axis, thin marks
  // with a 4px rounded data end, 2px surface gap between stacked parts, hover / focus tooltip on every mark, legend
  // from two series. Colors: the validated categorical slots below, in fixed order (never cycled; max 6 series).
  // scatter = one dot per row at (x, series[0]): own numeric axes (nice extent, 0 kept for counts), bubble area from
  // `size`, colour slots from `color` (legend), names from `label`, dashed medians on both axes with `median`.
  import Card from '../ui/Card.svelte';
  import Text from '../ui/Text.svelte';
  import { usePage, useSource } from '../stores/page.ts';
  import { linearScale, shortNumber } from '../lib/chart.ts';
  import {
    OTHER, barPath, chartMax, chartPoints, fmtValue, median as medianOf, radiusScale, scatterCategories, scatterExtent, scatterPoints,
  } from '../lib/datachart.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { source, kind, x, series, title, caption, order, limit, unit, target, xLabel, size, label, color, median, refresh }: PropsOf<'DataChart'> = $props();
  const { visible } = useSource(source);
  // refresh: re-read the persisted source every n seconds (one timer per source, shared with tables / Flow on it)
  const pageState = usePage();
  $effect(() => { if (!refresh) return; return pageState.poll(source, refresh); });

  // drawn at the real width (text stays 11–12px whatever the column); 640 until measured (static HTML)
  let width = $state(0);
  const W = $derived(Math.max(280, Math.round(width) || 640));
  const GAP = 2;
  const horizontal = $derived(kind === 'bar');
  const scatter = $derived(kind === 'scatter');
  const points = $derived(scatter ? [] : chartPoints($visible, { kind, x, series, order, limit }));
  const max = $derived(chartMax(points, kind, target?.value));
  // middle ellipsis: keeps both the prefix and the distinguishing end (mcp__server__tool, long paths)
  const short = (s: string, n = 26) => (s.length > n ? `${s.slice(0, Math.ceil(n * 0.4))}…${s.slice(s.length - Math.floor(n * 0.6) + 1)}` : s);

  // ---- geometry ----
  const ROW = 28;
  const pad = $derived(horizontal
    ? { l: Math.min(200, Math.round(W * 0.34)), r: 64, t: 8, b: 28 }
    : { l: 56, r: kind === 'line' ? 64 : 16, t: target ? 28 : 16, b: 36 });
  const H = $derived(horizontal ? pad.t + Math.max(1, points.length) * ROW + pad.b : 280);
  const scale = $derived(horizontal
    ? linearScale(0, unit === 'pct' ? Math.max(max, 1) : max || 1, pad.l, W - pad.r)
    : linearScale(0, unit === 'pct' ? Math.max(max, 1) : max || 1, H - pad.b, pad.t));
  const band = $derived((horizontal ? H - pad.t - pad.b : W - pad.l - pad.r) / Math.max(1, points.length));
  const center = (i: number) => (horizontal ? pad.t : pad.l) + band * (i + 0.5);
  const k = $derived(series.length);
  const thick = $derived(Math.min(24, Math.max(4, ((horizontal ? ROW - 10 : band * 0.7) - GAP * (k - 1)) / (kind === 'stack' || kind === 'line' ? 1 : k))));
  const every = $derived(Math.max(1, Math.ceil(points.length / 12))); // x labels: at most ~12

  type Mark = { d: string; s: number };
  const marks = $derived.by((): Mark[] => {
    const out: Mark[] = [];
    if (kind === 'line') return out;
    points.forEach((p, i) => {
      const c = center(i);
      if (kind === 'stack') {
        let cum = 0;
        const top = p.values.reduce((last, v, s) => (v > 0 ? s : last), -1);
        p.values.forEach((v, s) => {
          if (v <= 0) return;
          const y0 = scale.map(cum) - (cum > 0 ? GAP : 0);
          const y1 = scale.map(cum + v);
          cum += v;
          if (y0 - y1 <= 0.5) return;
          out.push({ d: barPath(c - thick / 2, y1, thick, y0 - y1, 'top', s === top ? 4 : 0), s });
        });
        return;
      }
      const gw = k * thick + (k - 1) * GAP;
      p.values.forEach((v, s) => {
        if (v <= 0) return;
        const off = c - gw / 2 + s * (thick + GAP);
        if (horizontal) out.push({ d: barPath(pad.l, off, scale.map(v) - pad.l, thick, 'right'), s });
        else out.push({ d: barPath(off, scale.map(v), thick, H - pad.b - scale.map(v), 'top'), s });
      });
    });
    return out;
  });
  const lines = $derived(kind !== 'line' ? [] : series.map((_, s) => ({
    s, d: points.map((p, i) => `${i ? 'L' : 'M'}${center(i).toFixed(1)},${scale.map(p.values[s]).toFixed(1)}`).join(' '),
  })));

  // ---- hover / focus ----
  let hover = $state<number | null>(null);
  const tip = $derived(hover == null || !points[hover] ? null : points[hover]);
  const tipStyle = $derived(hover == null ? '' : horizontal
    ? `top:${(center(hover) / H) * 100}%;left:${(pad.l / W) * 100}%`
    : `left:${Math.min(85, Math.max(15, (center(hover) / W) * 100))}%;top:${pad.t}px`);
  const describe = (i: number) => `${points[i].label}: ${series.map((s, j) => `${s.label} ${fmtValue(points[i].values[j], unit)}`).join(', ')}`;
  // ---- scatter ----
  const SH = 340;
  const sp = $derived(scatter ? scatterPoints($visible, { x, y: series[0].field, size, label, color }) : []);
  const cats = $derived(scatterCategories(sp));
  const catIndex = (c?: string) => { const k = cats.of(c); return k === OTHER ? 'other' : String(cats.cats.indexOf(k)); };
  const spad = { l: 56, r: 24, t: 16, b: 48 };
  const sxs = $derived(linearScale(...scatterExtent(sp.map((p) => p.x)), spad.l, W - spad.r));
  const sys = $derived(linearScale(...scatterExtent([...sp.map((p) => p.y), ...(target ? [target.value] : [])]), SH - spad.b, spad.t));
  const rad = $derived(radiusScale(sp.map((p) => p.size ?? 0)));
  const r = (p: { size?: number }) => (size ? rad(p.size) : 5);
  const mx = $derived(median && sp.length ? medianOf(sp.map((p) => p.x)) : Number.NaN);
  const my = $derived(median && sp.length ? medianOf(sp.map((p) => p.y)) : Number.NaN);
  // big bubbles first so small ones stay on top and clickable
  const drawOrder = $derived(sp.map((_, i) => i).sort((a, b) => (sp[b].size ?? 0) - (sp[a].size ?? 0)));
  const xName = $derived(xLabel ?? x);
  const fmtX = (v: number) => (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en') : String(Number(v.toPrecision(4))));
  const describeS = (i: number) => {
    const p = sp[i];
    return [p.label, `${xName} ${fmtX(p.x)}`, `${series[0].label} ${fmtValue(p.y, unit)}`, size ? `${size} ${fmtX(p.size ?? 0)}` : '', color ? `${color} ${p.cat}` : '']
      .filter(Boolean).join(', ');
  };
  let shover = $state<number | null>(null);
  const stip = $derived(shover == null || !sp[shover] ? null : sp[shover]);
  const stipStyle = $derived(stip ? `left:${Math.min(85, Math.max(15, (sxs.map(stip.x) / W) * 100))}%;top:${Math.max(0, sys.map(stip.y) - r(stip) - 8)}px` : '');

  const ariaSummary = $derived(scatter ? `${title ?? 'Biểu đồ'}: ${sp.length} điểm` : `${title ?? 'Biểu đồ'}: ${points.length} mục${points.length ? `, lớn nhất ${[...points].sort((a, b) => b.total - a.total)[0].label}` : ''}`);
</script>

<Card {title}>
  {#if scatter && sp.length}
  <div class="dc">
    <div class="chart" bind:clientWidth={width}>
      <svg viewBox={`0 0 ${W} ${SH}`} role="img" aria-label={ariaSummary}>
        {#each sxs.ticks as t (t)}
          <line class="grid" x1={sxs.map(t)} x2={sxs.map(t)} y1={spad.t} y2={SH - spad.b} />
          <text class="tick" x={sxs.map(t)} y={SH - spad.b + 16} text-anchor="middle">{shortNumber(t)}</text>
        {/each}
        {#each sys.ticks as t (t)}
          <line class="grid" x1={spad.l} x2={W - spad.r} y1={sys.map(t)} y2={sys.map(t)} />
          <text class="tick" x={spad.l - 8} y={sys.map(t) + 4} text-anchor="end">{unit === 'pct' ? `${t}%` : shortNumber(t)}</text>
        {/each}
        <line class="axis" x1={spad.l} x2={W - spad.r} y1={SH - spad.b} y2={SH - spad.b} />
        <line class="axis" x1={spad.l} x2={spad.l} y1={spad.t} y2={SH - spad.b} />
        <text class="atitle" x={(spad.l + W - spad.r) / 2} y={SH - 8} text-anchor="middle">{xName}</text>
        <text class="atitle" transform={`translate(14,${(spad.t + SH - spad.b) / 2}) rotate(-90)`} text-anchor="middle">{series[0].label}</text>

        {#if Number.isFinite(mx)}
          <line class="ref" x1={sxs.map(mx)} x2={sxs.map(mx)} y1={spad.t} y2={SH - spad.b} />
          <line class="ref" x1={spad.l} x2={W - spad.r} y1={sys.map(my)} y2={sys.map(my)} />
          <text class="ref-label" x={sxs.map(mx) + 4} y={spad.t + 10}>trung vị {fmtX(mx)}</text>
          <text class="ref-label" x={W - spad.r} y={sys.map(my) - 6} text-anchor="end">trung vị {fmtValue(my, unit)}</text>
        {/if}
        {#if target}
          <line class="ref" x1={spad.l} x2={W - spad.r} y1={sys.map(target.value)} y2={sys.map(target.value)} />
          <text class="ref-label" x={spad.l + 6} y={sys.map(target.value) - 6}>{target.label} {fmtValue(target.value, unit)}</text>
        {/if}

        {#each drawOrder as i (i)}
          {@const p = sp[i]}
          <circle class="pt s{color ? catIndex(p.cat) : '0'}" class:on={shover === i} cx={sxs.map(p.x)} cy={sys.map(p.y)} r={r(p)} />
        {/each}
        {#if label && sp.length <= 12}
          {#each sp as p, i (i)}
            <text class="plabel" x={sxs.map(p.x) + r(p) + 4} y={sys.map(p.y) + 4}>{short(p.label, 22)}</text>
          {/each}
        {/if}
        {#each drawOrder as i (i)}
          {@const p = sp[i]}
          <circle class="hit" cx={sxs.map(p.x)} cy={sys.map(p.y)} r={Math.max(r(p), 9)} tabindex="0" role="button" aria-label={describeS(i)}
            onmouseenter={() => (shover = i)} onmouseleave={() => (shover = null)} onfocus={() => (shover = i)} onblur={() => (shover = null)} />
        {/each}
      </svg>
      {#if stip}
        <div class="tip stip" style={stipStyle} role="status">
          {#if stip.label}<b>{stip.label}</b>{/if}
          <span>{xName}<em>{fmtX(stip.x)}</em></span>
          <span>{series[0].label}<em>{fmtValue(stip.y, unit)}</em></span>
          {#if size}<span>{size}<em>{fmtX(stip.size ?? 0)}</em></span>{/if}
          {#if color}<span><i class="sw dot s{catIndex(stip.cat)}"></i>{stip.cat}</span>{/if}
        </div>
      {/if}
    </div>
    {#if color && cats.cats.length}
      <div class="legend">{#each cats.cats as c, j (c)}<span><i class="sw dot s{c === OTHER ? 'other' : j}"></i>{c}</span>{/each}</div>
    {/if}
    {#if caption}<p class="caption"><Text text={caption} /></p>{/if}
  </div>
  {:else if !scatter && points.length}
  <div class="dc">
    <div class="chart" class:horizontal bind:clientWidth={width}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaSummary}>
        <!-- value grid + ticks (hairline, solid, recessive) -->
        {#each scale.ticks as t (t)}
          {#if horizontal}
            <line class="grid" x1={scale.map(t)} x2={scale.map(t)} y1={pad.t} y2={H - pad.b} />
            <text class="tick" x={scale.map(t)} y={H - pad.b + 16} text-anchor="middle">{unit === 'pct' ? `${t}%` : shortNumber(t)}</text>
          {:else}
            <line class="grid" x1={pad.l} x2={W - pad.r} y1={scale.map(t)} y2={scale.map(t)} />
            <text class="tick" x={pad.l - 8} y={scale.map(t) + 4} text-anchor="end">{unit === 'pct' ? `${t}%` : shortNumber(t)}</text>
          {/if}
        {/each}
        <!-- category labels -->
        {#each points as p, i (i)}
          {#if horizontal}
            <text class="cat" x={pad.l - 8} y={center(i) + 4} text-anchor="end">{short(p.label)}<title>{p.label}</title></text>
          {:else if i % every === 0 || i === points.length - 1}
            <text class="tick" x={center(i)} y={H - pad.b + 18} text-anchor="middle">{short(p.label, 12)}<title>{p.label}</title></text>
          {/if}
        {/each}
        <line class="axis" x1={pad.l} x2={horizontal ? pad.l : W - pad.r} y1={horizontal ? pad.t : H - pad.b} y2={H - pad.b} />

        {#if hover != null}
          {#if horizontal}<rect class="band" x={0} y={center(hover) - band / 2} width={W} height={band} />
          {:else}<rect class="band" x={center(hover) - band / 2} y={pad.t} width={band} height={H - pad.t - pad.b} />{/if}
        {/if}

        {#each marks as m, i (i)}<path class="mark s{m.s}" d={m.d} />{/each}
        {#each lines as l (l.s)}
          <path class="line s{l.s}" d={l.d} />
          {#each points as p, i (i)}
            {#if points.length === 1 || i === points.length - 1 || hover === i}
              <circle class="dot s{l.s}" cx={center(i)} cy={scale.map(p.values[l.s])} r="4" />
            {/if}
          {/each}
        {/each}

        <!-- reference line: dashed, secondary text color, named with its number -->
        {#if target}
          {#if horizontal}
            <line class="ref" x1={scale.map(target.value)} x2={scale.map(target.value)} y1={pad.t} y2={H - pad.b} />
          {:else}
            <line class="ref" x1={pad.l} x2={W - pad.r} y1={scale.map(target.value)} y2={scale.map(target.value)} />
            <text class="ref-label" x={W - pad.r} y={scale.map(target.value) - 6} text-anchor="end">{target.label} {fmtValue(target.value, unit)}</text>
          {/if}
        {/if}

        <!-- selective direct labels: bar tips, column caps (≤ 12), line ends -->
        {#if k === 1 && kind === 'bar'}
          {#each points as p, i (i)}<text class="val" x={scale.map(p.values[0]) + 6} y={center(i) + 4}>{fmtValue(p.values[0], unit)}</text>{/each}
        {:else if k === 1 && kind === 'column' && points.length <= 12}
          {#each points as p, i (i)}<text class="val" x={center(i)} y={scale.map(p.values[0]) - 6} text-anchor="middle">{fmtValue(p.values[0], unit)}</text>{/each}
        {:else if kind === 'line' && k <= 4}
          {#each lines as l (l.s)}
            {@const last = points[points.length - 1]}
            <text class="val" x={center(points.length - 1) + 8} y={scale.map(last.values[l.s]) + 4}>{fmtValue(last.values[l.s], unit)}</text>
          {/each}
        {/if}

        <!-- hit targets: the whole band, bigger than the mark -->
        {#each points as _, i (i)}
          {#if horizontal}
            <rect class="hit" x={0} y={center(i) - band / 2} width={W} height={band} tabindex="0" role="button" aria-label={describe(i)}
              onmouseenter={() => (hover = i)} onmouseleave={() => (hover = null)} onfocus={() => (hover = i)} onblur={() => (hover = null)} />
          {:else}
            <rect class="hit" x={center(i) - band / 2} y={pad.t} width={band} height={H - pad.t - pad.b} tabindex="0" role="button" aria-label={describe(i)}
              onmouseenter={() => (hover = i)} onmouseleave={() => (hover = null)} onfocus={() => (hover = i)} onblur={() => (hover = null)} />
          {/if}
        {/each}
      </svg>

      {#if tip}
        <div class="tip" style={tipStyle} role="status">
          <b>{tip.label}</b>
          {#each series as s, j (s.field)}
            <span><i class="sw s{j}"></i>{s.label}<em>{fmtValue(tip.values[j], unit)}</em></span>
          {/each}
          {#if kind === 'stack' && k > 1}<span class="sum">Tổng<em>{fmtValue(tip.total, unit)}</em></span>{/if}
        </div>
      {/if}
    </div>
    {#if k > 1}
      <div class="legend">{#each series as s, j (s.field)}<span><i class="sw s{j}" class:dash={kind === 'line'}></i>{s.label}</span>{/each}</div>
    {/if}
    {#if caption}<p class="caption"><Text text={caption} /></p>{/if}
  </div>
  {:else}
    <p class="muted">Không có dữ liệu</p>
  {/if}
</Card>

<style>
  .chart { position: relative; }
  .dc {
    --s0: #257de0; --s1: #f47230; --s2: #00b894; --s3: #f2a600; --s4: #ee7fac; --s5: #008a17;
  }
  @media (prefers-color-scheme: dark) {
    :global(:root:not([data-theme="light"])) .dc { --s0: #338ced; --s1: #e76624; --s2: #00a888; --s3: #d28e05; --s4: #e24d8b; --s5: #0aac23; }
  }
  :global(:root[data-theme="dark"]) .dc { --s0: #338ced; --s1: #e76624; --s2: #00a888; --s3: #d28e05; --s4: #e24d8b; --s5: #0aac23; }
  .s0 { --c: var(--s0); } .s1 { --c: var(--s1); } .s2 { --c: var(--s2); }
  .s3 { --c: var(--s3); } .s4 { --c: var(--s4); } .s5 { --c: var(--s5); } .sother { --c: var(--c-neutral); }

  svg { width: 100%; height: auto; display: block; overflow: visible; }
  .grid { stroke: var(--c-border); stroke-width: 1; }
  .axis { stroke: var(--c-border); stroke-width: 1; fill: none; }
  .tick { font: 11px var(--font-mono); fill: var(--c-text-muted); font-variant-numeric: tabular-nums; }
  .cat { font: 12px var(--font); fill: var(--c-text); }
  .val { font: 11px var(--font-mono); fill: var(--c-text); }
  .mark { fill: var(--c); }
  .line { fill: none; stroke: var(--c); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
  .dot { fill: var(--c); stroke: var(--c-surface); stroke-width: 2; }
  .ref { stroke: var(--c-text-muted); stroke-width: 1.5; stroke-dasharray: 6 4; }
  .ref-label { font: 11px var(--font); fill: var(--c-text-muted); }
  .band { fill: var(--c-surface-2); }
  .pt { fill: var(--c); fill-opacity: 0.72; stroke: var(--c-surface); stroke-width: 1.5; }
  .pt.on { fill-opacity: 1; stroke: var(--c-text); }
  .plabel { font: 11px var(--font); fill: var(--c-text); paint-order: stroke; stroke: var(--c-surface); stroke-width: 3px; stroke-linejoin: round; }
  .atitle { font: 11.5px var(--font); fill: var(--c-text-muted); }
  .stip { transform: translate(-50%, -100%); }
  .sw.dot { border-radius: 50%; }
  .hit { fill: transparent; cursor: default; outline: none; }
  .hit:focus-visible { stroke: var(--c-primary); stroke-width: 1.5; }

  .tip {
    position: absolute; transform: translate(-50%, 0); pointer-events: none; z-index: 2;
    display: grid; gap: 2px; min-width: 160px; padding: var(--s-2) var(--s-3);
    background: var(--c-surface); color: var(--c-text); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
    box-shadow: var(--shadow); font-size: var(--fs-sm);
  }
  .horizontal .tip { transform: translate(8px, -50%); }
  .tip span { display: flex; align-items: center; gap: 6px; }
  .tip em { margin-left: auto; padding-left: var(--s-3); font-style: normal; font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .tip .sum { border-top: 1px solid var(--c-border); padding-top: 2px; }
  .legend { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: var(--s-2); font-size: var(--fs-sm); color: var(--c-text); }
  .sw { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 6px; vertical-align: middle; background: var(--c); }
  .sw.dash { height: 2px; width: 14px; }
  .caption { margin-top: var(--s-2); font-size: var(--fs-sm); color: var(--c-text-muted); }
</style>
