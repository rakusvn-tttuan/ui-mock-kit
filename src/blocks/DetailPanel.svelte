<script lang="ts">
  import Card from '../ui/Card.svelte';
  import Value from '../ui/Value.svelte';
  import { useSource } from '../stores/page.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { source, title, fields }: PropsOf<'DetailPanel'> = $props();

  const { selected } = useSource(source);
</script>

<Card {title}>
  {#if $selected}
    <dl>
      {#each fields as f (f.key)}
        <dt>{f.label}</dt>
        <dd><Value value={$selected[f.key]} as={f.format} copy /></dd>
      {/each}
    </dl>
  {:else}
    <p class="muted">Chọn một dòng để xem chi tiết</p>
  {/if}
</Card>

<style>
  dl { display: grid; grid-template-columns: max-content 1fr; gap: var(--s-2) var(--s-4); margin: 0; }
  dt { color: var(--c-text-muted); font-size: var(--fs-sm); }
  dd { margin: 0; min-width: 0; }
</style>
