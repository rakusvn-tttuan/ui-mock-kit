<script lang="ts">
  // open set (true / false) → collapsible: <details> with the h2 as summary, works without JS and follows
  // the frame's "Mở hết / Đóng hết". A tab Section cannot collapse (layoutErrors refuses it).
  // info in a collapsible section sits beside the summary (outside it, so the popover does not fold it).
  // icon / color: flat icon before the title in the section colour (the artifact frame reuses it for the tab and Mục lục).
  import InfoTip from '../ui/InfoTip.svelte';
  import { colorValue, iconSvg } from '../lib/icons.ts';
  import type { ContainerProps } from './types.ts';

  let { id, title, info, open, icon, color, children }: ContainerProps<'Section'> = $props();
  const svg = $derived(iconSvg(icon));
  const tint = $derived(colorValue(color));
</script>

{#snippet mark()}{#if svg}<span class="mk-icw" style:color={tint}>{@html svg}</span>{/if}{/snippet}

{#snippet folding()}
  <details {id} {open} class="mk-sec">
    <summary class:has-info={!!info}><h2>{@render mark()}{title}</h2></summary>
    <div class="body">{@render children()}</div>
  </details>
{/snippet}

{#if open === undefined}
  <section {id}>
    <h2>{@render mark()}{title}{#if info}{' '}<InfoTip text={info} label={title} />{/if}</h2>
    <div class="body">{@render children()}</div>
  </section>
{:else if info}
  <div class="with-info">{@render folding()}<span class="tip"><InfoTip text={info} label={title} /></span></div>
{:else}
  {@render folding()}
{/if}

<style>
  section, details { scroll-margin-top: var(--s-5); min-width: 0; }
  h2 { font-size: var(--fs-xl); margin-bottom: var(--s-4); }
  .body { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-3); }
  summary { display: flex; align-items: baseline; gap: var(--s-2); cursor: pointer; list-style: none; }
  summary::-webkit-details-marker { display: none; }
  summary::before { content: '▸'; font-size: var(--fs-lg); color: var(--c-text-muted); transition: transform 0.15s; }
  details[open] > summary::before { transform: rotate(90deg); }
  summary h2 { margin-bottom: 0; }
  .mk-icw { display: inline-flex; margin-right: 0.4em; color: var(--c-primary); vertical-align: -0.12em; }
  .mk-icw :global(.mk-ico) { width: 1em; height: 1em; }
  details[open] > summary { margin-bottom: var(--s-4); }
  summary:hover h2 { color: var(--c-primary); }
  summary.has-info { padding-right: 2.2em; }
  .with-info { position: relative; min-width: 0; }
  .tip { position: absolute; top: 0.2em; right: 0; }
  @media (prefers-reduced-motion: reduce) { summary::before { transition: none; } }
</style>
