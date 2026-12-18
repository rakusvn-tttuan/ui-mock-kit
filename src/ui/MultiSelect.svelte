<script lang="ts">
  // Pick several values: one toggle chip (a real checkbox, so Tab / Space work) per option, wrapping; picked values
  // not in the options (prefilled, or typed with allowCustom) are chips too. value = the picks joined with ", ".
  import { mergeOptions, splitList, toggleListValue } from '../lib/formfields.ts';

  let { label, name, options = [], value = $bindable(''), onchange, allowCustom = false, required = false, hint }: {
    label?: string;
    name: string;
    options?: string[];
    value?: string;
    onchange?: (value: string) => void;
    allowCustom?: boolean;
    required?: boolean;
    hint?: string;
  } = $props();

  const uid = $props.id();
  const picked = $derived(splitList(value));
  const all = $derived(mergeOptions(options, picked));
  let custom = $state('');

  function set(next: string) { value = next; onchange?.(next); }
  function addCustom() {
    const v = custom.trim();
    if (!v) return;
    set(toggleListValue(value, v, true));
    custom = '';
  }
</script>

<fieldset aria-describedby={hint ? `${uid}-hint` : undefined}>
  {#if label}<legend>{label}{#if required}<b aria-hidden="true"> *</b>{/if}<span class="n">{picked.length ? ` · ${picked.length}` : ''}</span></legend>{/if}
  <input type="hidden" {name} {value} />
  {#if all.length}
    <div class="chips">
      {#each all as o (o)}
        {@const on = picked.includes(o)}
        <label class="chip" class:on>
          <input type="checkbox" checked={on} onchange={(e) => set(toggleListValue(value, o, e.currentTarget.checked))} />
          <span>{o}</span>
        </label>
      {/each}
    </div>
  {:else if !allowCustom}
    <p class="empty">Chưa có lựa chọn</p>
  {/if}
  {#if allowCustom}
    <div class="add">
      <input type="text" bind:value={custom} placeholder="Giá trị khác…" aria-label={`Thêm giá trị cho ${label ?? name}`}
        onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } }} />
      <button type="button" onclick={addCustom} disabled={!custom.trim()}>Thêm</button>
    </div>
  {/if}
  {#if hint}<small id={`${uid}-hint`}>{hint}</small>{/if}
</fieldset>

<style>
  fieldset { display: grid; gap: var(--s-1); min-width: 0; margin: 0; padding: 0; border: 0; font-size: var(--fs-sm); }
  legend { padding: 0; margin-bottom: var(--s-1); color: var(--c-text-muted); }
  legend b { color: var(--c-danger); font-weight: 600; }
  .n { font-variant-numeric: tabular-nums; }
  .chips {
    display: flex; flex-wrap: wrap; gap: var(--s-1); max-height: 11em; overflow: auto;
    padding: var(--s-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface);
  }
  .chip {
    display: inline-flex; align-items: center; gap: var(--s-1); padding: 0 var(--s-2); line-height: 1.9; cursor: pointer;
    border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface-2); color: var(--c-text);
  }
  .chip.on { border-color: var(--c-primary); color: var(--c-primary); }
  .chip input { margin: 0; accent-color: var(--c-primary); }
  .chip:focus-within { outline: 2px solid var(--c-primary); outline-offset: 1px; }
  .chip input:focus-visible { outline: none; }
  .add { display: flex; gap: var(--s-2); }
  .add input {
    flex: 1; min-width: 0; font: inherit; color: var(--c-text); background: var(--c-surface);
    border: 1px solid var(--c-border); border-radius: var(--radius-sm); padding: var(--s-1) var(--s-2);
  }
  .add button {
    font: inherit; color: var(--c-text); background: var(--c-surface-2); cursor: pointer;
    border: 1px solid var(--c-border); border-radius: var(--radius-sm); padding: var(--s-1) var(--s-3);
  }
  .add button:disabled { opacity: 0.5; cursor: default; }
  .empty { margin: 0; color: var(--c-text-muted); }
  small { color: var(--c-text-muted); }
</style>
