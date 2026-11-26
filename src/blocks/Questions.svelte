<script lang="ts">
  import Badge from '../ui/Badge.svelte';
  import Text from '../ui/Text.svelte';
  import type { PropsOf } from '../catalog/index.ts';

  let { items }: PropsOf<'Questions'> = $props();
</script>

<div class="qs">
  {#each items as item (item.id)}
    <div class="q">
      <div class="id">{item.id}</div>
      <div>
        <Text tag="p" text={item.q} />
        {#if item.why}<p class="why"><Text text={item.why} /></p>{/if}
        {#if item.rec}<p class="rec"><b>Đề xuất:</b> <Text text={item.rec} /></p>{/if}
        {#if item.answer}<p class="rec"><Badge tone="success" text="Đã chốt" /> <Text text={item.answer} /></p>{/if}
      </div>
    </div>
  {/each}
</div>

<style>
  .qs { display: grid; gap: 14px; }
  .q {
    display: grid; grid-template-columns: 48px 1fr; gap: 14px;
    padding: var(--s-4) 18px;
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .id { font: 600 17px var(--font-mono); color: var(--c-primary); }
  .why { margin-top: 6px; font-size: 15px; color: var(--c-text-muted); }
  .rec { margin-top: 6px; font-size: 15px; }
  .rec b { color: var(--c-success); }
  @media (max-width: 520px) { .q { grid-template-columns: 1fr; gap: var(--s-1); } }
</style>
