<script lang="ts">
  import type { PropsOf } from '../catalog/index.ts';

  let { title, text }: PropsOf<'Terminal'> = $props();

  // "$ cmd" = command, "! msg" = error, anything else = output.
  const lines = text.split('\n').map((l) =>
    l.startsWith('$ ') ? { kind: 'cmd', t: l.slice(2) } : l.startsWith('! ') ? { kind: 'err', t: l.slice(2) } : { kind: 'out', t: l });
</script>

<figure>
  {#if title}<figcaption>{title}</figcaption>{/if}
  <pre>{#each lines as l, i (i)}<span class={l.kind}>{#if l.kind === 'cmd'}<span class="ps">$ </span>{/if}{l.t}</span>{'\n'}{/each}</pre>
</figure>

<style>
  figure { margin: 0; }
  figcaption { font: 600 var(--fs-sm) var(--font-mono); color: var(--c-text-muted); margin-bottom: var(--s-1); }
  /* Always dark, like a real terminal, in both themes. */
  pre {
    margin: 0; padding: 14px 16px; overflow-x: auto; font: 14px / 1.6 var(--font-mono);
    background: var(--c-term-bg); color: var(--c-term-text); border-radius: var(--radius-sm);
  }
  .cmd { color: var(--c-term-cmd); font-weight: 600; }
  .ps { color: var(--c-term-prompt); }
  .err { color: var(--c-term-err); }
  .out { color: var(--c-term-text); }
</style>
