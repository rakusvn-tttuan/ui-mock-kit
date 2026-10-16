<script lang="ts">
  import Badge from './Badge.svelte';
  import { format, toneOf, type Format } from '../lib/format.ts';

  let { value, as = 'text' }: { value: unknown; as?: Format } = $props();
</script>

{#if as === 'badge'}
  <Badge tone={toneOf(value)} text={format(value)} />
{:else}
  {format(value, as)}
{/if}
