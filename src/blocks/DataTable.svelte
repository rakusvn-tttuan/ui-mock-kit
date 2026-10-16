<script lang="ts">
  import Card from '../ui/Card.svelte';
  import Value from '../ui/Value.svelte';
  import { useSource } from '../stores/page.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { source, title, cols }: PropsOf<'DataTable'> = $props();

  const { visible, selected, select } = useSource(source);
</script>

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

<style>
  .scroll { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
  th { text-align: left; color: var(--c-text-muted); font-weight: 500; }
  th, td { padding: var(--s-2) var(--s-3); border-bottom: 1px solid var(--c-border); white-space: nowrap; }
  tbody tr { cursor: pointer; }
  tbody tr:hover, tr.active { background: var(--c-surface-2); }
</style>
