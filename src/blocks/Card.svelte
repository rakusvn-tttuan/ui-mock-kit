<script lang="ts">
  // <details> opens and closes without JS, so the card also works on static document pages.
  // info: ⓘ beside the summary (outside it, so opening the popover does not fold the card).
  // dense: tighter padding (layout.dense sets it on every Card that does not say otherwise).
  import InfoTip from '../ui/InfoTip.svelte';
  import type { ContainerProps } from './types.ts';

  let { id, title, sub, open = true, dense = false, info, children }: ContainerProps<'Card'> = $props();
</script>

{#snippet card()}
  <details {id} {open} class:dense>
    <summary class:has-info={!!info}>
      <h3>{title}</h3>
      {#if sub}<span class="sub">{sub}</span>{/if}
    </summary>
    <div class="body">{@render children()}</div>
  </details>
{/snippet}

{#if info}
  <div class="with-info" class:dense>{@render card()}<span class="tip"><InfoTip text={info} label={title} /></span></div>
{:else}
  {@render card()}
{/if}

<style>
  details {
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--radius);
    scroll-margin-top: var(--s-5);
  }
  summary {
    display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--s-1) var(--s-3);
    padding: var(--s-4) var(--s-5);
    cursor: pointer; list-style: none;
  }
  summary::-webkit-details-marker { display: none; }
  summary::before {
    content: '▸'; color: var(--c-text-muted);
    transition: transform 0.15s;
  }
  details[open] > summary::before { transform: rotate(90deg); }
  details[open] > summary { border-bottom: 1px solid var(--c-border); }
  h3 { font-size: var(--fs-lg); }
  .with-info { position: relative; min-width: 0; }
  .tip { position: absolute; top: var(--s-4); right: var(--s-4); }
  summary.has-info { padding-right: calc(var(--s-5) + 2.2em); }
  .sub { font-size: var(--fs-sm); color: var(--c-text-muted); }
  .body { padding: var(--s-4) var(--s-5) var(--s-5); display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-4); }
  .dense > summary { padding: var(--s-2) var(--s-3); }
  .dense > summary.has-info { padding-right: calc(var(--s-3) + 2.2em); }
  .dense h3 { font-size: var(--fs-md); }
  .dense > .body { padding: var(--s-3); gap: var(--s-3); }
  .with-info.dense > .tip { top: var(--s-2); right: var(--s-2); }
  @media (max-width: 520px) { summary, .body { padding-inline: var(--s-4); } .dense > summary, .dense > .body { padding-inline: var(--s-3); } }
  @media (prefers-reduced-motion: reduce) { summary::before { transition: none; } }
</style>
