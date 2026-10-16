<script lang="ts">
  import type { ContainerProps } from './types.ts';

  let { id, label, children }: ContainerProps<'Part'> = $props();
</script>

<div class="part" {id}>
  <div class="label">{label}</div>
  <div class="body">{@render children()}</div>
</div>

<style>
  .part { scroll-margin-top: var(--s-5); }
  .label {
    font-size: 13px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase;
    color: var(--c-text-muted); margin-bottom: var(--s-2);
  }
  .body { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-3); }
</style>
