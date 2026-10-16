<script lang="ts">
  import type { ContainerProps } from './types.ts';

  let { cols = 2, children }: ContainerProps<'Grid'> = $props();
</script>

<div style:--cols={cols}>{@render children()}</div>

<style>
  div { display: grid; gap: var(--s-4); grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); }
  @media (max-width: 720px) { div { grid-template-columns: 1fr; } }
</style>
