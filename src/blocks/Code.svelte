<script lang="ts">
  import type { PropsOf } from '../catalog/index.ts';

  let { code, file, add = [], del = [] }: PropsOf<'Code'> = $props();

  // Split each line into code + trailing "// comment" (only after whitespace, so URLs are safe).
  const lines = code.split('\n').map((line, i) => {
    const m = line.match(/^(.*?)((?:^|\s)\/\/.*)?$/)!;
    const kind = add.includes(i + 1) ? 'add' : del.includes(i + 1) ? 'del' : '';
    return { code: m[1], comment: m[2] ?? '', kind };
  });
</script>

<div>
  {#if file}<div class="file">{file}</div>{/if}
  <pre>{#each lines as l, i (i)}<span class={l.kind}>{l.code}</span>{#if l.comment}<span class="cm">{l.comment}</span>{/if}{'\n'}{/each}</pre>
</div>

<style>
  .file { font-family: var(--font-mono); font-size: var(--fs-sm); color: var(--c-text-muted); margin-bottom: var(--s-1); overflow-wrap: anywhere; }
  pre {
    margin: 0; padding: 14px 16px; overflow-x: auto;
    font: 14px / 1.6 var(--font-mono);
    background: var(--c-code-bg); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .add { color: var(--c-success); font-weight: 600; }
  .del { color: var(--c-danger); }
  .cm { color: var(--c-text-muted); }
</style>
