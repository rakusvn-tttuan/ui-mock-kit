<script lang="ts">
  // Static story scene: each speaker gets an initial badge and a color (by order of first appearance);
  // lines without a speaker are narration.
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, lines }: PropsOf<'Dialogue'> = $props();

  const speakers = $derived([...new Set(lines.flatMap((l) => (l.who ? [l.who] : [])))]);
  const initial = (who: string) => who.trim().split(/\s+/).at(-1)!.charAt(0).toUpperCase();
</script>

<figure>
  {#if title}<figcaption>{title}</figcaption>{/if}
  {#each lines as line, i (i)}
    {#if line.who}
      <div class="line s{speakers.indexOf(line.who) % 4}">
        <span class="badge" aria-hidden="true">{initial(line.who)}</span>
        <div class="said">
          <b>{line.who}</b>
          <Text tag="p" text={line.text} />
        </div>
      </div>
    {:else}
      <Text tag="p" text={line.text} />
    {/if}
  {/each}
</figure>

<style>
  figure { display: grid; gap: var(--s-3); max-width: var(--measure); margin: 0; }
  figcaption { font-size: var(--fs-sm); font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--c-text-muted); }
  figure > :global(p) { font-style: italic; color: var(--c-text-muted); }
  .line { display: grid; grid-template-columns: 36px minmax(0, 1fr); gap: var(--s-3); align-items: start; }
  .badge {
    width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center;
    font: 700 var(--fs-md) var(--font-mono); color: var(--fg); background: var(--bg); border: 1px solid var(--fg);
  }
  .said {
    display: grid; gap: 2px; padding: var(--s-2) var(--s-3);
    background: var(--c-surface); border: 1px solid var(--c-border); border-left: 3px solid var(--fg);
    border-radius: 0 var(--radius-sm) var(--radius-sm) var(--radius-sm);
  }
  .said b { font-size: var(--fs-sm); color: var(--fg); }
  .s0 { --fg: var(--c-info); --bg: var(--c-info-bg); }
  .s1 { --fg: var(--c-success); --bg: var(--c-success-bg); }
  .s2 { --fg: var(--c-warn); --bg: var(--c-warn-bg); }
  .s3 { --fg: var(--c-neutral); --bg: var(--c-neutral-bg); }
</style>
