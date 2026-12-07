<script lang="ts">
  // Right panel: the selected block's props as a form (or raw JSON), its validation errors and actions;
  // with nothing selected, the page fields (title, summary, layout, data…).
  import SchemaField from './SchemaField.svelte';
  import TableEditor from './TableEditor.svelte';
  import type { TableProps } from './table.ts';
  import { pathKey } from './model.ts';
  import { pageInfo, type JSchema } from './schema.ts';
  import type { Node } from '../catalog/index.ts';
  import type { Builder } from './state.svelte.ts';

  let { b }: { b: Builder } = $props();
  let tab = $state<'form' | 'json'>('form');

  const page = pageInfo();
  const path = $derived(b.selected);
  const node = $derived(b.selectedNode);
  const info = $derived(node ? b.info[node.c] : undefined);
  const key = $derived(path ? pathKey(path) : '');
  const errors = $derived(b.byNode.get(key) ?? []);
  const isTable = $derived(node?.c === 'Table');
  // The grid editor owns cols / rows of a Table; `hidden` has its own switch above the form.
  const fields = $derived(Object.entries(info?.schema.properties ?? {})
    .filter(([k]) => k !== 'children' && !(isTable && (k === 'cols' || k === 'rows'))) as [string, JSchema][]);
  const hiddenAbove = $derived(!!path && path.slice(0, -1).some((_, n) => b.isHidden(path.slice(0, n + 1))));

  function setProp(k: string, v: unknown) {
    if (!node || !path) return;
    const next = { ...node, [k]: v } as Node;
    if (v === undefined) delete next[k];
    b.updateNode(path, next, `${key}:${k}`);
  }

  // JSON tab: the whole block (without children, edited on the canvas)
  let jsonDraft = $state<string | null>(null);
  let jsonError = $state('');
  const blockJson = $derived.by(() => { if (!node) return ''; const { children: _, ...rest } = node; return JSON.stringify(rest, null, 2); });
  function onjson(text: string) {
    jsonDraft = text;
    try {
      const v = JSON.parse(text);
      if (!v || typeof v !== 'object' || typeof v.c !== 'string' || !(v.c in b.info)) throw new Error('cần một object có "c" là tên block');
      jsonError = '';
      if (node?.children) v.children = node.children;
      b.updateNode(path!, v, `${key}:json`);
    } catch (e) { jsonError = (e as Error).message; }
  }
  $effect(() => { void key; jsonDraft = null; jsonError = ''; });
</script>

<div class="inspector">
  {#if node && path && info}
    <div class="head">
      <div>
        <div class="title">{node.c}</div>
        <div class="doc">{info.doc}</div>
      </div>
    </div>
    <div class="actions">
      <button onclick={() => b.shift(path, -1)} title="Lên trên">↑</button>
      <button onclick={() => b.shift(path, 1)} title="Xuống dưới">↓</button>
      {#if path.length > 1}<button onclick={() => b.select(path.slice(0, -1))} title="Chọn block cha">⤴ Cha</button>{/if}
      <button onclick={() => b.duplicateAt(path)} title="Nhân bản (Ctrl+D)">⧉ Nhân bản</button>
      <button class="danger" onclick={() => b.removeAt(path)} title="Xoá (Delete)">✕ Xoá</button>
    </div>
    <label class="publish" class:off={node.hidden === true}>
      <input type="checkbox" checked={node.hidden !== true} onchange={(e) => setProp('hidden', e.currentTarget.checked ? undefined : true)} />
      {node.hidden === true ? 'Ẩn khi publish — vẫn giữ trong spec, không có trong bản build' : 'Hiện khi publish'}
    </label>
    {#if hiddenAbove}<p class="hint">Một block cha đang ẩn: block này cũng không có trong bản build.</p>{/if}
    {#if errors.length}
      <ul class="errors">{#each errors as e (e)}<li>{e}</li>{/each}</ul>
    {/if}
    <div class="tabs">
      <button class:on={tab === 'form'} onclick={() => (tab = 'form')}>Thuộc tính</button>
      <button class:on={tab === 'json'} onclick={() => (tab = 'json')}>JSON</button>
    </div>
    {#key key}
      {#if tab === 'form'}
        <div class="form">
          {#if isTable}
            <TableEditor value={{ cols: node.cols, rows: node.rows } as TableProps}
              onchange={(next, merge) => b.updateNode(path, { ...node, cols: next.cols, rows: next.rows } as Node, merge ? `${key}:${merge}` : undefined)} />
          {/if}
          {#each fields as [k, s] (k)}
            <SchemaField schema={s} value={node[k]} name={k} required={(info.schema.required ?? []).includes(k)} onchange={(v) => setProp(k, v)} />
          {/each}
          {#if info.container}<p class="hint">Block con: kéo thả trên canvas hoặc cây cấu trúc.</p>{/if}
        </div>
      {:else}
        <textarea class="json" rows="20" value={jsonDraft ?? blockJson} oninput={(e) => onjson(e.currentTarget.value)}
          onblur={() => { if (!jsonError) jsonDraft = null; }}></textarea>
        {#if jsonError}<div class="err">{jsonError}</div>{/if}
      {/if}
    {/key}
  {:else}
    <div class="head"><div><div class="title">Trang</div><div class="doc">Chọn một block trên canvas để sửa nó. Ở đây là thông tin chung của trang.</div></div></div>
    {#if b.byNode.get('')?.length}
      <ul class="errors">{#each b.byNode.get('') ?? [] as e (e)}<li>{e}</li>{/each}</ul>
    {/if}
    <div class="form">
      {#each Object.entries(page.properties ?? {}) as [k, s] (k)}
        <SchemaField schema={s} value={b.spec[k]} name={k} required={(page.required ?? []).includes(k)} onchange={(v) => b.setPage({ [k]: v }, `page:${k}`)} />
      {/each}
      <p class="hint"><code>layout</code> bật khung artifact (tabs / grid / single); <code>data</code> = nguồn dữ liệu cho block app mock.</p>
    </div>
  {/if}
</div>

<style>
  .inspector { display: grid; gap: var(--s-3); padding: var(--s-3); align-content: start; }
  .title { font: 700 var(--fs-md) var(--font-mono); }
  .doc { font-size: 12px; color: var(--c-text-muted); line-height: 1.45; }
  .actions, .tabs { display: flex; flex-wrap: wrap; gap: var(--s-1); }
  button {
    font: inherit; font-size: 12px; padding: 2px var(--s-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
    background: var(--c-surface); color: var(--c-text); cursor: pointer;
  }
  .danger { color: var(--c-danger); }
  .tabs button.on { background: var(--c-primary); color: var(--c-primary-text); border-color: var(--c-primary); }
  .form { display: grid; gap: var(--s-3); }
  .errors { margin: 0; padding: var(--s-2) var(--s-2) var(--s-2) var(--s-5); background: var(--c-danger-bg); color: var(--c-danger); border-radius: var(--radius-sm); font-size: 12px; }
  .json { font: 12px/1.5 var(--font-mono); width: 100%; padding: var(--s-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface); color: var(--c-text); }
  .err { font-size: 12px; color: var(--c-danger); }
  .hint { font-size: 12px; color: var(--c-text-muted); }
  .publish { display: flex; gap: var(--s-2); align-items: center; font-size: 12px; padding: var(--s-1) var(--s-2); border-radius: var(--radius-sm); background: var(--c-success-bg); color: var(--c-success); cursor: pointer; }
  .publish.off { background: var(--c-warn-bg); color: var(--c-warn); }
</style>
