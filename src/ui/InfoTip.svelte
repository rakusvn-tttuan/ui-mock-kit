<script lang="ts">
  // ⓘ button opening a popover with long guidance (project UI rules…). Native `popover`: works without JS
  // (static document pages); text uses the safe inline markup.
  import { inline, paragraphs } from '../lib/inline.ts';

  let { text, label = 'Thông tin' }: { text: string | string[]; label?: string } = $props();
  const uid = $props.id();
  const pid = `mk-info-${uid}`;
</script>

<button type="button" class="info" popovertarget={pid} aria-label={label} title={label}>ⓘ</button>
<div id={pid} popover class="pop" role="note">
  <div class="head"><strong>{label}</strong><button type="button" popovertarget={pid} popovertargetaction="hide" aria-label="Đóng">✕</button></div>
  {#each paragraphs(text) as p, i (i)}<p>{@html inline(p)}</p>{/each}
</div>

<style>
  .info {
    font: 600 var(--fs-sm) / 1 var(--font); width: 1.6em; height: 1.6em; padding: 0; flex: none;
    border: 1px solid var(--c-border); border-radius: 999px; background: var(--c-surface-2); color: var(--c-info);
    cursor: pointer; vertical-align: middle;
  }
  .info:hover { border-color: var(--c-info); }
  .pop {
    max-width: min(560px, calc(100vw - 32px)); max-height: min(70vh, 640px); overflow: auto;
    padding: var(--s-4) var(--s-5); border: 1px solid var(--c-border); border-radius: var(--radius);
    background: var(--c-surface); color: var(--c-text); box-shadow: 0 12px 40px rgb(0 0 0 / 0.25);
    font-size: var(--fs-md); line-height: 1.6;
  }
  .pop::backdrop { background: rgb(0 0 0 / 0.2); }
  .head { display: flex; justify-content: space-between; align-items: center; gap: var(--s-3); margin-bottom: var(--s-2); }
  .head button { border: 0; background: none; color: var(--c-text-muted); cursor: pointer; font-size: var(--fs-md); }
  p + p { margin-top: var(--s-2); }
</style>
