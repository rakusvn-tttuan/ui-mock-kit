<script lang="ts">
  import Text from '../ui/Text.svelte';
  import { paragraphs } from '../lib/inline.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { items }: PropsOf<'Steps'> = $props();
</script>

<ol>
  {#each items as step, i (i)}
    <li>
      <span class="n">{i + 1}</span>
      <div class="body" class:cap={step.src}>
        <b><Text text={step.title} /></b>
        {#if step.text}{#each paragraphs(step.text) as p, j (j)}<Text tag="p" text={p} />{/each}{/if}
        {#if step.code}<pre>{step.code}</pre>{/if}
        {#if step.src}<button type="button" class="shot" data-zoom aria-label="Phóng to {step.alt ?? step.title}"><img src={step.src} alt={step.alt ?? step.title} loading="lazy" /></button>{/if}
      </div>
    </li>
  {/each}
</ol>

<style>
  ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 0; }
  li { display: grid; grid-template-columns: 32px minmax(0, 1fr); gap: var(--s-3); position: relative; padding-bottom: var(--s-4); }
  /* Rail joining the step numbers. */
  li:not(:last-child)::before { content: ''; position: absolute; left: 15px; top: 32px; bottom: 0; width: 2px; background: var(--c-border); }
  .n {
    width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center;
    font: 700 var(--fs-sm) var(--font-mono); background: var(--c-primary); color: var(--c-primary-text);
  }
  .body { display: grid; gap: var(--s-1); padding-top: 4px; min-width: 0; max-width: var(--measure); }
  pre {
    margin: var(--s-1) 0 0; padding: 10px 14px; overflow-x: auto; font: 14px / 1.55 var(--font-mono);
    background: var(--c-code-bg); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  /* with a screenshot the text is its caption (evidence timeline) */
  .cap > :global(p) { font-size: var(--fs-sm); color: var(--c-text-muted); }
  .shot { justify-self: start; margin-top: var(--s-1); padding: 0; width: 100%; max-width: 420px; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface-2); cursor: zoom-in; overflow: hidden; }
  .shot:hover, .shot:focus-visible { border-color: var(--c-primary); outline: none; }
  .shot img { display: block; width: 100%; height: auto; }
</style>
