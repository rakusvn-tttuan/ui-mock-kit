<script lang="ts">
  import type { PropsOf } from '../catalog/index.ts';

  let { title, items, max }: PropsOf<'Bars'> = $props();

  const top = max ?? Math.max(...items.map((it) => it.value), 1);
  const share = (value: number) => `${Math.min(100, (value / top) * 100).toFixed(1)}%`;
</script>

<div class="bars">
  {#if title}<h4>{title}</h4>{/if}
  {#each items as item, i (i)}
    <div class="row">
      <span>{item.label}</span>
      <span class="track"><i class={item.tone} style:width={share(item.value)}></i></span>
      <span class="n">{item.value}</span>
    </div>
  {/each}
</div>

<style>
  .bars { display: grid; gap: 6px; max-width: 72ch; }
  h4 { margin: 0 0 var(--s-1); font-size: var(--fs-md); }
  .row { display: grid; grid-template-columns: minmax(110px, 12rem) minmax(0, 1fr) 3.5rem; gap: var(--s-3); align-items: center; font-size: var(--fs-sm); }
  .track { height: 10px; border-radius: 5px; background: var(--c-surface-2); overflow: hidden; }
  i { display: block; height: 100%; border-radius: 5px; background: var(--c-primary); }
  .danger { background: var(--c-danger); }
  .warn { background: var(--c-warn); }
  .success { background: var(--c-success); }
  .info { background: var(--c-info); }
  .neutral { background: var(--c-neutral); }
  .n { text-align: right; font-variant-numeric: tabular-nums; color: var(--c-text-muted); }
</style>
