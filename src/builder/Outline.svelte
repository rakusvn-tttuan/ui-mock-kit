<script lang="ts">
  // Structure of the page as an indented tree: select, drag to reorder / nest (same drop rules as the canvas).
  import type { Node } from '../catalog/index.ts';
  import { pathKey, samePath, type Path } from './model.ts';
  import type { Builder } from './state.svelte.ts';

  let { b }: { b: Builder } = $props();

  type Row = { node: Node; path: Path; depth: number };
  const flatten = (nodes: Node[], parent: Path = []): Row[] => nodes.flatMap((node, i) => {
    const path = [...parent, i];
    return [{ node, path, depth: parent.length }, ...(Array.isArray(node.children) ? flatten(node.children, path) : [])];
  });
  const rows = $derived(flatten(b.spec.body));

  /** Short text that tells blocks of the same kind apart. */
  const labelOf = (n: Node) => {
    const v = n.title ?? n.label ?? n.ref ?? n.id ?? (typeof n.text === 'string' ? n.text : Array.isArray(n.text) ? n.text[0] : '') ?? '';
    return String(v).replace(/[`*]/g, '').slice(0, 48);
  };

  function ondragover(e: DragEvent, row: Row) {
    if (!b.drag || !b.canDrop(row.path)) return;
    e.preventDefault();
    e.stopPropagation();
    b.hover = { key: pathKey(row.path), where: b.whereOver(e.currentTarget as HTMLElement, e.clientY, !!b.info[row.node.c]?.container) };
  }
  function ondrop(e: DragEvent, row: Row) {
    e.preventDefault();
    e.stopPropagation();
    if (b.hover && b.hover.key === pathKey(row.path)) b.dropOn(row.path, b.hover.where);
  }
</script>

<div class="outline" role="tree">
  {#each rows as row (pathKey(row.path))}
    {@const key = pathKey(row.path)}
    {@const hover = b.hover?.key === key ? b.hover.where : null}
    <div class="line" class:off={b.isHidden(row.path)}>
    <button
      role="treeitem" aria-selected={!!b.selected && samePath(b.selected, row.path)}
      class="row" class:sel={!!b.selected && samePath(b.selected, row.path)} class:invalid={b.byNode.has(key)}
      class:before={hover === 'before'} class:after={hover === 'after'} class:inside={hover === 'inside'}
      style:padding-left="{8 + row.depth * 16}px" draggable="true"
      onclick={() => { b.select(row.path); document.querySelector(`.canvas [data-node="${key}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }}
      ondragstart={(e) => { b.drag = { kind: 'move', path: row.path }; e.dataTransfer?.setData('text/plain', key); }}
      ondragover={(e) => ondragover(e, row)}
      ondrop={(e) => ondrop(e, row)}
      ondragend={() => { b.drag = null; b.hover = null; }}
    >
      <span class="c">{row.node.c}</span><span class="l">{labelOf(row.node)}</span>
    </button>
    <button class="eye" class:on={b.isHidden(row.path)} onclick={() => b.toggleHidden(row.path)}
      title={b.isHidden(row.path) ? 'Đang ẩn khi publish — bấm để hiện' : 'Ẩn khi publish'} aria-label="Ẩn / hiện khi publish">{b.isHidden(row.path) ? '⊘' : '👁'}</button>
    </div>
  {/each}
  {#if rows.length === 0}<p class="muted">Trang chưa có block.</p>{/if}
</div>

<style>
  .outline { display: grid; padding: var(--s-2) var(--s-3) var(--s-5); }
  .line { display: flex; align-items: center; min-width: 0; }
  .line > .row { flex: 1; }
  .line.off .row { opacity: 0.5; text-decoration: line-through; }
  .eye { flex: none; border: 0; background: transparent; cursor: pointer; font-size: 12px; opacity: 0; padding: 2px 4px; color: var(--c-text-muted); }
  .line:hover .eye, .eye.on, .eye:focus-visible { opacity: 1; }
  .eye.on { color: var(--c-warn); }
  .row {
    display: flex; gap: var(--s-2); align-items: baseline; text-align: left; font: inherit; font-size: var(--fs-sm);
    padding: 3px var(--s-2); border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--c-text); cursor: pointer; min-width: 0;
  }
  .row:hover { background: var(--c-surface-2); }
  .row.sel { background: var(--c-info-bg); }
  .row.invalid .c { color: var(--c-danger); }
  .before { box-shadow: inset 0 2px 0 var(--c-primary); }
  .after { box-shadow: inset 0 -2px 0 var(--c-primary); }
  .inside { outline: 2px solid var(--c-info); }
  .c { font: 600 12px var(--font-mono); flex: none; }
  .l { color: var(--c-text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .muted { font-size: var(--fs-sm); }
</style>
