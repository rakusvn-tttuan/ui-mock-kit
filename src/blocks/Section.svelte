<script lang="ts">
  import InfoTip from '../ui/InfoTip.svelte';
  import type { ContainerProps } from './types.ts';

  let { id, title, info, children }: ContainerProps<'Section'> = $props();
</script>

<section {id}>
  <h2>{title}{#if info}{' '}<InfoTip text={info} label={title} />{/if}</h2>
  <div class="body">{@render children()}</div>
</section>

<style>
  section { scroll-margin-top: var(--s-5); }
  h2 { font-size: var(--fs-xl); margin-bottom: var(--s-4); }
  .body { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-3); }
</style>
