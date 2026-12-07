<script lang="ts">
  // Catalog blocks by group: drag one onto the canvas / outline, or click to add it after the selection
  // (inside it when the selection is a container).
  import { GROUPS, type BlockInfo } from './schema.ts';
  import type { Builder } from './state.svelte.ts';

  let { b }: { b: Builder } = $props();
  let query = $state('');

  const all = $derived(Object.values(b.info) as BlockInfo[]);
  const shown = $derived(all.filter((x) => !query || `${x.name} ${x.doc}`.toLowerCase().includes(query.toLowerCase())));

  function ondragstart(e: DragEvent, name: string) {
    b.drag = { kind: 'new', name };
    e.dataTransfer?.setData('text/plain', name);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
  }
</script>

<div class="palette">
  <input type="search" placeholder="Tìm block…" bind:value={query} />
  {#each GROUPS as g (g.id)}
    {@const items = shown.filter((x) => x.group === g.id)}
    {#if items.length}
      <div class="group">{g.label}</div>
      {#each items as x (x.name)}
        <button
          class="item" draggable="true" title={x.doc}
          ondragstart={(e) => ondragstart(e, x.name)} ondragend={() => { b.drag = null; b.hover = null; }}
          onclick={() => b.add(x.name)}
        >
          <span class="name">{x.name}{#if x.interactive}<span class="tag">tương tác</span>{/if}</span>
          <span class="doc">{x.doc}</span>
        </button>
      {/each}
    {/if}
  {/each}
</div>

<style>
  .palette { display: grid; gap: var(--s-1); padding: var(--s-3); }
  input { font: inherit; font-size: var(--fs-sm); padding: var(--s-1) var(--s-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface); color: var(--c-text); margin-bottom: var(--s-2); }
  .group { margin-top: var(--s-3); font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; color: var(--c-text-muted); }
  .item {
    display: grid; gap: 2px; text-align: left; font: inherit; cursor: grab;
    padding: var(--s-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
    background: var(--c-surface); color: var(--c-text);
  }
  .item:hover { border-color: var(--c-primary); }
  .name { font: 600 var(--fs-sm) var(--font-mono); display: flex; gap: var(--s-2); align-items: center; }
  .tag { font: 11px var(--font); padding: 0 6px; border-radius: 99px; background: var(--c-info-bg); color: var(--c-info); }
  .doc { font-size: 12px; line-height: 1.4; color: var(--c-text-muted); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
