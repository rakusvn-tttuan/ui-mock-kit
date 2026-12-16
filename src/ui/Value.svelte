<script lang="ts">
  import Badge from './Badge.svelte';
  import { format, toneOf, type Format } from '../lib/format.ts';

  let { value, as = 'text' }: { value: unknown; as?: Format } = $props();
</script>

{#if as === 'badge'}
  <Badge tone={toneOf(value)} text={format(value)} />
{:else if as === 'code'}
  {#if value != null && value !== ''}<pre class="mk-code">{format(value, as)}</pre>{/if}
{:else}
  {format(value, as)}
{/if}

<style>
  /* format "code": whitespace / indentation kept, long lines wrap, tall values scroll */
  .mk-code {
    margin: 0; padding: var(--s-2) var(--s-3); max-height: 20em; overflow: auto;
    font-family: var(--font-mono); font-size: var(--fs-sm); line-height: 1.5; text-align: left;
    white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 2;
    background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm); color: var(--c-text);
  }
</style>
