<script lang="ts">
  // One block on the builder canvas: the real catalog component, wrapped in a selectable / draggable frame.
  // Clicks and drag-over are handled once by the canvas (closest [data-node]); this only renders.
  import Self from './EditNode.svelte';
  import BlockNode from '../renderer/BlockNode.svelte';
  import { isComponentName } from '../catalog/index.ts';
  import { registry } from '../renderer/registry.ts';
  import type { Node } from '../catalog/index.ts';
  import { pathKey, samePath, type Path } from './model.ts';
  import type { Builder } from './state.svelte.ts';

  let { node, path, b }: { node: Node; path: Path; b: Builder } = $props();

  const key = $derived(pathKey(path));
  const Block = $derived(registry[node.c]);
  const container = $derived(!!b.info[node.c]?.container);
  const kids = $derived(Array.isArray(node.children) ? node.children : []);
  const selected = $derived(!!b.selected && samePath(b.selected, path));
  const invalid = $derived(b.byNode.has(key));
  const hover = $derived(b.hover?.key === key ? b.hover.where : null);
  const off = $derived(node.hidden === true);
  const props = $derived.by(() => { const { c: _, children: __, hidden: ___, ...rest } = b.shown(node); return rest; });
  // A block whose props are being edited may not render yet: re-try when they change.
  const stamp = $derived(JSON.stringify(props));
  // A project component is drawn as the catalog blocks it expands to (edited as one block in the inspector).
  const component = $derived(isComponentName(node.c));
  const expanded = $derived(component ? b.expand(b.shown(node)) : []);
</script>

<div
  class="node" class:off class:selected class:invalid class:container
  class:drop-before={hover === 'before'} class:drop-after={hover === 'after'} class:drop-inside={hover === 'inside'}
  data-node={key} data-container={container ? '1' : undefined} draggable="true"
>
  <span class="chip">{node.c}</span>
  {#if off}<span class="hid" title="Giữ trong spec, không có trong bản build / publish">ẩn khi publish</span>{/if}
  {#if component}
    {#if expanded.length}
      {#key stamp}<div class="comp">{#each expanded as n, i (i)}<BlockNode node={n} />{/each}</div>{/key}
    {:else}
      <div class="broken">{node.c}: {b.info[node.c] ? 'thuộc tính chưa hợp lệ — sửa ở bảng bên phải' : 'không có trong dự án (đặt "project" của trang, hoặc component chưa được lưu)'}</div>
    {/if}
  {:else if !Block}
    <div class="broken">Block không có trong catalog: {node.c}</div>
  {:else}
    {#key stamp}
      <svelte:boundary>
        {#if container}
          <Block {...props}>
            {#each kids as child, i (i)}<Self node={child} path={[...path, i]} {b} />{/each}
            {#if kids.length === 0}<div class="empty">Thả block vào đây</div>{/if}
          </Block>
        {:else}
          <Block {...props} />
        {/if}
        {#snippet failed()}
          <div class="broken">{node.c}: chưa hiển thị được — sửa thuộc tính ở bảng bên phải</div>
        {/snippet}
      </svelte:boundary>
    {/key}
  {/if}
</div>

<style>
  .node { position: relative; border-radius: var(--radius-sm); outline: 1px dashed transparent; outline-offset: 3px; cursor: pointer; min-width: 0; }
  .node:hover { outline-color: var(--c-border); }
  .node.selected { outline: 2px solid var(--c-primary); }
  .node.invalid { outline: 2px dashed var(--c-danger); }
  .chip {
    position: absolute; top: -10px; left: 6px; z-index: 2; display: none;
    padding: 0 var(--s-2); border-radius: var(--radius-sm); font: 600 11px/18px var(--font-mono);
    background: var(--c-primary); color: var(--c-primary-text); pointer-events: none;
  }
  .node:hover > .chip, .node.selected > .chip { display: block; }
  .node.invalid > .chip { display: block; background: var(--c-danger); }
  /* child blocks are other components (not scoped here): :global for them */
  .node.off > :global(:not(.chip):not(.hid)) { opacity: 0.4; }
  .node.off { outline: 1px dashed var(--c-warn); }
  .hid {
    position: absolute; top: -10px; right: 6px; z-index: 2; padding: 0 var(--s-2); border-radius: var(--radius-sm);
    font: 600 11px/18px var(--font-sans, inherit); background: var(--c-warn-bg); color: var(--c-warn); border: 1px solid var(--c-warn); pointer-events: none;
  }
  .comp { display: grid; gap: var(--s-4); }
  .drop-before { box-shadow: 0 -3px 0 0 var(--c-primary); }
  .drop-after { box-shadow: 0 3px 0 0 var(--c-primary); }
  .drop-inside { background: var(--c-info-bg); outline: 2px solid var(--c-info); }
  .empty, .broken {
    padding: var(--s-3); border: 1px dashed var(--c-border); border-radius: var(--radius-sm);
    color: var(--c-text-muted); font-size: var(--fs-sm); text-align: center;
  }
  .broken { border-color: var(--c-danger); color: var(--c-danger); background: var(--c-danger-bg); }
</style>
