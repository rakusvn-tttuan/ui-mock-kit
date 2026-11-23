<script lang="ts">
  // <details> opens and closes without JS, so the card also works on static document pages.
  import type { ContainerProps } from './types.ts';

  let { id, title, sub, open = true, children }: ContainerProps<'Card'> = $props();
</script>

<details {id} {open}>
  <summary>
    <h3>{title}</h3>
    {#if sub}<span class="sub">{sub}</span>{/if}
  </summary>
  <div class="body">{@render children()}</div>
</details>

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
  .sub { font-size: var(--fs-sm); color: var(--c-text-muted); }
  .body { padding: var(--s-4) var(--s-5) var(--s-5); display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-4); }
  @media (max-width: 520px) { summary, .body { padding-inline: var(--s-4); } }
  @media (prefers-reduced-motion: reduce) { summary::before { transition: none; } }
</style>
