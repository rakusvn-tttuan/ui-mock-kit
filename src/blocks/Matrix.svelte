<script lang="ts">
  // Adjacency matrix: number of links row → col. Highlighted links (e.g. deep imports) in red,
  // the rest muted; "rings" outline both cells of a pair (e.g. a two-way cycle).
  import type { PropsOf } from '../catalog/index.ts';

  let { rows, cols, cells, rings = [], corner = 'từ ↓ · đến →' }: PropsOf<'Matrix'> = $props();

  const at = new Map(cells.map(([r, c, total, hi]) => [`${r}|${c}`, { total, hi }]));
  const ringed = (r: string, c: string) => rings.some(([a, b]) => (a === r && b === c) || (a === c && b === r));
</script>

<div class="scroll">
  <table>
    <thead>
      <tr><th class="corner">{corner}</th>{#each cols as c (c)}<th class="col"><span>{c}</span></th>{/each}</tr>
    </thead>
    <tbody>
      {#each rows as r (r)}
        <tr>
          <th class="row">{r}</th>
          {#each cols as c (c)}
            {@const v = at.get(`${r}|${c}`)}
            {#if r === c}
              <td class="self"></td>
            {:else if !v}
              <td class="zero">·</td>
            {:else}
              <td class:hi={v.hi > 0} class:ring={ringed(r, c)} title="{r} → {c}: {v.total} ({v.hi})">
                {#if v.hi > 0}{v.hi}{#if v.total > v.hi} <span class="rest">+{v.total - v.hi}</span>{/if}{:else}<span class="rest">{v.total}</span>{/if}
              </td>
            {/if}
          {/each}
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .scroll { overflow-x: auto; background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm); }
  table { border-collapse: collapse; font-size: var(--fs-sm); font-variant-numeric: tabular-nums; }
  th, td { padding: 6px 8px; text-align: center; border-bottom: 1px solid var(--c-border); }
  tbody tr:last-child > * { border-bottom: 0; }
  th { background: var(--c-surface-2); font: 600 12px var(--font-mono); white-space: nowrap; }
  .corner, .row { text-align: left; }
  .col span { writing-mode: vertical-rl; transform: rotate(180deg); display: inline-block; padding-block: 4px; }
  .zero { color: var(--c-border); }
  .self { background: var(--c-surface-2); }
  .rest { color: var(--c-text-muted); font-weight: 400; }
  .hi { color: var(--c-danger); font-weight: 700; background: var(--c-danger-bg); }
  .ring { outline: 2px solid var(--c-danger); outline-offset: -3px; }
</style>
