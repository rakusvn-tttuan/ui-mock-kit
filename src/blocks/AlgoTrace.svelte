<script lang="ts">
  // Recorded algorithm states over cells (array / 2D table) or a node graph (trees, lists, graphs).
  // watch: step through or play; do: the learner clicks what each next frame expects (src/lib/algotrace.ts).
  import { onDestroy } from 'svelte';
  import Text from '../ui/Text.svelte';
  import { click, initDo, isFinished, pointersAt, resolveFrames, type DoState, type Key } from '../lib/algotrace.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let {
    title, task, view, mode = 'watch', cols, rowLabels, colLabels,
    nodes = [], edges = [], directed = false, width = 640, height = 300, frames,
  }: PropsOf<'AlgoTrace'> = $props();

  const all = resolveFrames(frames, edges);
  const doing = mode === 'do';
  const last = all.length - 1;

  let at = $state(0);
  let playing = $state(false);
  let ds = $state<DoState>(initDo());
  let timer: ReturnType<typeof setInterval> | undefined;

  const idx = $derived(doing ? ds.at : at);
  const frame = $derived(all[idx]);
  const finished = $derived(doing && isFinished(ds, frames));
  const ptrs = $derived(pointersAt(frame.pointers));
  const nextHint = $derived(doing && !finished ? frames[ds.at + 1]?.hint : undefined);

  // Array view: values as cells, laid out in rows of `cols`.
  const cells = $derived(Array.isArray(frame.values) ? frame.values : []);
  const perRow = $derived(cols ?? Math.max(1, cells.length));
  const rows = $derived(Array.from({ length: Math.ceil(cells.length / perRow) }, (_, r) => cells.slice(r * perRow, (r + 1) * perRow).map((v, c) => ({ v, i: r * perRow + c }))));
  const nodeValue = (id: string) => (!Array.isArray(frame.values) ? frame.values[id] : undefined);

  function stop() {
    playing = false;
    clearInterval(timer);
  }
  function togglePlay() {
    if (playing) return stop();
    if (at >= last) at = 0;
    playing = true;
    timer = setInterval(() => {
      if (at >= last) stop();
      else at++;
    }, 1200);
  }
  onDestroy(stop);

  function pick(key: Key) {
    if (!doing || finished) return;
    ds = click(ds, frames, key);
  }
  function reset() {
    stop();
    at = 0;
    ds = initDo();
  }

  const byId = new Map(nodes.map((n) => [n.id, n]));
  const onPath = (a: string, b: string) => (frame.path ?? []).some(([x, y]) => (x === a && y === b) || (!directed && x === b && y === a));
  // Edge ends stop at the node circle so arrowheads stay visible.
  const R = 20;
  function seg(a: string, b: string) {
    const p = byId.get(a)!;
    const q = byId.get(b)!;
    const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const k = (R + (directed ? 4 : 0)) / d;
    return { x1: p.x + (q.x - p.x) * (R / d), y1: p.y + (q.y - p.y) * (R / d), x2: q.x - (q.x - p.x) * k, y2: q.y - (q.y - p.y) * k };
  }
</script>

<section>
  {#if title}<b class="title">{title}</b>{/if}
  {#if task}<Text tag="p" text={task} />{/if}

  <div class="stage" class:clickable={doing && !finished}>
    {#if view === 'array'}
      <div class="scroll">
        <table class="cells">
          {#if !cols || cols === cells.length || colLabels}
            <thead><tr>
              {#if rowLabels}<th></th>{/if}
              {#each rows[0] ?? [] as cell, c (c)}<th>{colLabels?.[c] ?? cell.i}</th>{/each}
            </tr></thead>
          {/if}
          <tbody>
            {#each rows as row, r (r)}
              <tr>
                {#if rowLabels}<th class="rl">{rowLabels[r] ?? ''}</th>{/if}
                {#each row as cell (cell.i)}
                  <td>
                    <button
                      class="cell {frame.marks?.[cell.i] ?? ''}"
                      class:wrong={doing && ds.wrong !== null && String(ds.wrong) === String(cell.i)}
                      disabled={!doing || finished}
                      onclick={() => pick(cell.i)}
                    >{cell.v}</button>
                    {#if ptrs[cell.i]}<span class="ptr">{ptrs[cell.i].join(' ')}</span>{/if}
                  </td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else}
      <svg viewBox={`0 0 ${width} ${height}`} {width} style={`min-width: ${Math.min(width, 520)}px`} role="img" aria-label={title ?? 'graph'}>
        {#if directed}
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" class="arrowhead" />
            </marker>
          </defs>
        {/if}
        {#each frame.edges as [a, b], i (i)}
          {@const s = seg(a, b)}
          <line {...s} class="edge" class:on={onPath(a, b)} marker-end={directed ? 'url(#arrow)' : undefined} />
        {/each}
        {#each nodes as n (n.id)}
          {@const v = nodeValue(n.id)}
          <g
            class="node {frame.marks?.[n.id] ?? ''}"
            class:wrong={doing && ds.wrong !== null && String(ds.wrong) === n.id}
            role="button"
            tabindex={doing && !finished ? 0 : -1}
            onclick={() => pick(n.id)}
            onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && pick(n.id)}
          >
            <circle cx={n.x} cy={n.y} r={R} />
            <!-- A node with a fixed label shows its value under it; without one, the value is the label (heaps, call trees). -->
            <text x={n.x} y={n.y + 5} class="label">{n.label ?? v ?? n.id}</text>
            {#if n.label && v !== undefined && v !== ''}<text x={n.x} y={n.y + R + 16} class="value">{v}</text>{/if}
            {#if ptrs[n.id]}<text x={n.x} y={n.y - R - 8} class="ptrs">{ptrs[n.id].join(' ')}</text>{/if}
          </g>
        {/each}
      </svg>
    {/if}
  </div>

  <div class="note">
    <span class="step">{doing ? `Bước ${ds.at}/${last}` : `Bước ${at + 1}/${all.length}`}</span>
    <Text text={frame.note} />
  </div>
  {#if frame.vars && Object.keys(frame.vars).length}
    <div class="vars">{#each Object.entries(frame.vars) as [k, v] (k)}<span><b>{k}</b> = {v}</span>{/each}</div>
  {/if}

  <div class="controls">
    {#if doing}
      {#if finished}
        <p class="verdict ok">Đạt: làm đúng {last} bước{ds.mistakes ? `, bấm sai ${ds.mistakes} lần` : ', không bấm sai lần nào'}.</p>
      {:else if ds.wrong !== null}
        <p class="verdict">Chưa đúng ({ds.mistakes} lần sai).{#if nextHint}{" "}<Text text={`Gợi ý: ${nextHint}`} />{/if}</p>
      {:else}
        <p class="muted">Bấm vào {view === 'array' ? 'ô' : 'nút'} mà thuật toán xử lý ở bước tiếp theo.</p>
      {/if}
      <button onclick={reset}>Làm lại</button>
    {:else}
      <button disabled={at === 0} onclick={() => { stop(); at = 0; }} title="Về đầu">⏮</button>
      <button disabled={at === 0} onclick={() => { stop(); at--; }} title="Bước trước">◀</button>
      <button class="primary" onclick={togglePlay}>{playing ? '⏸ Dừng' : '▶ Chạy'}</button>
      <button disabled={at === last} onclick={() => { stop(); at++; }} title="Bước sau">▶|</button>
      <input type="range" min="0" max={last} value={at} oninput={(e) => { stop(); at = Number(e.currentTarget.value); }} aria-label="Chọn bước" />
    {/if}
  </div>
</section>

<style>
  section { display: grid; gap: var(--s-3); padding: var(--s-4); background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius); min-width: 0; }
  .title { font-size: var(--fs-lg); }
  /* Graphs keep a readable minimum width and scroll sideways on phones. */
  .stage { min-width: 0; overflow-x: auto; }
  .scroll { overflow-x: auto; padding-bottom: 18px; }
  .cells { border-collapse: separate; border-spacing: 4px; }
  .cells th { font: 12px var(--font-mono); color: var(--c-text-muted); font-weight: 400; text-align: center; }
  .cells th.rl { text-align: right; padding-right: 6px; white-space: nowrap; }
  td { position: relative; padding: 0; text-align: center; }
  .cell {
    min-width: 40px; height: 40px; padding: 0 6px; font: 600 15px var(--font-mono); color: var(--c-text);
    background: var(--c-surface-2); border: 2px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .clickable .cell { cursor: pointer; }
  .clickable .cell:hover { border-color: var(--c-primary); }
  .cell:disabled { cursor: default; opacity: 1; }
  .ptr { position: absolute; left: 50%; transform: translateX(-50%); top: 100%; font: 600 11px var(--font-mono); color: var(--c-primary); white-space: nowrap; }

  /* states shared by cells and nodes */
  .current { --fill: var(--c-info-bg); --line: var(--c-info); }
  .compare { --fill: var(--c-warn-bg); --line: var(--c-warn); }
  .done { --fill: var(--c-success-bg); --line: var(--c-success); }
  .found { --fill: var(--c-success); --line: var(--c-success); --ink: var(--c-primary-text); }
  .visited { --fill: var(--c-success-bg); --line: var(--c-success); }
  .frontier { --fill: var(--c-warn-bg); --line: var(--c-warn); --dash: 4 3; }
  .removed { --fill: var(--c-danger-bg); --line: var(--c-danger); --fade: 0.55; }
  .cell.current, .cell.compare, .cell.done, .cell.found, .cell.visited, .cell.frontier, .cell.removed {
    background: var(--fill); border-color: var(--line); color: var(--ink, var(--c-text)); opacity: var(--fade, 1);
  }
  .cell.frontier { border-style: dashed; }
  .cell.wrong { outline: 3px solid var(--c-danger); outline-offset: 1px; }
  .node.wrong circle { stroke: var(--c-danger); stroke-width: 4; }

  svg { max-width: 100%; height: auto; display: block; }
  .edge { stroke: var(--c-border); stroke-width: 2; }
  .edge.on { stroke: var(--c-primary); stroke-width: 3.5; }
  .arrowhead { fill: var(--c-text-muted); }
  .node circle { fill: var(--fill, var(--c-surface-2)); stroke: var(--line, var(--c-border)); stroke-width: 2; stroke-dasharray: var(--dash, none); opacity: var(--fade, 1); }
  .node .label { text-anchor: middle; font: 600 14px var(--font-mono); fill: var(--ink, var(--c-text)); pointer-events: none; }
  .node .value { text-anchor: middle; font: 12px var(--font-mono); fill: var(--c-text-muted); }
  .node .ptrs { text-anchor: middle; font: 600 11px var(--font-mono); fill: var(--c-primary); }
  .clickable .node { cursor: pointer; }
  .clickable .node:hover circle { stroke: var(--c-primary); }
  .node:focus-visible circle { stroke: var(--c-primary); stroke-width: 3; }
  .node:focus { outline: none; }

  .note { display: flex; gap: var(--s-2); align-items: baseline; padding: var(--s-2) var(--s-3); background: var(--c-surface-2); border-radius: var(--radius-sm); }
  .step { font: 600 12px var(--font-mono); color: var(--c-text-muted); white-space: nowrap; }
  .vars { display: flex; flex-wrap: wrap; gap: 6px 14px; font: 13px var(--font-mono); }
  .controls { display: flex; flex-wrap: wrap; gap: var(--s-2); align-items: center; }
  .controls button {
    font: inherit; font-size: var(--fs-sm); padding: 5px 12px; cursor: pointer; color: var(--c-text);
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .controls button.primary { background: var(--c-primary); border-color: var(--c-primary); color: var(--c-primary-text); }
  .controls button:disabled { opacity: 0.45; cursor: default; }
  .controls input { flex: 1; min-width: 120px; }
  .muted { color: var(--c-text-muted); font-size: var(--fs-sm); }
  .verdict { flex: 1; padding: 6px 10px; border-radius: var(--radius-sm); background: var(--c-danger-bg); color: var(--c-danger); font-weight: 600; }
  .verdict.ok { background: var(--c-success-bg); color: var(--c-success); }
</style>
