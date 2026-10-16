<script lang="ts">
  import Text from '../ui/Text.svelte';
  import { paragraphs } from '../lib/inline.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { tone = 'info', title, text }: PropsOf<'Callout'> = $props();
</script>

<div class={tone}>
  {#if title}<b>{title}</b>{/if}
  {#each paragraphs(text) as p, i (i)}<Text tag="p" text={p} />{/each}
</div>

<style>
  div {
    display: grid; gap: var(--s-2);
    max-width: var(--measure);
    padding: var(--s-3) var(--s-4);
    border-left: 4px solid var(--fg);
    border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
    background: var(--bg);
  }
  .danger { --fg: var(--c-danger); --bg: var(--c-danger-bg); }
  .warn { --fg: var(--c-warn); --bg: var(--c-warn-bg); }
  .success { --fg: var(--c-success); --bg: var(--c-success-bg); }
  .info { --fg: var(--c-info); --bg: var(--c-info-bg); }
  .neutral { --fg: var(--c-neutral); --bg: var(--c-neutral-bg); }
</style>
