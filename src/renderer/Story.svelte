<script lang="ts">
  // One playground preview: its own page state (data sources, toast), like a tiny page.
  // Remounted by the playground whenever the spec changes, so blocks always start from their props.
  import BlockNode from './BlockNode.svelte';
  import { createPageState, providePage } from '../stores/page.ts';
  import type { Row } from '../stores/source.ts';
  import type { Node } from '../catalog/index.ts';

  let { nodes, data }: { nodes: Node[]; data: Record<string, Row[]> } = $props();

  const { notice } = providePage(createPageState(data));
</script>

<div class="story">
  {#each nodes as node, i (i)}<BlockNode {node} />{/each}
</div>
{#if $notice}<div class="toast" role="status">{$notice}</div>{/if}

<style>
  .story { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--s-4); min-width: 0; }
  .toast {
    position: fixed; right: var(--s-4); bottom: var(--s-4); z-index: 40;
    padding: var(--s-3) var(--s-4); border-radius: var(--radius-sm);
    background: var(--c-text); color: var(--c-bg); box-shadow: var(--shadow);
  }
</style>
