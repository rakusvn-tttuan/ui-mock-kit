<script lang="ts">
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { items }: PropsOf<'Checklist'> = $props();
</script>

<ul>
  {#each items as item, i (i)}
    <li class:done={item.done}>
      <span class="box" aria-hidden="true">{item.done ? '☑' : '☐'}</span>
      <span class="sr">{item.done ? 'Đã xong: ' : 'Chưa xong: '}</span>
      <div>
        <b><Text text={item.text} /></b>
        {#if item.detail}<p class="detail"><Text text={item.detail} /></p>{/if}
      </div>
    </li>
  {/each}
</ul>

<style>
  ul { margin: 0; padding: 0; list-style: none; display: grid; gap: var(--s-3); max-width: 90ch; }
  li { display: grid; grid-template-columns: 24px minmax(0, 1fr); gap: var(--s-2); }
  .box { font-size: 18px; line-height: 1.3; color: var(--c-warn); }
  .done .box { color: var(--c-success); }
  .detail { margin-top: 2px; font-size: var(--fs-sm); color: var(--c-text-muted); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
