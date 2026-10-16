<script lang="ts">
  // Zoom is handled by the layout (one <dialog> + a tiny delegated script on [data-zoom]),
  // so this block needs no JS and works on static (non-hydrated) document pages.
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { items, phone = false }: PropsOf<'Gallery'> = $props();
</script>

<div class="shots" class:phone>
  {#each items as item, i (i)}
    {@const alt = item.alt ?? item.tag ?? item.src}
    <figure>
      <button type="button" data-zoom aria-label="Phóng to {alt}">
        <img src={item.src} {alt} loading="lazy" />
      </button>
      {#if item.caption}
        <figcaption>{#if item.tag}<b>{item.tag}</b> {/if}<Text text={item.caption} /></figcaption>
      {/if}
    </figure>
  {/each}
</div>

<style>
  .shots { display: grid; gap: 18px; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
  .phone { grid-template-columns: repeat(auto-fill, minmax(200px, 260px)); }
  figure { margin: 0; display: grid; gap: var(--s-2); align-content: start; }
  button { padding: 0; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface-2); cursor: zoom-in; overflow: hidden; }
  img { display: block; width: 100%; height: auto; }
  figcaption { font-size: var(--fs-sm); color: var(--c-text-muted); }
  figcaption b { color: var(--c-text); font-family: var(--font-mono); }
</style>
