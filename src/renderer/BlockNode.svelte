<script lang="ts">
  // Renders one spec node. Child nodes are rendered here and handed to container blocks
  // as their `children` snippet, so blocks stay independent of the renderer.
  import Self from './BlockNode.svelte';
  import { registry } from './registry.ts';
  import type { Node } from '../catalog/index.ts';

  let { node }: { node: Node } = $props();

  const { c, children: kids, ...blockProps } = node;
  const Block = registry[c];
</script>

{#if kids?.length}
  <Block {...blockProps}>
    {#each kids as child, i (i)}<Self node={child} />{/each}
  </Block>
{:else}
  <Block {...blockProps} />
{/if}
