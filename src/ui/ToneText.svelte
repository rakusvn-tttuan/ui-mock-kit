<script lang="ts">
  // Short colored status text, e.g. "Đã tái hiện" (success) / "Qua code" (warn).
  import Text from './Text.svelte';
  import type { Tone } from '../lib/format.ts';

  let { tone, text, strong = false }: { tone?: Tone; text: string; strong?: boolean } = $props();
</script>

<span class={tone} class:strong><Text {text} /></span>

<style>
  .strong { font-weight: 600; }
  .danger { color: var(--c-danger); }
  .warn { color: var(--c-warn); }
  .success { color: var(--c-success); }
  .info { color: var(--c-info); }
  .neutral { color: var(--c-neutral); }
</style>
