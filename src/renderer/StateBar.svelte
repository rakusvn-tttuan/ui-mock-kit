<script lang="ts">
  // Reviewer toolbar: preview every UI state of the task without changing the spec.
  import type { ViewState } from '../stores/page.ts';

  let { value, onchange }: { value: ViewState; onchange: (v: ViewState) => void } = $props();

  const states: ViewState[] = ['ready', 'loading', 'empty', 'error'];
</script>

<div class="bar" role="group" aria-label="UI state">
  {#each states as s (s)}
    <button class:on={value === s} onclick={() => onchange(s)}>{s}</button>
  {/each}
</div>

<style>
  .bar { display: inline-flex; gap: 2px; padding: 2px; margin-bottom: var(--s-4); border-radius: var(--radius-sm); background: var(--c-surface-2); }
  button { font: inherit; font-size: var(--fs-sm); border: 0; background: none; color: var(--c-text-muted); padding: var(--s-1) var(--s-3); border-radius: var(--radius-sm); cursor: pointer; }
  .on { background: var(--c-surface); color: var(--c-text); box-shadow: var(--shadow); }
</style>
