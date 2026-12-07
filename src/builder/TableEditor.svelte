<script lang="ts">
  // Grid editor for the Table block: edit headers and cells in place, add / move / remove rows and columns,
  // cell options (tone, badge, mono, merge across columns), paste from a spreadsheet (TSV).
  import {
    addCol, addRow, cellOpts, cellText, colLabel, colMono, fromTsv, makeCell, makeCol, moveCol, moveRow, removeCol, removeRow,
    rowWidth, setCell, setCol, spanOf, toTsv, type Cell, type TableProps, type Tone,
  } from './table.ts';

  let { value, onchange }: { value: TableProps; onchange: (next: TableProps, merge?: string) => void } = $props();

  const cols = $derived(Array.isArray(value.cols) ? value.cols : []);
  const rows = $derived(Array.isArray(value.rows) ? value.rows : []);
  const t = $derived<TableProps>({ cols, rows });
  let sel = $state<{ r: number; i: number } | null>(null);
  let big = $state(false);
  let paste = $state<string | null>(null);
  const TONES: Tone[] = ['danger', 'warn', 'success', 'info', 'neutral'];

  const selCell = $derived(sel ? rows[sel.r]?.[sel.i] : undefined);
  const opts = $derived(cellOpts(selCell));

  function edit(r: number, i: number, text: string) { onchange(setCell(t, r, i, makeCell(text, cellOpts(rows[r]?.[i]))), `cell:${r}:${i}`); }
  function setOpt(patch: Partial<ReturnType<typeof cellOpts>>) {
    if (!sel) return;
    onchange(setCell(t, sel.r, sel.i, makeCell(cellText(selCell), { ...opts, ...patch })));
  }
  function applyPaste() {
    const next = paste ? fromTsv(paste) : null;
    if (!next) return;
    onchange(next);
    paste = null;
    sel = null;
  }
</script>

<div class="te" class:big>
  <div class="bar">
    <b>Bảng</b> <span class="muted">{cols.length} cột × {rows.length} hàng</span>
    <span class="grow"></span>
    <button onclick={() => onchange(addRow(t))}>+ Hàng</button>
    <button onclick={() => onchange(addCol(t))}>+ Cột</button>
    <button onclick={() => (paste = paste === null ? toTsv(t) : null)} title="Dán / chép dạng bảng tính (cột cách nhau bằng Tab)">⇅ TSV</button>
    <button onclick={() => (big = !big)} title={big ? 'Thu nhỏ' : 'Mở lớn để sửa'}>{big ? '⤡' : '⤢'}</button>
  </div>

  {#if paste !== null}
    <div class="paste">
      <textarea rows="6" bind:value={paste} placeholder="Dán từ Excel / Google Sheets: dòng đầu = tên cột"></textarea>
      <div class="row">
        <span class="muted">Thay cả bảng (chỉ lấy chữ; tone / badge mất).</span>
        <button onclick={() => (paste = null)}>Huỷ</button>
        <button class="primary" onclick={applyPaste} disabled={!fromTsv(paste ?? '')}>Thay bảng</button>
      </div>
    </div>
  {/if}

  <div class="scroll">
    <table>
      <thead>
        <tr>
          <th class="corner"></th>
          {#each cols as col, j (j)}
            <th>
              <input class="head" class:mono={colMono(col)} value={colLabel(col)} aria-label="Tên cột {j + 1}"
                oninput={(e) => onchange(setCol(t, j, makeCol(e.currentTarget.value, colMono(col))), `col:${j}`)} />
              <div class="tools">
                <button onclick={() => onchange(moveCol(t, j, -1))} disabled={j === 0} title="Sang trái">◀</button>
                <button onclick={() => onchange(moveCol(t, j, 1))} disabled={j === cols.length - 1} title="Sang phải">▶</button>
                <button class:on={colMono(col)} onclick={() => onchange(setCol(t, j, makeCol(colLabel(col), !colMono(col))))} title="Chữ đơn cách cho cả cột">M</button>
                <button onclick={() => onchange(addCol(t, j + 1))} title="Chèn cột bên phải">+</button>
                <button class="danger" onclick={() => onchange(removeCol(t, j))} disabled={cols.length <= 1} title="Xoá cột">✕</button>
              </div>
            </th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each rows as row, r (r)}
          <tr>
            <th class="rowtools">
              <span class="n">{r + 1}</span>
              <button onclick={() => onchange(moveRow(t, r, -1))} disabled={r === 0} title="Lên">↑</button>
              <button onclick={() => onchange(moveRow(t, r, 1))} disabled={r === rows.length - 1} title="Xuống">↓</button>
              <button onclick={() => onchange(addRow(t, r + 1))} title="Chèn hàng dưới">+</button>
              <button class="danger" onclick={() => { onchange(removeRow(t, r)); sel = null; }} title="Xoá hàng">✕</button>
            </th>
            {#each row as cell, i (i)}
              {@const o = cellOpts(cell)}
              <td colspan={spanOf(cell)} class:sel={sel?.r === r && sel?.i === i}>
                <input value={cellText(cell)} class:mono={o.mono || colMono(cols[i] ?? '')} class:badge={o.badge} data-tone={o.tone}
                  aria-label="Ô {r + 1}:{i + 1}" onfocus={() => (sel = { r, i })} oninput={(e) => edit(r, i, e.currentTarget.value)} />
              </td>
            {/each}
            {#if rowWidth(row) < cols.length}
              <td colspan={cols.length - rowWidth(row)} class="missing">
                <button onclick={() => { onchange(setCell(t, r, row.length, '')); sel = { r, i: row.length }; }} title="Thêm ô">+ ô</button>
              </td>
            {/if}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  {#if sel && selCell !== undefined}
    <div class="cellopts">
      <span class="muted">Ô {sel.r + 1}:{sel.i + 1}</span>
      <label>Tone
        <select value={opts.tone ?? ''} onchange={(e) => setOpt({ tone: (e.currentTarget.value || undefined) as Tone | undefined })}>
          <option value="">—</option>
          {#each TONES as tone (tone)}<option value={tone}>{tone}</option>{/each}
        </select>
      </label>
      <label><input type="checkbox" checked={!!opts.badge} onchange={(e) => setOpt({ badge: e.currentTarget.checked })} /> badge</label>
      <label><input type="checkbox" checked={!!opts.mono} onchange={(e) => setOpt({ mono: e.currentTarget.checked })} /> mono</label>
      <label>Gộp cột
        <input type="number" min="1" max={cols.length} value={spanOf(selCell)} style:width="4em"
          onchange={(e) => setOpt({ span: Math.max(1, Number(e.currentTarget.value) || 1) })} />
      </label>
      <button class="danger" onclick={() => { if (!sel) return; const r = sel.r; onchange({ ...t, rows: rows.map((row, k) => (k === r ? row.filter((_, x) => x !== sel!.i) : row)) as Cell[][] }); sel = null; }} title="Xoá ô (các ô sau dịch trái)">Xoá ô</button>
    </div>
  {/if}
</div>

<style>
  .te { display: grid; gap: var(--s-2); min-width: 0; }
  .te.big {
    position: fixed; inset: 6vh 4vw; z-index: 30; padding: var(--s-4); align-content: start; overflow: auto;
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius); box-shadow: var(--shadow);
  }
  .bar, .row, .cellopts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s-1); font-size: 12px; }
  .grow { flex: 1; }
  .muted { color: var(--c-text-muted); font-size: 12px; }
  button {
    font: inherit; font-size: 11px; padding: 1px 6px; border: 1px solid var(--c-border); border-radius: var(--radius-sm);
    background: var(--c-surface); color: var(--c-text); cursor: pointer;
  }
  button:disabled { opacity: 0.35; cursor: default; }
  button.on, .primary { background: var(--c-primary); color: var(--c-primary-text); border-color: var(--c-primary); }
  .danger { color: var(--c-danger); }
  .scroll { overflow: auto; max-height: 60vh; border: 1px solid var(--c-border); border-radius: var(--radius-sm); }
  .big .scroll { max-height: none; }
  table { border-collapse: collapse; font-size: 12px; min-width: 100%; }
  th, td { border: 1px solid var(--c-border); padding: 0; vertical-align: top; }
  thead th { background: var(--c-surface-2); min-width: 110px; }
  .corner { min-width: 0; width: 1px; }
  .tools { display: flex; gap: 1px; padding: 2px; opacity: 0.35; }
  th:hover .tools, th:focus-within .tools { opacity: 1; }
  .rowtools { background: var(--c-surface-2); white-space: nowrap; padding: 2px; font-weight: 400; }
  .rowtools button { opacity: 0.35; }
  tr:hover .rowtools button, .rowtools:focus-within button { opacity: 1; }
  .n { display: inline-block; min-width: 1.6em; color: var(--c-text-muted); text-align: right; margin-right: 2px; }
  input:not([type]) {
    width: 100%; min-width: 90px; font: inherit; padding: 4px 6px; border: 0; background: transparent; color: var(--c-text); box-sizing: border-box;
  }
  input.head { font-weight: 600; }
  input.mono { font-family: var(--font-mono); }
  input.badge { font-weight: 600; }
  input[data-tone='danger'] { background: var(--c-danger-bg); color: var(--c-danger); }
  input[data-tone='warn'] { background: var(--c-warn-bg); color: var(--c-warn); }
  input[data-tone='success'] { background: var(--c-success-bg); color: var(--c-success); }
  input[data-tone='info'] { background: var(--c-info-bg); color: var(--c-info); }
  input[data-tone='neutral'] { background: var(--c-surface-2); }
  td.sel { outline: 2px solid var(--c-primary); outline-offset: -2px; }
  td.missing { background: repeating-linear-gradient(45deg, transparent 0 6px, var(--c-surface-2) 6px 12px); padding: 2px; }
  .paste textarea { width: 100%; font: 12px/1.4 var(--font-mono); padding: var(--s-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface); color: var(--c-text); box-sizing: border-box; }
  .row { justify-content: flex-end; }
  .cellopts { padding: var(--s-2); background: var(--c-surface-2); border-radius: var(--radius-sm); }
  .cellopts label { display: inline-flex; align-items: center; gap: 4px; }
  .cellopts select, .cellopts input[type='number'] { font: inherit; font-size: 12px; }
</style>
