<script lang="ts">
  // Static iframe of an allowlisted page (EMBED_ALLOW): no JS needed, works on document pages.
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { src, title, height = 420, caption }: PropsOf<'Embed'> = $props();
</script>

<figure>
  <iframe {src} {title} style:height="{height}px" loading="lazy" referrerpolicy="no-referrer-when-downgrade"
    sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms"
    allow="fullscreen; geolocation"></iframe>
  {#if caption}<figcaption><Text text={caption} /></figcaption>{/if}
</figure>

<style>
  figure { margin: 0; display: grid; gap: var(--s-2); }
  iframe { width: 100%; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface-2); }
  figcaption { font-size: var(--fs-sm); color: var(--c-text-muted); }
</style>
