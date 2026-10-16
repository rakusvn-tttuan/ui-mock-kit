<script lang="ts">
  let { label, name, type = 'text', options = [], placeholder = '', value = $bindable(''), onchange }: {
    label?: string;
    name: string;
    type?: 'text' | 'email' | 'number' | 'date' | 'select' | 'textarea';
    options?: string[];
    placeholder?: string;
    value?: string;
    onchange?: (value: string) => void;
  } = $props();

  const emit = (e: Event) => onchange?.((e.currentTarget as HTMLInputElement).value);
</script>

<label>
  {#if label}<span>{label}</span>{/if}
  {#if type === 'select'}
    <select {name} bind:value onchange={emit}>
      <option value="">{placeholder || 'Tất cả'}</option>
      {#each options as o (o)}<option value={o}>{o}</option>{/each}
    </select>
  {:else if type === 'textarea'}
    <textarea {name} {placeholder} rows="3" bind:value oninput={emit}></textarea>
  {:else}
    <input {name} {type} {placeholder} bind:value oninput={emit} />
  {/if}
</label>

<style>
  label { display: grid; gap: var(--s-1); font-size: var(--fs-sm); }
  span { color: var(--c-text-muted); }
  input, select, textarea {
    font: inherit;
    font-size: var(--fs-md);
    color: var(--c-text);
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--radius-sm);
    padding: var(--s-2) var(--s-3);
  }
</style>
