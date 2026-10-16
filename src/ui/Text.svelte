<script lang="ts">
  // Renders spec text with the safe inline markup from lib/inline (`code`, **bold**, [link](#id)).
  import { inline } from '../lib/inline.ts';

  let { text, tag = 'span' }: { text: string; tag?: 'span' | 'p' } = $props();
</script>

<svelte:element this={tag}>{@html inline(text)}</svelte:element>
