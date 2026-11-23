<script lang="ts">
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { items }: PropsOf<'Facts'> = $props();
</script>

<dl>
  {#each items as item, i (i)}
    <div>
      <dt>{item.label}</dt>
      <dd><Text text={item.value} /></dd>
    </div>
  {/each}
</dl>

<style>
  dl { margin: 0; display: grid; gap: var(--s-2); max-width: 90ch; }
  div { display: grid; grid-template-columns: 9rem minmax(0, 1fr); gap: var(--s-3); }
  dt { font-weight: 600; color: var(--c-text-muted); }
  dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  @media (max-width: 520px) { div { grid-template-columns: minmax(0, 1fr); gap: 0; } }
</style>
