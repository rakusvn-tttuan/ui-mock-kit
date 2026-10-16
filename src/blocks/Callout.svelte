<script lang="ts">
  import type { PropsOf } from '../catalog/index.ts';

  let { tone = 'info', text }: PropsOf<'Callout'> = $props();
</script>

<p class={tone}>{text}</p>

<style>
  p {
    padding: var(--s-3) var(--s-4);
    border-radius: var(--radius-sm);
    border-left: 4px solid var(--tone);
    background: var(--c-surface);
  }
  .info { --tone: var(--c-info); }
  .success { --tone: var(--c-success); }
  .warn { --tone: var(--c-warn); }
  .danger { --tone: var(--c-danger); }
</style>
