<script lang="ts">
  import Card from '../ui/Card.svelte';
  import DataGrid from '../ui/DataGrid.svelte';
  import Value from '../ui/Value.svelte';
  import { format } from '../lib/format.ts';
  import { useSource } from '../stores/page.ts';
  import type { SortValue } from '../lib/tablekit.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { source, title, cols, tools, hide }: PropsOf<'DataTable'> = $props();

  const { visible, selected, select } = useSource(source);
  // Search and filters match what is shown ("1.200.000 ₫"); sorting uses the raw value behind it.
  const texts = $derived($visible.map((row) => cols.map((c) => format(row[c.key], c.format))));
  const raw = $derived($visible.map((row) => cols.map((c) => row[c.key] as SortValue)));
</script>

<Card {title}>
  {#if $visible.length}
    <DataGrid
      heads={cols} {texts} sortValues={raw} {tools} {hide} compact
      active={$selected ? $visible.indexOf($selected) : -1}
      onrow={(r) => select($visible[r])}
    >
      {#snippet cell(r, c)}<Value value={$visible[r]?.[cols[c].key]} as={cols[c].format} />{/snippet}
    </DataGrid>
  {:else}
    <p class="muted">Không có dữ liệu</p>
  {/if}
</Card>
