<script lang="ts">
  // Renders one spec node; recurses for Grid (the only layout block).
  import Self from './BlockNode.svelte';
  import { registry } from './registry.ts';
  import type { Node } from '../catalog/index.ts';

  let { node }: { node: Node } = $props();

  const { c, ...blockProps } = node;
  const Block = c === 'Grid' ? null : registry[c];
  const children = (blockProps.children ?? []) as Node[];
</script>

{#if Block}
  <Block {...blockProps} />
{:else}
  <div class="grid" style:--cols={blockProps.cols ?? 2}>
    {#each children as child, i (i)}<Self node={child} />{/each}
  </div>
{/if}

<style>
  .grid { display: grid; gap: var(--s-4); grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); }
  @media (max-width: 720px) { .grid { grid-template-columns: 1fr; } }
</style>
