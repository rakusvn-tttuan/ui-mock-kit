<script lang="ts">
  // Only highlighted lines and "// comments" get a span; plain lines stay text (small static HTML).
  // The Copy button works through the layout's delegated script (data-copy), also on static pages.
  import type { PropsOf } from '../catalog/index.ts';

  let { code, file, add = [], del = [], copy = false, wrap = false }: PropsOf<'Code'> = $props();

  // Split each line into code + trailing "// comment" (only after whitespace, so URLs are safe).
  const lines = code.split('\n').map((line, i) => {
    const m = line.match(/^(.*?)((?:^|\s)\/\/.*)?$/)!;
    const kind = add.includes(i + 1) ? 'add' : del.includes(i + 1) ? 'del' : '';
    return { code: m[1], comment: m[2] ?? '', kind };
  });
</script>

<div data-code>
  {#if file || copy}
    <div class="head">
      {#if file}<span class="file">{file}</span>{/if}
      {#if copy}<button type="button" data-copy>Sao chép</button>{/if}
    </div>
  {/if}
  <pre class:wrap>{#each lines as l, i (i)}{#if l.kind}<span class={l.kind}>{l.code}</span>{:else}{l.code}{/if}{#if l.comment}<span class="cm">{l.comment}</span>{/if}{#if i < lines.length - 1}{'\n'}{/if}{/each}</pre>
</div>

<style>
  .head { display: flex; align-items: center; justify-content: space-between; gap: var(--s-2); margin-bottom: var(--s-1); }
  .file { font-family: var(--font-mono); font-size: var(--fs-sm); color: var(--c-text-muted); overflow-wrap: anywhere; }
  button { font: 600 13px var(--font); padding: 4px 12px; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface); color: var(--c-text); cursor: pointer; margin-left: auto; }
  button:hover { border-color: var(--c-primary); color: var(--c-primary); }
  pre {
    margin: 0; padding: 14px 16px; overflow-x: auto;
    font: 14px / 1.6 var(--font-mono);
    background: var(--c-code-bg); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .wrap { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
  .add { color: var(--c-success); font-weight: 600; }
  .del { color: var(--c-danger); }
  .cm { color: var(--c-text-muted); }
</style>
