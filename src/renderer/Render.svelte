<script lang="ts">
  // Root island of a task page: owns the page state and renders the block tree.
  import { onMount } from 'svelte';
  import BlockNode from './BlockNode.svelte';
  import StateBar from './StateBar.svelte';
  import Callout from '../blocks/Callout.svelte';
  import { createPageState, providePage } from '../stores/page.ts';
  import type { Row } from '../stores/source.ts';
  import type { Node } from '../catalog/index.ts';

  let { body, data, task, persist = [], sourceParams = {}, stateBar = true }: {
    body: Node[];
    data: Record<string, Row[]>;
    task?: string;
    persist?: string[];
    /** page.sourceParams: extra query params per persisted source. */
    sourceParams?: Record<string, Record<string, string | number | boolean>>;
    /** Reviewer toolbar (layout.stateBar); false on live dashboards. */
    stateBar?: boolean;
  } = $props();

  const page = providePage(createPageState(data, { task, persist, params: sourceParams }));
  const { view, notice, storage } = page;
  // Pages without data sources are documents: no state preview, roomier rhythm.
  const isApp = Object.keys(data).length > 0;
  const persistent = !!task && persist.length > 0;

  onMount(() => { page.connect(); });
</script>

{#if isApp && stateBar}
  <StateBar value={$view} onchange={page.setView} storage={persistent ? $storage : undefined} onreset={page.resetSaved} />
{/if}

<div class="body" class:doc={!isApp}>
  {#if $view === 'loading'}
    {#each body as _, i (i)}<div class="skeleton"></div>{/each}
  {:else if $view === 'error'}
    <Callout tone="danger" text="Không tải được dữ liệu. Vui lòng thử lại." />
  {:else}
    {#each body as node, i (i)}<BlockNode {node} />{/each}
  {/if}
</div>

{#if $notice}<div class="toast" role="status">{$notice}</div>{/if}

<style>
  /* minmax(0, 1fr): wide tables/code scroll inside their block instead of stretching the page */
  .body { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-4); min-width: 0; }
  .doc { gap: var(--s-6); }
  .skeleton { height: 96px; border-radius: var(--radius); background: var(--c-surface-2); animation: pulse 1.2s infinite; }
  @keyframes pulse { 50% { opacity: 0.5; } }
  .toast {
    position: fixed; right: var(--s-4); bottom: var(--s-4);
    padding: var(--s-3) var(--s-4); border-radius: var(--radius-sm);
    background: var(--c-text); color: var(--c-bg); box-shadow: var(--shadow);
  }
</style>
