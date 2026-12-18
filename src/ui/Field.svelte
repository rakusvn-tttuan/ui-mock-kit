<script lang="ts">
  // One labelled input. select: a blank first option (placeholder, default 'Tất cả', for FilterBar) unless required;
  // allowCustom turns it into a text box with the options as suggestions. multiselect: see MultiSelect (value = one
  // ", "-joined string). readonly: shown as plain read-only text. hint: small help text under the input.
  import MultiSelect from './MultiSelect.svelte';
  import type { FieldType } from '../lib/formfields.ts';

  let {
    label, name, type = 'text', options = [], placeholder = '', value = $bindable(''), onchange,
    allowCustom = false, required = false, readonly = false, hint,
  }: {
    label?: string;
    name: string;
    type?: FieldType;
    options?: string[];
    placeholder?: string;
    value?: string;
    onchange?: (value: string) => void;
    allowCustom?: boolean;
    required?: boolean;
    readonly?: boolean;
    hint?: string;
  } = $props();

  const uid = $props.id();
  const hintId = $derived(hint ? `${uid}-hint` : undefined);
  // a prefilled value missing from the options is still shown (and kept) rather than silently dropped
  const opts = $derived(value && type === 'select' && !options.includes(value) ? [value, ...options] : options);
  const emit = (e: Event) => onchange?.((e.currentTarget as HTMLInputElement).value);
</script>

{#if type === 'multiselect' && !readonly}
  <MultiSelect {label} {name} {options} {allowCustom} {required} {hint} bind:value {onchange} />
{:else}
  <label>
    {#if label}<span class="lbl">{label}{#if required}<b aria-hidden="true"> *</b>{/if}</span>{/if}
    {#if readonly}
      {#if type === 'textarea'}
        <textarea {name} rows="3" readonly aria-describedby={hintId} {value}></textarea>
      {:else}
        <input {name} type="text" readonly aria-describedby={hintId} {value} />
      {/if}
    {:else if type === 'select' && allowCustom}
      <input {name} type="text" list={`${uid}-list`} {placeholder} {required} aria-describedby={hintId} autocomplete="off" bind:value oninput={emit} />
      <datalist id={`${uid}-list`}>{#each options as o (o)}<option value={o}></option>{/each}</datalist>
    {:else if type === 'select'}
      <select {name} {required} aria-describedby={hintId} bind:value onchange={emit}>
        {#if required}<option value="" disabled>{placeholder || 'Chọn…'}</option>
        {:else}<option value="">{placeholder || 'Tất cả'}</option>{/if}
        {#each opts as o (o)}<option value={o}>{o}</option>{/each}
      </select>
    {:else if type === 'textarea'}
      <textarea {name} {placeholder} {required} aria-describedby={hintId} rows="3" bind:value oninput={emit}></textarea>
    {:else}
      <input {name} {type} {placeholder} {required} aria-describedby={hintId} bind:value oninput={emit} />
    {/if}
    {#if hint}<small id={hintId}>{hint}</small>{/if}
  </label>
{/if}

<style>
  label { display: grid; gap: var(--s-1); font-size: var(--fs-sm); }
  .lbl { color: var(--c-text-muted); }
  .lbl b { color: var(--c-danger); font-weight: 600; }
  small { color: var(--c-text-muted); font-size: var(--fs-sm); }
  input, select, textarea {
    font: inherit;
    font-size: var(--fs-md);
    color: var(--c-text);
    background: var(--c-surface);
    border: 1px solid var(--c-border);
    border-radius: var(--radius-sm);
    padding: var(--s-2) var(--s-3);
  }
  [readonly] { background: var(--c-surface-2); color: var(--c-text-muted); }
</style>
