<script lang="ts">
  import Field from '../ui/Field.svelte';
  import { useSource } from '../stores/page.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { source, search, filters = [] }: PropsOf<'FilterBar'> = $props();

  const { all, setFilter, query } = useSource(source);
  const optionsOf = (field: string) => [...new Set($all.map((r) => String(r[field] ?? '')))].sort();
</script>

<div class="bar">
  {#if search}
    <Field name="q" placeholder={search} onchange={(v) => query.set(v)} />
  {/if}
  {#each filters as f (f.field)}
    <Field name={f.field} type="select" placeholder={f.label} options={optionsOf(f.field)} onchange={(v) => setFilter(f.field, v)} />
  {/each}
</div>

<style>
  .bar { display: flex; flex-wrap: wrap; gap: var(--s-3); align-items: end; }
</style>
