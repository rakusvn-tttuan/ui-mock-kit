<script lang="ts">
  // Rows of a source (filtered by FilterBar, same selection as DetailPanel). Opt-in view controls, state in
  // lib/datatable.ts: sort / sortBy = multi-column sort (header click, shift+click or the sort bar adds keys),
  // columns / hiddenCols = show / hide columns, remember = keep both in localStorage. Without them the markup is the
  // plain table it always was.
  import Card from '../ui/Card.svelte';
  import Value from '../ui/Value.svelte';
  import { useSource } from '../stores/page.ts';
  import {
    addSort, decodeView, describeSort, encodeView, flipSort, initialView, removeSort, shownCols, sortRows, toggleCol, toggleSort,
    type SortKey, type TableView,
  } from '../lib/datatable.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { source, title, cols, sort = false, sortBy, columns = false, hiddenCols, remember }: PropsOf<'DataTable'> = $props();

  const { visible, selected, select } = useSource(source);
  const uid = $props.id();

  const sortable = $derived(sort || !!sortBy?.length);
  const enhanced = $derived(sortable || columns || !!hiddenCols?.length);
  const defaults = () => initialView(cols, sortBy, hiddenCols);
  let view = $state<TableView>(defaults());
  const shown = $derived(shownCols(cols, view.hidden));
  const rows = $derived(sortable ? sortRows($visible, view.sort, cols) : $visible);
  const label = (key: string) => cols.find((c) => c.key === key)?.label ?? key;
  const rank = (key: string) => view.sort.findIndex((s) => s.key === key);
  const dirWord = (s: SortKey) => (s.dir === 'asc' ? 'tăng dần' : 'giảm dần');
  const addable = $derived(shown.filter((c) => rank(c.key) === -1));
  const status = $derived(view.sort.length ? `Sắp xếp: ${describeSort(view.sort, cols)}` : '');
  const setSort = (next: SortKey[]) => { view = { ...view, sort: next }; };

  // remember: read the stored view once in the browser, then write every change
  const storeKey = $derived(remember ? `mock-kit:table:${remember}` : '');
  let restored = false;
  $effect(() => {
    const enc = encodeView(view);
    if (!storeKey) return;
    try {
      if (!restored) {
        restored = true;
        const stored = decodeView(localStorage.getItem(storeKey), cols);
        if (stored && encodeView(stored) !== enc) view = stored;
        return;
      }
      localStorage.setItem(storeKey, enc);
    } catch { /* storage blocked: the view just is not kept */ }
  });

  // column picker
  let open = $state(false);
  let picker = $state<HTMLElement>();
  let pickBtn = $state<HTMLButtonElement>();
  const closeOutside = (e: MouseEvent) => { if (open && picker && !picker.contains(e.target as Node)) open = false; };
  const closeOnEsc = (e: KeyboardEvent) => { if (open && e.key === 'Escape') { open = false; pickBtn?.focus(); } };

  const onHeadKey = (e: KeyboardEvent, key: string) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.shiftKey) { e.preventDefault(); setSort(toggleSort(view.sort, key, true)); }
  };
</script>

<svelte:window onclick={closeOutside} onkeydown={closeOnEsc} />

{#if !enhanced}
<Card {title}>
  {#if $visible.length}
    <div class="scroll">
      <table>
        <thead><tr>{#each cols as c (c.key)}<th>{c.label}</th>{/each}</tr></thead>
        <tbody>
          {#each $visible as row, i (i)}
            <tr class:active={$selected === row} onclick={() => select(row)}>
              {#each cols as c (c.key)}<td><Value value={row[c.key]} as={c.format} /></td>{/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <p class="muted">Không có dữ liệu</p>
  {/if}
</Card>
{:else}
<Card {title}>
  {#if sortable || columns}
    <div class="tools">
      {#if sortable}
        <div class="sortbar" role="group" aria-label="Sắp xếp">
          <span class="lbl">Sắp xếp</span>
          {#each view.sort as s, i (s.key)}
            <span class="chip">
              <button type="button" onclick={() => setSort(flipSort(view.sort, s.key))} title="Đổi chiều"
                aria-label={`${view.sort.length > 1 ? `${i + 1}. ` : ''}${label(s.key)} ${dirWord(s)}; bấm để đổi chiều`}>
                {#if view.sort.length > 1}<b>{i + 1}</b>{/if}{label(s.key)}<span class="arrow" aria-hidden="true">{s.dir === 'asc' ? '▲' : '▼'}</span>
              </button>
              <button type="button" class="x" onclick={() => setSort(removeSort(view.sort, s.key))} title="Bỏ cột này" aria-label={`Bỏ sắp xếp theo ${label(s.key)}`}>×</button>
            </span>
          {:else}
            <span class="hint">bấm tiêu đề cột · Shift+bấm thêm cột</span>
          {/each}
          {#if addable.length}
            <select aria-label="Thêm cột sắp xếp"
              onchange={(e) => { const k = e.currentTarget.value; e.currentTarget.value = ''; if (k) setSort(addSort(view.sort, k)); }}>
              <option value="">{view.sort.length ? '+ cột phụ…' : '+ sắp xếp theo…'}</option>
              {#each addable as c (c.key)}<option value={c.key}>{c.label}</option>{/each}
            </select>
          {/if}
          {#if view.sort.length}<button type="button" class="plain" onclick={() => setSort([])}>Bỏ sắp xếp</button>{/if}
        </div>
      {/if}
      {#if columns}
        <div class="picker" bind:this={picker}>
          <button type="button" class="pick" bind:this={pickBtn} aria-expanded={open} aria-controls={`${uid}-cols`} onclick={() => (open = !open)}>
            Cột <span class="count">{shown.length}/{cols.length}</span><span class="arrow" aria-hidden="true">▾</span>
          </button>
          {#if open}
            <div class="menu" id={`${uid}-cols`} role="group" aria-label="Cột hiển thị">
              {#each cols as c (c.key)}
                {@const on = !view.hidden.includes(c.key)}
                <label>
                  <input type="checkbox" checked={on} disabled={on && shown.length === 1}
                    onchange={() => { view = { ...view, hidden: toggleCol(cols, view.hidden, c.key) }; }} />
                  {c.label}
                </label>
              {/each}
              <div class="menu-actions">
                <button type="button" class="plain" disabled={!view.hidden.length} onclick={() => { view = { ...view, hidden: [] }; }}>Hiện hết</button>
                <button type="button" class="plain" onclick={() => { view = { ...view, hidden: defaults().hidden }; }}>Mặc định</button>
              </div>
            </div>
          {/if}
        </div>
      {/if}
    </div>
    <p class="sr" aria-live="polite">{status}</p>
  {/if}
  {#if rows.length}
    <div class="scroll">
      <table>
        <thead>
          <tr>
            {#each shown as c (c.key)}
              {#if sortable}
                {@const r = rank(c.key)}
                {@const s = view.sort[r]}
                <th class:sorted={r !== -1} aria-sort={r === 0 ? (s.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <button type="button" class="th" onclick={(e) => setSort(toggleSort(view.sort, c.key, e.shiftKey))} onkeydown={(e) => onHeadKey(e, c.key)}
                    title="Bấm: sắp xếp theo cột này · Shift+bấm: thêm cột sắp xếp">
                    {c.label}<span class="ind" aria-hidden="true">{#if s}{s.dir === 'asc' ? '▲' : '▼'}{#if view.sort.length > 1}<sup>{r + 1}</sup>{/if}{:else}↕{/if}</span>
                    {#if s}<span class="sr">, sắp xếp {view.sort.length > 1 ? `thứ ${r + 1}, ` : ''}{dirWord(s)}</span>{/if}
                  </button>
                </th>
              {:else}
                <th>{c.label}</th>
              {/if}
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each rows as row, i (i)}
            <tr class:active={$selected === row} onclick={() => select(row)}>
              {#each shown as c (c.key)}<td><Value value={row[c.key]} as={c.format} /></td>{/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {:else}
    <p class="muted">Không có dữ liệu</p>
  {/if}
</Card>
{/if}

<style>
  .scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
  th { text-align: left; color: var(--c-text-muted); font-weight: 500; }
  th, td { padding: var(--s-2) var(--s-3); border-bottom: 1px solid var(--c-border); white-space: nowrap; }
  tbody tr { cursor: pointer; }
  tbody tr:hover, tr.active { background: var(--c-surface-2); }

  /* view controls (opt-in) */
  button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; }
  button:disabled { cursor: default; opacity: 0.5; }
  button:focus-visible, select:focus-visible, input:focus-visible { outline: 2px solid var(--c-primary); outline-offset: 1px; border-radius: var(--radius-sm); }
  .tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s-2); margin-bottom: var(--s-2); font-size: var(--fs-sm); }
  .sortbar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-1) var(--s-2); min-width: 0; }
  .lbl, .hint { color: var(--c-text-muted); }
  .chip { display: inline-flex; align-items: center; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface-2); }
  .chip > button { padding: 0 var(--s-2); line-height: 1.8; }
  .chip b { margin-right: var(--s-1); color: var(--c-primary); }
  .chip .x { border-left: 1px solid var(--c-border); color: var(--c-text-muted); }
  .arrow { margin-left: var(--s-1); color: var(--c-primary); font-size: 0.8em; }
  select { font: inherit; color: var(--c-text); background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm); padding: 0 var(--s-1); line-height: 1.8; }
  .plain { color: var(--c-primary); text-decoration: underline; text-underline-offset: 2px; }
  .picker { position: relative; margin-left: auto; }
  .pick { border: 1px solid var(--c-border); border-radius: var(--radius-sm); padding: 0 var(--s-2); line-height: 1.8; background: var(--c-surface); }
  .pick[aria-expanded='true'] { background: var(--c-surface-2); }
  .count { color: var(--c-text-muted); }
  .menu {
    position: absolute; right: 0; top: calc(100% + var(--s-1)); z-index: 20; min-width: 14em; max-height: 60vh; overflow: auto;
    display: grid; gap: var(--s-1); padding: var(--s-2) var(--s-3);
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm); box-shadow: var(--shadow);
  }
  .menu label { display: flex; align-items: center; gap: var(--s-2); white-space: nowrap; cursor: pointer; }
  .menu-actions { display: flex; justify-content: space-between; gap: var(--s-3); border-top: 1px solid var(--c-border); padding-top: var(--s-2); margin-top: var(--s-1); }
  .th { display: inline-flex; align-items: baseline; gap: var(--s-1); font-weight: inherit; text-align: left; }
  .th:hover { color: var(--c-text); }
  th.sorted { color: var(--c-text); }
  .ind { color: var(--c-primary); font-size: 0.8em; }
  .ind sup { font-size: 0.85em; margin-left: 1px; }
  th:not(.sorted) .ind { color: var(--c-text-muted); opacity: 0.5; }
  .sr { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; padding: 0; }
</style>
