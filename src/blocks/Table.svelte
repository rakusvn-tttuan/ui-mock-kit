<script lang="ts">
  import Badge from '../ui/Badge.svelte';
  import ToneText from '../ui/ToneText.svelte';
  import { inline } from '../lib/inline.ts';
  import type { Cell, PropsOf } from '../catalog/index.ts';

  let { cols, rows }: PropsOf<'Table'> = $props();

  const heads = cols.map((c) => (typeof c === 'string' ? { label: c, mono: false } : { mono: false, ...c }));
  const norm = (cell: Cell) => (typeof cell === 'string' ? { t: cell } : cell);
</script>

<div class="scroll">
  <table>
    <thead><tr>{#each heads as h, i (i)}<th>{h.label}</th>{/each}</tr></thead>
    <tbody>
      {#each rows as row, r (r)}
        <tr>
          {#each row.map(norm) as cell, i (i)}
            <td colspan={cell.span} class:mono={cell.mono ?? heads[i]?.mono}>
              {#if cell.badge}<Badge tone={cell.tone} text={cell.t} />{:else if cell.tone}<ToneText tone={cell.tone} text={cell.t} strong />{:else}{@html inline(cell.t)}{/if}
            </td>
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  /* Cells are styled through the scoped <table> (:global below), so the many td/tr/th carry no hash class. */
  .scroll { overflow-x: auto; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface); }
  table { width: 100%; border-collapse: collapse; font-size: 15px; }
  table :global(:is(th, td)) { text-align: left; vertical-align: top; padding: 10px 14px; border-bottom: 1px solid var(--c-border); }
  table :global(tr:last-child td) { border-bottom: 0; }
  table :global(th) { background: var(--c-surface-2); font-size: var(--fs-sm); font-weight: 600; white-space: nowrap; }
  /* identifiers stay on one line in cells; the table scrolls horizontally instead */
  table :global(td code) { white-space: nowrap; overflow-wrap: normal; }
  table :global(.mono) { font-family: var(--font-mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
</style>
