<script lang="ts">
  import Text from '../ui/Text.svelte';
  import { paragraphs } from '../lib/inline.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { text, note = false }: PropsOf<'Prose'> = $props();
</script>

<div class:note>
  {#each paragraphs(text) as p, i (i)}<Text tag="p" text={p} />{/each}
</div>

<style>
  div { display: grid; gap: var(--s-3); max-width: var(--measure); }
  .note { font-size: var(--fs-sm); color: var(--c-text-muted); }
</style>
