<script lang="ts">
  // The source ships as text; the layout's script (Enhance.astro) loads Mermaid from jsdelivr once,
  // renders each [data-mermaid] to an SVG image inside a zoom button and hides the source.
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { code, caption }: PropsOf<'Mermaid'> = $props();
</script>

<figure data-mermaid data-alt={caption ?? 'diagram'}>
  <pre>{code}</pre>
  {#if caption}<figcaption><Text text={caption} /></figcaption>{/if}
</figure>

<style>
  figure { margin: 0; display: grid; gap: var(--s-2); min-width: 0; }
  pre { margin: 0; white-space: pre; overflow-x: auto; font: 12px / 1.5 var(--font-mono); color: var(--c-text-muted); }
  figure:global(.done) > pre { display: none; }
  figure > :global(.mmd-img) { padding: 0; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: #fff; cursor: zoom-in; overflow-x: auto; text-align: left; max-width: 100%; }
  figure > :global(.mmd-img img) { display: block; max-width: 100%; height: auto; }
  figcaption { font-size: var(--fs-sm); color: var(--c-text-muted); }
</style>
