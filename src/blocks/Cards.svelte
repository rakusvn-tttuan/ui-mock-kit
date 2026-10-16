<script lang="ts">
  import Card from '../ui/Card.svelte';
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { items }: PropsOf<'Cards'> = $props();
</script>

<div class="cards">
  {#each items as item, i (i)}
    <Card title={item.title}><Text tag="p" text={item.text} /></Card>
  {/each}
</div>

<style>
  .cards { display: grid; gap: var(--s-4); grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); font-size: 15px; }
</style>
