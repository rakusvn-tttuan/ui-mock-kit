<script lang="ts">
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { items, ordered = false }: PropsOf<'List'> = $props();
</script>

<svelte:element this={ordered ? 'ol' : 'ul'} class:steps={ordered}>
  {#each items as item, i (i)}<li><Text text={item} /></li>{/each}
</svelte:element>

<style>
  ul, ol { margin: 0; display: grid; gap: var(--s-2); max-width: 80ch; }
  ul { padding-left: 20px; }
  .steps { padding: 0; list-style: none; counter-reset: step; }
  .steps li { counter-increment: step; display: grid; grid-template-columns: 30px 1fr; gap: 10px; }
  .steps li::before {
    content: counter(step);
    width: 26px; height: 26px; margin-top: 1px;
    display: grid; place-items: center; border-radius: 50%;
    font: 600 14px var(--font-mono);
    background: var(--c-surface-2); color: var(--c-primary);
  }
</style>
