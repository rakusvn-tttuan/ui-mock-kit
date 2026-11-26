<script lang="ts">
  import Badge from '../ui/Badge.svelte';
  import DataGrid from '../ui/DataGrid.svelte';
  import ToneText from '../ui/ToneText.svelte';
  import { plainText } from '../lib/tablekit.ts';
  import type { Cell, PropsOf } from '../catalog/index.ts';

  let { cols, rows, tools, hide }: PropsOf<'Table'> = $props();

  const heads = cols.map((c) => (typeof c === 'string' ? { label: c } : c));
  const norm = (cell: Cell) => (typeof cell === 'string' ? { t: cell } : cell);
  const cells = rows.map((row) => row.map(norm));
  const texts = cells.map((row) => row.map((cell) => plainText(cell.t)));
</script>

<DataGrid {heads} {texts} {tools} {hide} span={(r, c) => cells[r][c].span} mono={(r, c) => cells[r][c].mono}>
  {#snippet cell(r, c)}
    {@const item = cells[r][c]}
    {#if item.badge}<Badge tone={item.tone} text={item.t} />{:else}<ToneText tone={item.tone} text={item.t} strong={!!item.tone} />{/if}
  {/snippet}
</DataGrid>
