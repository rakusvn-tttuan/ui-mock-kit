<script lang="ts">
  let { tone = 'neutral', text }: {
    tone?: 'success' | 'warn' | 'danger' | 'info' | 'neutral';
    text: string;
  } = $props();
</script>

<span class={tone}>{text}</span>

<style>
  span {
    display: inline-block;
    padding: 0 var(--s-2);
    border-radius: 999px;
    font-size: var(--fs-sm);
    background: var(--c-surface-2);
    color: var(--c-text-muted);
  }
  .success { color: var(--c-success); }
  .warn { color: var(--c-warn); }
  .danger { color: var(--c-danger); }
  .info { color: var(--c-info); }
</style>
