<script lang="ts">
  // Rows of a source (filtered by FilterBar, same selection as DetailPanel). Opt-in view controls, state in
  // lib/datatable.ts: sort / sortBy = multi-column sort (header click, shift+click or the sort bar adds keys),
  // columns / hiddenCols = show / hide columns, resizable = drag a header's right edge to set a column width (double-click:
  // back to automatic; long text truncates with a tooltip, or wraps with wrap), remember = keep all of it in localStorage.
  // pageSize = draw one page of the sorted, filtered rows (pager below); refresh = re-read a persisted source every n s.
  // Rows are keyed by object identity, so a poll that only prepends rows moves the old <tr>s instead of redrawing them.
  // actions = a create button above the table and per-row buttons (last column "Thao tác") opening a Dialog with a form
  // (FormBody, prefilled from the row) or a confirm; submit = page.addRow to the action source, then re-read the table
  // source; a refusal stays in the dialog (lib/rowactions.ts).
  // Without them the markup is the plain table it always was.
  import Card from '../ui/Card.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import FormBody from './FormBody.svelte';
  import { actionPayload, actionsFor, confirmText, dialogTitle, type RowAction } from '../lib/rowactions.ts';
  import Value from '../ui/Value.svelte';
  import { format } from '../lib/format.ts';
  import { usePage } from '../stores/page.ts';
  import {
    COL_MAX, COL_MIN, addSort, decodeView, pageOf, rowKeys, describeSort, encodeView, flipSort, freezeWidths, initialView, removeSort, resetWidth, setWidth,
    shownCols, sortRows, toggleCol, toggleSort,
    type SortKey, type TableView,
  } from '../lib/datatable.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { source, title, cols, sort = false, sortBy, columns = false, hiddenCols, remember, resizable = false, wrap = false, pageSize, refresh, actions }: PropsOf<'DataTable'> = $props();

  const pageState = usePage();
  const src = pageState.sources[source];
  if (!src) throw new Error(`Unknown source "${source}"`);
  const { visible, selected, select, query, filters } = src;
  $effect(() => { if (!refresh) return; return pageState.poll(source, refresh); });
  const uid = $props.id();

  const sortable = $derived(sort || !!sortBy?.length);
  const enhanced = $derived(sortable || columns || resizable || !!pageSize || !!hiddenCols?.length || !!actions);
  const rowActions = $derived((actions?.row ?? []) as RowAction[]);

  // action dialog: create (no row) or one row action on the clicked row
  let dlg = $state<{ action: RowAction; row?: Record<string, unknown> } | null>(null);
  async function runAction(action: RowAction, row: Record<string, unknown> | undefined, values: Record<string, string>) {
    const payload = actionPayload(action.fields, values, row);
    const r = await pageState.addRow(action.source, payload, { replace: row && action.source === source ? row : undefined });
    if (!r.ok) return r.error;
    dlg = null;
    if (r.saved) await pageState.reload(source);
    return null;
  }
  const defaults = () => initialView(cols, sortBy, hiddenCols);
  let view = $state<TableView>(defaults());
  const shown = $derived(shownCols(cols, view.hidden));
  const rows = $derived(sortable ? sortRows($visible, view.sort, cols) : $visible);

  // paging: pg is kept inside the page count by pageOf; a new search, filter or sort goes back to page 1 (new rows
  // from a poll do not, so a reader on page 3 stays there)
  let pg = $state(0);
  $effect(() => { void $query; void $filters; void view.sort; pg = 0; });
  const paged = $derived(pageSize ? pageOf(rows, pg, pageSize) : null);
  const ids = new WeakMap<object, number>();
  const seq = { n: 0 };
  const items = $derived.by(() => {
    const list = paged ? paged.rows : rows;
    const keys = rowKeys(list, ids, seq);
    return list.map((row, i) => ({ row, k: keys[i] }));
  });
  const n = (v: number) => v.toLocaleString('vi-VN');
  const label = (key: string) => cols.find((c) => c.key === key)?.label ?? key;
  const rank = (key: string) => view.sort.findIndex((s) => s.key === key);
  const dirWord = (s: SortKey) => (s.dir === 'asc' ? 'tăng dần' : 'giảm dần');
  const addable = $derived(shown.filter((c) => rank(c.key) === -1));
  const status = $derived(view.sort.length ? `Sắp xếp: ${describeSort(view.sort, cols)}` : '');
  const setSort = (next: SortKey[]) => { view = { ...view, sort: next }; };

  // column widths (resizable): once a width is set the table switches to a fixed layout; every shown column is frozen
  // at its measured width when a drag starts (but the last one, which takes up the rest of the card, unless it is the one
  // dragged), so only the dragged column moves; columns without a width share what is left
  const sized = $derived(resizable && shown.some((c) => view.widths[c.key] != null));
  const tableWidth = $derived(sized ? `max(100%, ${shown.reduce((t, c) => t + (view.widths[c.key] ?? 120), rowActions.length ? 140 : 0)}px)` : undefined);
  let thead = $state<HTMLElement>();
  let rz: { key: string; x: number; w: number; pid: number } | null = null;
  const freeze = (key: string) => {
    const ths = thead ? [...thead.querySelectorAll<HTMLElement>(':scope > tr > th')] : [];
    const last = shown[shown.length - 1]?.key;
    const measured = Object.fromEntries(shown.map((c, i) => [c.key, c.key === last && key !== last ? 0 : ths[i]?.getBoundingClientRect().width ?? 0]));
    view = { ...view, widths: freezeWidths(view.widths, measured) };
  };
  const setW = (key: string, px: number) => { view = { ...view, widths: setWidth(view.widths, key, px) }; };
  const resetW = (key?: string) => { view = { ...view, widths: resetWidth(view.widths, key) }; };
  function rzDown(e: PointerEvent, key: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    freeze(key);
    rz = { key, x: e.clientX, w: view.widths[key], pid: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function rzMove(e: PointerEvent) { if (rz && e.pointerId === rz.pid) setW(rz.key, rz.w + e.clientX - rz.x); }
  function rzUp(e: PointerEvent) { if (rz && e.pointerId === rz.pid) rz = null; }
  function rzKey(e: KeyboardEvent, key: string) {
    const step = e.shiftKey ? 64 : 16;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      if (view.widths[key] == null) freeze(key);
      setW(key, view.widths[key] + (e.key === 'ArrowLeft' ? -step : step));
    } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); resetW(key); }
  }
  /** Tooltip for cells that may be cut off (resizable tables). */
  const tip = (v: unknown, as?: string) => { if (as === 'code') return undefined; const t = format(v, as === 'money' || as === 'date' ? as : 'text'); return t.length > 16 ? t : undefined; };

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
          {#each items as { row, k } (k)}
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
  {#if sortable || columns || sized || actions?.create}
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
      <div class="end">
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
              {#if resizable}
                <div class="menu-actions">
                  <button type="button" class="plain" disabled={!Object.keys(view.widths).length} onclick={() => resetW()}>Độ rộng mặc định</button>
                </div>
              {/if}
            </div>
          {/if}
        </div>
      {:else if sized}
        <button type="button" class="plain reset-w" onclick={() => resetW()}>Độ rộng mặc định</button>
      {/if}
      {#if actions?.create}
        {@const create = actions.create as RowAction}
        <button type="button" class="create" onclick={() => (dlg = { action: create })}>+ {create.label}</button>
      {/if}
      </div>
    </div>
    <p class="sr" aria-live="polite">{status}</p>
  {/if}
  {#snippet handle(c: { key: string; label: string })}
    {#if resizable}
      <!-- a focusable separator with a value is the ARIA window-splitter pattern (an interactive widget) -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <span class="rz" role="separator" aria-orientation="vertical" tabindex="0" aria-label={`Độ rộng cột ${c.label}`}
        aria-valuenow={view.widths[c.key]} aria-valuemin={COL_MIN} aria-valuemax={COL_MAX}
        title="Kéo để đổi độ rộng · bấm đúp: về mặc định"
        onpointerdown={(e) => rzDown(e, c.key)} onpointermove={rzMove} onpointerup={rzUp} onpointercancel={rzUp}
        ondblclick={(e) => { e.stopPropagation(); resetW(c.key); }} onclick={(e) => e.stopPropagation()} onkeydown={(e) => rzKey(e, c.key)}></span>
    {/if}
  {/snippet}
  {#if rows.length}
    <div class="scroll">
      <table class:sized class:resizable class:wrap style:width={tableWidth}>
        {#if sized}
          <colgroup>{#each shown as c (c.key)}<col style:width={view.widths[c.key] != null ? `${view.widths[c.key]}px` : undefined} />{/each}{#if rowActions.length}<col />{/if}</colgroup>
        {/if}
        <thead bind:this={thead}>
          <tr>
            {#each shown as c (c.key)}
              {#if sortable}
                {@const r = rank(c.key)}
                {@const s = view.sort[r]}
                <th class:sorted={r !== -1} aria-sort={r === 0 ? (s.dir === 'asc' ? 'ascending' : 'descending') : undefined} title={resizable ? c.label : undefined}>
                  <button type="button" class="th" onclick={(e) => setSort(toggleSort(view.sort, c.key, e.shiftKey))} onkeydown={(e) => onHeadKey(e, c.key)}
                    title="Bấm: sắp xếp theo cột này · Shift+bấm: thêm cột sắp xếp">
                    {c.label}<span class="ind" aria-hidden="true">{#if s}{s.dir === 'asc' ? '▲' : '▼'}{#if view.sort.length > 1}<sup>{r + 1}</sup>{/if}{:else}↕{/if}</span>
                    {#if s}<span class="sr">, sắp xếp {view.sort.length > 1 ? `thứ ${r + 1}, ` : ''}{dirWord(s)}</span>{/if}
                  </button>
                  {@render handle(c)}
                </th>
              {:else}
                <th title={resizable ? c.label : undefined}><span class="thl">{c.label}</span>{@render handle(c)}</th>
              {/if}
            {/each}
            {#if rowActions.length}<th class="act">Thao tác</th>{/if}
          </tr>
        </thead>
        <tbody>
          {#each items as { row, k } (k)}
            <tr class:active={$selected === row} onclick={() => select(row)}>
              {#each shown as c (c.key)}
                {#if resizable}<td><div class="cell" title={tip(row[c.key], c.format)}><Value value={row[c.key]} as={c.format} /></div></td>
                {:else}<td><Value value={row[c.key]} as={c.format} /></td>{/if}
              {/each}
              {#if rowActions.length}
                <td class="act">
                  {#each actionsFor(row, rowActions) as a (a)}
                    <button type="button" class="abtn" class:danger={a.tone === 'danger'} onclick={() => (dlg = { action: a, row })}
                      aria-label={`${a.label}: ${String(row[cols[0].key] ?? '')}`}>{a.label}</button>
                  {/each}
                </td>
              {/if}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
    {#if paged && paged.pages > 1}
      <nav class="pager" aria-label="Phân trang {title ?? ''}">
        <button type="button" onclick={() => (pg = 0)} disabled={paged.page === 0} aria-label="Trang đầu">«</button>
        <button type="button" onclick={() => (pg = paged.page - 1)} disabled={paged.page === 0} aria-label="Trang trước">‹</button>
        <span class="pinfo" aria-live="polite">Trang <b>{paged.page + 1}</b> / {n(paged.pages)} · dòng {n(paged.from)}–{n(paged.to)} / {n(rows.length)}</span>
        <button type="button" onclick={() => (pg = paged.page + 1)} disabled={paged.page >= paged.pages - 1} aria-label="Trang sau">›</button>
        <button type="button" onclick={() => (pg = paged.pages - 1)} disabled={paged.page >= paged.pages - 1} aria-label="Trang cuối">»</button>
      </nav>
    {:else if paged}
      <p class="pager pinfo">{n(rows.length)} dòng</p>
    {/if}
  {:else}
    <p class="muted">Không có dữ liệu</p>
  {/if}
</Card>
{/if}

{#if dlg}
  {@const { action, row } = dlg}
  <Dialog title={dialogTitle(action, row)} onclose={() => (dlg = null)}>
    <FormBody fields={action.fields ?? []} {row} submit={action.submit ?? action.label} confirm={confirmText(action, row)} tone={action.tone}
      oncancel={() => (dlg = null)} onsubmit={(values) => runAction(action, row, values)} />
  </Dialog>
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
  .pager { display: flex; align-items: center; justify-content: flex-end; gap: var(--s-1); margin-top: var(--s-2); font-size: var(--fs-sm); }
  .pager button { min-width: 2em; line-height: 1.8; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface); }
  .pager button:not(:disabled):hover { background: var(--c-surface-2); }
  .pinfo { color: var(--c-text-muted); padding: 0 var(--s-2); font-variant-numeric: tabular-nums; }
  .pinfo b { color: var(--c-text); font-weight: 600; }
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
  /* column resize (opt-in): automatic widths cap long text at 28em; set widths = fixed layout, text cut with a tooltip */
  .resizable th { position: relative; padding-right: var(--s-4); }
  .resizable .cell { max-width: 28em; overflow: hidden; text-overflow: ellipsis; }
  .resizable.wrap .cell { white-space: normal; overflow-wrap: anywhere; }
  .resizable.wrap td { white-space: normal; vertical-align: top; }
  /* format "code" in a cell: a smaller block that scrolls (the full value is in DetailPanel) */
  td :global(.mk-code) { max-height: 8em; min-width: 16em; max-width: 40em; padding: var(--s-1) var(--s-2); font-size: 0.92em; }
  .sized { table-layout: fixed; }
  .sized th { overflow: hidden; text-overflow: ellipsis; }
  .sized .cell { max-width: none; }
  .sized .th { max-width: 100%; overflow: hidden; }
  .thl { display: block; overflow: hidden; text-overflow: ellipsis; }
  .rz {
    position: absolute; top: 0; right: -4px; bottom: 0; width: 9px; z-index: 1; cursor: col-resize; touch-action: none;
  }
  .rz::after { content: ''; position: absolute; top: 20%; bottom: 20%; left: 4px; width: 1px; background: var(--c-border); }
  .rz:hover::after, .rz:focus-visible::after, .rz:active::after { top: 0; bottom: 0; left: 3px; width: 3px; background: var(--c-primary); }
  .rz:focus-visible { outline: none; }
  th:last-child .rz { right: 0; }
  .reset-w { margin-left: auto; }
  .end { display: flex; align-items: center; gap: var(--s-2); margin-left: auto; }
  .end .picker { margin-left: 0; }
  .create {
    border: 1px solid var(--c-primary); border-radius: var(--radius-sm); padding: 0 var(--s-3); line-height: 1.9;
    background: var(--c-primary); color: var(--c-primary-text); font-weight: 500;
  }
  .create:hover { filter: brightness(1.08); }
  /* row actions (last column) */
  th.act, td.act { width: 1%; text-align: right; }
  td.act { white-space: nowrap; }
  .abtn {
    font-size: var(--fs-sm); line-height: 1.7; padding: 0 var(--s-2); margin-left: var(--s-1);
    border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface); color: var(--c-text);
  }
  .abtn:hover { background: var(--c-surface-2); border-color: var(--c-primary); }
  .abtn.danger { color: var(--c-danger); }
  .abtn.danger:hover { background: var(--c-danger-bg); border-color: var(--c-danger); }
  .sr { position: absolute; width: 1px; height: 1px; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; padding: 0; }
</style>
