<script lang="ts">
  import Badge from './Badge.svelte';
  import { format, toneOf, type Format } from '../lib/format.ts';

  // copy (format "code" only): a "Sao chép" button over the block (DetailPanel; table cells leave it off)
  let { value, as = 'text', copy = false }: { value: unknown; as?: Format; copy?: boolean } = $props();
  let copied = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  async function copyText(text: string) {
    try { await navigator.clipboard.writeText(text); } catch { return; }
    copied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = false), 1500);
  }
</script>

{#if as === 'badge'}
  <Badge tone={toneOf(value)} text={format(value)} />
{:else if as === 'code'}
  {#if value != null && value !== ''}
    {@const text = format(value, as)}
    {#if copy}
      <div class="mk-codew">
        <pre class="mk-code">{text}</pre>
        <button type="button" class="mk-copy" onclick={() => copyText(text)} aria-live="polite">{copied ? 'Đã chép' : 'Sao chép'}</button>
      </div>
    {:else}<pre class="mk-code">{text}</pre>{/if}
  {/if}
{:else}
  {format(value, as)}
{/if}

<style>
  /* format "code": whitespace / indentation kept, long lines wrap, tall values scroll */
  .mk-code {
    margin: 0; padding: var(--s-2) var(--s-3); max-height: 20em; overflow: auto;
    font-family: var(--font-mono); font-size: var(--fs-sm); line-height: 1.5; text-align: left;
    white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 2;
    background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm); color: var(--c-text);
  }
  .mk-codew { position: relative; }
  .mk-codew .mk-code { padding-right: 5.5em; }
  .mk-copy {
    position: absolute; top: var(--s-1); right: calc(var(--s-1) + 10px); padding: 0 var(--s-2); line-height: 1.8;
    font: inherit; font-size: var(--fs-sm); color: var(--c-text-muted); cursor: pointer;
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
    opacity: 0.85;
  }
  .mk-copy:hover, .mk-copy:focus-visible { opacity: 1; color: var(--c-text); }
  .mk-copy:focus-visible { outline: 2px solid var(--c-primary); outline-offset: 1px; }
</style>
