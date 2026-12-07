<script lang="ts">
  // Edit view of the page: the block tree rendered with the real components (page state provided, so
  // data-bound and practice blocks render) — click selects, drag moves, palette blocks drop in.
  import EditNode from './EditNode.svelte';
  import { inline } from '../lib/inline.ts';
  import { createPageState, providePage } from '../stores/page.ts';
  import type { Row } from '../stores/source.ts';
  import type { Path } from './model.ts';
  import type { Builder } from './state.svelte.ts';

  let { b, data }: { b: Builder; data: Record<string, Row[]> } = $props();

  // svelte-ignore state_referenced_locally
  providePage(createPageState(data));

  const pathOf = (key: string): Path => (key === '' ? [] : key.split('.').map(Number));
  const nodeEl = (e: Event) => (e.target as HTMLElement | null)?.closest?.('[data-node]') as HTMLElement | null;

  function onclick(e: MouseEvent) {
    // Edit mode: links, buttons and inputs of the blocks don't act; the click selects the innermost block.
    e.preventDefault();
    e.stopPropagation();
    const el = nodeEl(e);
    b.select(el ? pathOf(el.dataset.node!) : null);
  }

  function ondragstart(e: DragEvent) {
    const el = nodeEl(e);
    if (!el) return;
    b.drag = { kind: 'move', path: pathOf(el.dataset.node!) };
    e.dataTransfer?.setData('text/plain', el.dataset.node!);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }

  function ondragover(e: DragEvent) {
    if (!b.drag) return;
    const el = nodeEl(e);
    if (!el) { e.preventDefault(); b.hover = { key: 'end', where: 'after' }; return; }
    const path = pathOf(el.dataset.node!);
    if (!b.canDrop(path)) { b.hover = null; return; }
    e.preventDefault();
    b.hover = { key: el.dataset.node!, where: b.whereOver(el, e.clientY, el.dataset.container === '1') };
  }

  function ondrop(e: DragEvent) {
    e.preventDefault();
    const hover = b.hover;
    if (!hover) { b.drag = null; return; }
    b.dropOn(hover.key === 'end' ? 'end' : pathOf(hover.key), hover.where);
  }

  const ondragend = () => { b.drag = null; b.hover = null; };
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="canvas" onclickcapture={onclick} {ondragstart} {ondragover} {ondrop} {ondragend}>
  <header class="page-head">
    {#if b.spec.eyebrow}<div class="eyebrow">{b.spec.eyebrow}</div>{/if}
    <h1>{b.spec.title || 'Chưa có tiêu đề'}</h1>
    {#if b.spec.summary}<p class="muted">{@html inline(String(b.spec.summary))}</p>{/if}
  </header>
  <div class="body">
    {#each b.spec.body as node, i (i)}<EditNode {node} path={[i]} {b} />{/each}
  </div>
  <div class="end" class:active={b.hover?.key === 'end'}>
    {b.spec.body.length ? 'Thả vào đây để thêm vào cuối trang' : 'Trang trống — kéo block từ bảng bên trái vào đây'}
  </div>
</div>

<style>
  .canvas { max-width: 980px; margin: 0 auto; padding: var(--s-5) var(--s-5) 120px; }
  .page-head { margin-bottom: var(--s-5); display: grid; gap: var(--s-2); }
  .eyebrow { font-size: var(--fs-sm); color: var(--c-text-muted); text-transform: uppercase; letter-spacing: 0.04em; }
  h1 { font-size: var(--fs-2xl); }
  .body { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-6); }
  .end {
    margin-top: var(--s-5); padding: var(--s-5); text-align: center; border: 2px dashed var(--c-border);
    border-radius: var(--radius); color: var(--c-text-muted); font-size: var(--fs-sm);
  }
  .end.active { border-color: var(--c-primary); color: var(--c-primary); background: var(--c-info-bg); }
</style>
