<script lang="ts">
  // The one table of the kit. Without tools it is a plain static <table>; with tools it adds a search box,
  // sortable headers (Shift + click = secondary sort), per-column value filters and a column picker.
  // All logic lives in lib/tablekit; this component renders its state. Cells are drawn by the caller.
  import { tick, type Snippet } from 'svelte';
  import {
    ariaSort, clear, initial, isDirty, setFilter, sortMark, summary, toggleColumn, toggleSort, valuesOf, view,
    type SortValue, type Tool,
  } from '../lib/tablekit.ts';

  let {
    heads, texts, sortValues, tools = [], hide = [], compact = false, active = -1, cell, span, mono, onrow,
  }: {
    heads: { label: string; mono?: boolean }[];
    /** Plain text of every cell: what search and filters match, and what sorts unless sortValues is given. */
    texts: string[][];
    sortValues?: SortValue[][];
    tools?: Tool[];
    /** Labels of the columns hidden at first. */
    hide?: string[];
    /** Dense one-line rows (lists inside a card) instead of the roomier document table. */
    compact?: boolean;
    /** Index (in texts) of the highlighted row. */
    active?: number;
    cell: Snippet<[row: number, col: number]>;
    span?: (row: number, col: number) => number | undefined;
    mono?: (row: number, col: number) => boolean | undefined;
    onrow?: (row: number) => void;
  } = $props();

  const has = (tool: Tool) => tools.includes(tool);
  const enhanced = tools.length > 0;

  let tk = $state(initial(heads.flatMap((h, i) => (hide.includes(h.label) ? [i] : []))));
  const order = $derived(enhanced ? view(texts, tk, sortValues) : texts.map((_, i) => i));
  const shown = (col: number) => !tk.hidden.includes(col);

  type Pop = { kind: 'filter'; col: number } | { kind: 'columns' };
  let pop = $state<Pop | null>(null);
  let popEl = $state<HTMLElement>();
  let anchor: HTMLElement | null = null;
  let left = $state(0);
  let top = $state(0);
  let find = $state('');

  const options = $derived(pop?.kind === 'filter' ? valuesOf(texts, pop.col) : []);
  const matching = $derived(options.filter(([v]) => v.toLowerCase().includes(find.trim().toLowerCase())));
  const picked = (col: number, value: string) => !tk.filters[col] || tk.filters[col].includes(value);

  function closePop(refocus = false) {
    if (refocus) anchor?.focus();
    pop = null;
    anchor = null;
  }

  async function openPop(e: MouseEvent, next: Pop) {
    const btn = e.currentTarget as HTMLElement;
    if (anchor === btn) return closePop();
    anchor = btn;
    find = '';
    pop = next;
    await tick();
    if (!popEl) return;
    // Under the button, kept inside the viewport; above it when there is no room below.
    const r = btn.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = popEl;
    left = Math.max(8, Math.min(r.left, document.documentElement.clientWidth - w - 16));
    top = r.bottom + 4 + h > innerHeight - 8 && r.top - h - 4 > 8 ? r.top - h - 4 : r.bottom + 4;
    popEl.querySelector('input')?.focus();
  }

  function pick(col: number, values: string[], on: boolean) {
    const current = new Set(tk.filters[col] ?? options.map(([v]) => v));
    values.forEach((v) => (on ? current.add(v) : current.delete(v)));
    tk = setFilter(tk, col, [...current], options.length);
  }

  function outside(e: MouseEvent) {
    const t = e.target as globalThis.Node;
    if (pop && !popEl?.contains(t) && !anchor?.contains(t)) closePop();
  }
</script>

<svelte:document onmousedown={outside} onkeydown={(e) => pop && e.key === 'Escape' && closePop(true)} />
<svelte:window onresize={() => closePop()} />

<div class="grid" class:compact>
  {#if enhanced}
    <div class="bar" role="search">
      {#if has('search')}
        <input type="search" placeholder="Tìm trong bảng" aria-label="Tìm trong bảng" bind:value={tk.query} />
      {/if}
      {#if has('columns')}
        <button type="button" aria-haspopup="dialog" aria-expanded={pop?.kind === 'columns'} onclick={(e) => openPop(e, { kind: 'columns' })}>
          Cột hiển thị{tk.hidden.length ? ` (${tk.hidden.length} ẩn)` : ''}
        </button>
      {/if}
      <button type="button" disabled={!isDirty(tk)} onclick={() => { closePop(); tk = clear(tk); }}>Xoá lọc và sắp xếp</button>
      <span class="count" aria-live="polite">{summary(tk, order.length, texts.length)}</span>
    </div>
  {/if}

  <div class="scroll" class:tall={enhanced}>
    <table>
      <thead>
        <tr>
          {#each heads as h, c (c)}
            {#if shown(c)}
              <th aria-sort={has('sort') ? ariaSort(tk, c) : undefined}>
                {#if has('sort')}
                  <button type="button" class="sort" title="Bấm: sắp xếp theo cột này. Shift + bấm: thêm cột sắp xếp phụ" onclick={(e) => (tk = toggleSort(tk, c, e.shiftKey))}>
                    <span>{h.label}</span><span class="mark" aria-hidden="true">{sortMark(tk, c)}</span>
                  </button>
                {:else}
                  {h.label}
                {/if}
                {#if has('filter')}
                  <button
                    type="button" class="funnel" class:on={!!tk.filters[c]}
                    aria-haspopup="dialog" aria-expanded={pop?.kind === 'filter' && pop.col === c}
                    aria-label="Lọc cột {h.label}" title="Lọc cột {h.label}"
                    onclick={(e) => openPop(e, { kind: 'filter', col: c })}
                  ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 7v6l-4 2v-8z" /></svg></button>
                {/if}
              </th>
            {/if}
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each order as r (r)}
          <tr class:active={r === active} class:click={!!onrow} onclick={() => onrow?.(r)}>
            {#each texts[r] as _, c (c)}
              {#if shown(c)}
                <td colspan={span?.(r, c)} class:mono={mono?.(r, c) ?? heads[c]?.mono}>{@render cell(r, c)}</td>
              {/if}
            {/each}
          </tr>
        {:else}
          <tr><td class="none" colspan={heads.length}>Không có dòng nào khớp</td></tr>
        {/each}
      </tbody>
    </table>
  </div>

  {#if pop}
    <div class="pop" role="dialog" bind:this={popEl} style:left="{left}px" style:top="{top}px"
      aria-label={pop.kind === 'filter' ? `Lọc cột ${heads[pop.col].label}` : 'Chọn cột hiển thị'}>
      {#if pop.kind === 'filter'}
        {@const col = pop.col}
        <div class="pop-title">Lọc: {heads[col].label}</div>
        <input type="search" placeholder="Tìm trong danh sách giá trị" aria-label="Tìm giá trị" bind:value={find} />
        <div class="acts">
          <button type="button" onclick={() => pick(col, matching.map(([v]) => v), true)}>Chọn tất cả</button>
          <button type="button" onclick={() => pick(col, matching.map(([v]) => v), false)}>Bỏ chọn</button>
          <button type="button" onclick={() => { find = ''; tk = setFilter(tk, col, null); }}>Xoá lọc cột</button>
        </div>
        <div class="list">
          {#each matching as [value, count] (value)}
            <label>
              <input type="checkbox" checked={picked(col, value)} onchange={(e) => pick(col, [value], e.currentTarget.checked)} />
              <span>{value}</span><small>{count}</small>
            </label>
          {/each}
        </div>
      {:else}
        <div class="pop-title">Cột hiển thị</div>
        <div class="acts"><button type="button" onclick={() => (tk = { ...tk, hidden: [] })}>Hiện tất cả</button></div>
        <div class="list">
          {#each heads as h, c (c)}
            <label>
              <input type="checkbox" checked={shown(c)} onchange={() => (tk = toggleColumn(tk, c))} />
              <span>{h.label}</span>
            </label>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .grid { display: grid; gap: var(--s-2); min-width: 0; }

  .bar { display: flex; flex-wrap: wrap; gap: var(--s-2) var(--s-3); align-items: center; font-size: var(--fs-sm); }
  .bar input { width: min(280px, 100%); }
  input[type='search'] {
    font: inherit; font-size: var(--fs-sm); min-width: 0; padding: 5px 10px; color: var(--c-text);
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .bar button, .acts button {
    font: inherit; font-size: var(--fs-sm); padding: 4px 10px; cursor: pointer; color: var(--c-text);
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .bar button:hover:not(:disabled), .bar button[aria-expanded='true'], .acts button:hover { border-color: var(--c-primary); color: var(--c-primary); }
  .bar button:disabled { opacity: 0.5; cursor: default; }
  .count { color: var(--c-text-muted); }
  :focus-visible { outline: 2px solid var(--c-primary); outline-offset: 1px; }

  .scroll { overflow-x: auto; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface); }
  /* Long lists scroll inside the block with the header pinned, so the tools stay in reach. */
  .tall { max-height: min(78vh, 900px); overflow: auto; overscroll-behavior: contain; }
  .tall th { position: sticky; top: 0; z-index: 1; box-shadow: inset 0 -1px 0 var(--c-border); }
  table { width: 100%; border-collapse: collapse; font-size: 15px; }
  th, td { text-align: left; vertical-align: top; padding: 10px 14px; border-bottom: 1px solid var(--c-border); }
  tr:last-child td { border-bottom: 0; }
  th { background: var(--c-surface-2); font-size: var(--fs-sm); font-weight: 600; white-space: nowrap; }
  /* identifiers stay on one line in cells; the table scrolls horizontally instead */
  td :global(code) { white-space: nowrap; overflow-wrap: normal; }
  .mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .none { color: var(--c-text-muted); text-align: center; }
  .click { cursor: pointer; }
  .click:hover, .active { background: var(--c-surface-2); }

  .compact .scroll { border: 0; border-radius: 0; background: none; }
  .compact table { font-size: var(--fs-sm); }
  .compact th, .compact td { padding: var(--s-2) var(--s-3); white-space: nowrap; }
  .compact th { background: var(--c-surface); color: var(--c-text-muted); font-weight: 500; }

  .sort { appearance: none; border: 0; padding: 0; background: none; font: inherit; color: inherit; cursor: pointer; display: inline-flex; gap: var(--s-1); align-items: baseline; }
  .sort:hover { color: var(--c-primary); }
  .mark { font-size: 11px; color: var(--c-primary); font-variant-numeric: tabular-nums; }
  .funnel {
    appearance: none; width: 22px; height: 22px; margin-left: var(--s-1); padding: 0; vertical-align: middle; cursor: pointer;
    display: inline-flex; align-items: center; justify-content: center;
    color: var(--c-text-muted); background: none; border: 1px solid transparent; border-radius: var(--radius-sm); opacity: 0.65;
  }
  .funnel svg { width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linejoin: round; }
  .funnel:hover, .funnel[aria-expanded='true'] { opacity: 1; border-color: var(--c-border); background: var(--c-surface); }
  .funnel.on { opacity: 1; color: var(--c-primary-text); background: var(--c-primary); }
  .funnel.on svg { fill: currentColor; }

  .pop {
    position: fixed; z-index: 30; width: min(320px, calc(100vw - 32px)); max-height: min(70vh, 460px);
    display: flex; flex-direction: column; gap: var(--s-2); padding: var(--s-3); font-size: var(--fs-sm);
    color: var(--c-text); background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius);
    box-shadow: 0 10px 30px rgb(0 0 0 / 0.22);
  }
  .pop-title { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--c-text-muted); }
  .acts { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .list { display: grid; gap: 1px; min-height: 0; overflow: auto; overscroll-behavior: contain; }
  .list label { display: grid; grid-template-columns: 18px minmax(0, 1fr) auto; gap: var(--s-2); align-items: start; padding: 4px 6px; border-radius: var(--radius-sm); cursor: pointer; }
  .list label:hover { background: var(--c-surface-2); }
  .list input { margin: 5px 0 0; accent-color: var(--c-primary); }
  .list span { overflow-wrap: anywhere; }
  .list small { color: var(--c-text-muted); font-variant-numeric: tabular-nums; }
</style>
