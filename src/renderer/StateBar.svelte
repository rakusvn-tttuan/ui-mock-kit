<script lang="ts">
  // Reviewer toolbar: preview every UI state of the task without changing the spec,
  // plus where added rows go (database or browser memory) and a reset for saved rows.
  import type { Storage, ViewState } from '../stores/page.ts';

  let { value, onchange, storage, onreset }: {
    value: ViewState;
    onchange: (v: ViewState) => void;
    storage?: Storage;
    onreset?: () => void;
  } = $props();

  const states: ViewState[] = ['ready', 'loading', 'empty', 'error'];
  const labels: Record<Storage, string> = { memory: 'Lưu tạm (trình duyệt)', connecting: 'Đang kết nối DB…', db: 'Lưu vào Postgres' };
</script>

<div class="row">
  <div class="bar" role="group" aria-label="UI state">
    {#each states as s (s)}
      <button class:on={value === s} onclick={() => onchange(s)}>{s}</button>
    {/each}
  </div>
  {#if storage}
    <span class="storage" class:db={storage === 'db'}>{labels[storage]}</span>
    {#if storage === 'db' && onreset}
      <button class="reset" onclick={() => confirm('Xoá toàn bộ dữ liệu đã lưu của trang này?') && onreset()}>Xoá dữ liệu đã lưu</button>
    {/if}
  {/if}
</div>

<style>
  .row { display: flex; flex-wrap: wrap; gap: var(--s-3); align-items: center; margin-bottom: var(--s-4); font-size: var(--fs-sm); }
  .bar { display: inline-flex; gap: 2px; padding: 2px; border-radius: var(--radius-sm); background: var(--c-surface-2); }
  button { font: inherit; border: 0; background: none; color: var(--c-text-muted); padding: var(--s-1) var(--s-3); border-radius: var(--radius-sm); cursor: pointer; }
  .on { background: var(--c-surface); color: var(--c-text); box-shadow: var(--shadow); }
  .storage { padding: 1px 10px; border-radius: 999px; background: var(--c-neutral-bg); color: var(--c-neutral); }
  .storage.db { background: var(--c-success-bg); color: var(--c-success); }
  .reset { color: var(--c-danger); padding-inline: var(--s-2); }
</style>
