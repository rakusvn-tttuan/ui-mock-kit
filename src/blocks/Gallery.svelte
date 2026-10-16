<script lang="ts">
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { items, phone = false }: PropsOf<'Gallery'> = $props();

  let dialog: HTMLDialogElement;
  let zoomed = $state({ src: '', alt: '' });

  function open(src: string, alt: string) {
    zoomed = { src, alt };
    dialog.showModal();
  }
</script>

<div class="shots" class:phone>
  {#each items as item, i (i)}
    {@const alt = item.alt ?? item.tag ?? item.src}
    <figure>
      <button type="button" aria-label="Phóng to {alt}" onclick={() => open(item.src, alt)}>
        <img src={item.src} {alt} loading="lazy" />
      </button>
      {#if item.caption}
        <figcaption>{#if item.tag}<b>{item.tag}</b> {/if}<Text text={item.caption} /></figcaption>
      {/if}
    </figure>
  {/each}
</div>

<dialog bind:this={dialog} onclick={(e) => e.target === dialog && dialog.close()}>
  <form method="dialog"><button>Đóng</button></form>
  <img src={zoomed.src} alt={zoomed.alt} />
</dialog>

<style>
  .shots { display: grid; gap: 18px; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
  .phone { grid-template-columns: repeat(auto-fill, minmax(200px, 260px)); }
  figure { margin: 0; display: grid; gap: var(--s-2); align-content: start; }
  figure button { padding: 0; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface-2); cursor: zoom-in; overflow: hidden; }
  figure img { display: block; width: 100%; height: auto; }
  figcaption { font-size: var(--fs-sm); color: var(--c-text-muted); }
  figcaption b { color: var(--c-text); font-family: var(--font-mono); }
  dialog { border: 0; padding: 0; background: transparent; max-width: 96vw; max-height: 94vh; }
  dialog::backdrop { background: rgb(10 14 20 / 0.82); }
  dialog form { text-align: right; margin-bottom: var(--s-2); }
  dialog button { font: inherit; background: var(--c-surface); color: var(--c-text); border: 1px solid var(--c-border); border-radius: var(--radius-sm); padding: 4px 14px; cursor: pointer; }
  dialog img { display: block; max-width: 96vw; max-height: 88vh; border-radius: var(--radius-sm); }
</style>
