<script lang="ts">
  // Modal dialog on the native <dialog> (showModal: the page behind is inert, Esc closes, focus returns to the button
  // that opened it). Mount it to open, unmount to close; onclose = Esc, × or a click on the backdrop. The first field
  // (else the first button) of the body gets the focus; a tall body scrolls inside the dialog.
  import type { Snippet } from 'svelte';

  let { title, onclose, children }: { title: string; onclose: () => void; children: Snippet } = $props();

  const uid = $props.id();
  let dlg = $state<HTMLDialogElement>();
  let body = $state<HTMLElement>();
  let downOnBackdrop = false;

  $effect(() => {
    if (!dlg || dlg.open) return;
    const d = dlg;
    // unmounting does not run the dialog's own focus restore (only close() does), so give the focus back by hand,
    // to the button that opened it when it is still on the page
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    d.showModal();
    const first = body?.querySelector<HTMLElement>('input:not([type=hidden]):not([readonly]), select, textarea, button');
    first?.focus();
    return () => {
      if (d.open) d.close();
      queueMicrotask(() => { if (opener?.isConnected) opener.focus(); });
    };
  });
</script>

<dialog bind:this={dlg} aria-labelledby={`${uid}-t`} aria-modal="true"
  oncancel={(e) => { e.preventDefault(); onclose(); }}
  onclose={() => { if (dlg?.isConnected) onclose(); }}
  onpointerdown={(e) => { downOnBackdrop = e.target === dlg; }}
  onclick={(e) => { if (e.target === dlg && downOnBackdrop) onclose(); downOnBackdrop = false; }}>
  <div class="box">
    <header>
      <h2 id={`${uid}-t`}>{title}</h2>
      <button type="button" class="x" aria-label="Đóng" title="Đóng (Esc)" onclick={onclose}>×</button>
    </header>
    <div class="body" bind:this={body}>{@render children()}</div>
  </div>
</dialog>

<style>
  dialog {
    padding: 0; border: 1px solid var(--c-border); border-radius: var(--radius); box-shadow: var(--shadow);
    background: var(--c-surface); color: var(--c-text);
    width: min(34rem, calc(100vw - 2 * var(--s-4))); max-height: calc(100vh - 2 * var(--s-5));
  }
  dialog::backdrop { background: rgb(10 14 20 / 0.45); }
  .box { display: flex; flex-direction: column; max-height: calc(100vh - 2 * var(--s-5)); }
  header {
    display: flex; align-items: center; justify-content: space-between; gap: var(--s-3);
    padding: var(--s-3) var(--s-4); border-bottom: 1px solid var(--c-border);
  }
  h2 { margin: 0; font-size: var(--fs-md); font-weight: 600; }
  .x {
    font: inherit; font-size: var(--fs-lg); line-height: 1; color: var(--c-text-muted); background: none; border: 0;
    padding: var(--s-1) var(--s-2); border-radius: var(--radius-sm); cursor: pointer;
  }
  .x:hover { color: var(--c-text); background: var(--c-surface-2); }
  .x:focus-visible { outline: 2px solid var(--c-primary); }
  .body { padding: var(--s-4); overflow: auto; min-height: 0; }
</style>
