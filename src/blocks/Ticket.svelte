<script lang="ts">
  import Badge from '../ui/Badge.svelte';
  import ToneText from '../ui/ToneText.svelte';
  import { anchorOf } from '../catalog/index.ts';
  import type { ContainerProps } from './types.ts';

  let { ref, title, severity, tags = [], children }: ContainerProps<'Ticket'> = $props();
</script>

<article id={anchorOf({ c: 'Ticket', ref })} style:--stripe="var(--c-{severity.tone})">
  <header>
    <div class="tags">
      <span class="ref">{ref}</span>
      <Badge tone={severity.tone} text={severity.label} />
      {#each tags as tag, i (i)}<ToneText tone={tag.tone} text={tag.text} strong />{/each}
    </div>
    <h2>{title}</h2>
  </header>
  <div class="body">{@render children()}</div>
</article>

<style>
  article {
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--radius);
    overflow: hidden;
    scroll-margin-top: var(--s-5);
  }
  header {
    display: grid; gap: var(--s-2);
    padding: var(--s-5) var(--s-5) var(--s-4);
    border-top: 5px solid var(--stripe);
    border-bottom: 1px solid var(--c-border);
  }
  .tags { display: flex; flex-wrap: wrap; gap: var(--s-3); align-items: center; font-size: var(--fs-sm); }
  .ref { font-family: var(--font-mono); font-weight: 600; }
  h2 { font-size: var(--fs-xl); }
  .body { padding: var(--s-5); display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-5); }
  @media (max-width: 520px) { header, .body { padding-inline: var(--s-4); } }
</style>
