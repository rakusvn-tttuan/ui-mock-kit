<script lang="ts">
  // Renders one spec node. Child nodes are rendered here and handed to container blocks
  // as their `children` snippet, so blocks stay independent of the renderer.
  import Self from './BlockNode.svelte';
  import { registry } from './registry.ts';
  import type { Node } from '../catalog/index.ts';

  let { node }: { node: Node } = $props();

  // skin: this block renders with another skin of the project theme (CSS variables scoped by data-skin).
  const { c, children: kids, skin, ...blockProps } = node;
  const Block = registry[c];
</script>

{#snippet block()}
  {#if !Block}
    <!-- only in the page builder preview of an invalid spec: the build validates every block first -->
    <div class="mk-unknown">{c}</div>
  {:else if kids?.length}
    <Block {...blockProps}>
      {#each kids as child, i (i)}<Self node={child} />{/each}
    </Block>
  {:else}
    <Block {...blockProps} />
  {/if}
{/snippet}

{#if typeof skin === 'string'}
  <div class="mk-skin" data-skin={skin}>{@render block()}</div>
{:else}
  {@render block()}
{/if}
