<script lang="ts">
  import { computed } from 'nanostores';
  import Card from '../ui/Card.svelte';
  import Value from '../ui/Value.svelte';
  import { usePage } from '../stores/page.ts';
  import { aggregate } from '../stores/source.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { items, refresh }: PropsOf<'StatCards'> = $props();

  const page = usePage();
  const { sources } = page;
  // refresh: re-read every persisted source the items count from (timers are shared per source)
  $effect(() => {
    if (!refresh) return;
    const stops = [...new Set(items.flatMap((it) => (it.source ? [it.source] : [])))].map((s) => page.poll(s, refresh));
    return () => stops.forEach((stop) => stop());
  });
  const names = Object.keys(sources);
  // Recompute every live value whenever any source's visible rows change (filters, new rows...).
  const values = computed(names.map((n) => sources[n].visible), (...lists) =>
    items.map((it) => it.source ? aggregate(lists[names.indexOf(it.source)], it.agg, it.field) : it.value),
  );
</script>

<div class="cards">
  {#each items as item, i (item.label)}
    <Card>
      <p class="muted">{item.label}</p>
      <p class="value"><Value value={$values[i]} as={item.format} /></p>
    </Card>
  {/each}
</div>

<style>
  .cards { display: grid; gap: var(--s-4); grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); }
  .value { font-size: var(--fs-xl); font-weight: 600; }
</style>
