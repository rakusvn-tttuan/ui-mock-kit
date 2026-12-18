<script lang="ts">
  // The fields + buttons of a form, shared by the Form block and the DataTable action dialogs (not a catalog block).
  // Options of optionsFrom fields follow the live rows of their source. onsubmit gets the values to send (lib/formfields
  // submitValues) and resolves to an error message to show in the form, or null when done.
  import Field from '../ui/Field.svelte';
  import Button from '../ui/Button.svelte';
  import { usePage } from '../stores/page.ts';
  import { distinctValues, initialValues, mergeOptions, missingRequired, submitValues } from '../lib/formfields.ts';
  import type { FormField } from '../catalog/index.ts';

  let { fields, row, submit, confirm, tone, oncancel, onsubmit }: {
    fields: FormField[];
    /** prefill: the clicked row (field name = row key, value {key} placeholders) */
    row?: Record<string, unknown>;
    submit: string;
    /** text above the fields (confirm dialogs) */
    confirm?: string;
    tone?: 'danger';
    oncancel?: () => void;
    onsubmit: (values: Record<string, string>) => Promise<string | null>;
  } = $props();

  const page = usePage();
  // svelte-ignore state_referenced_locally
  let values = $state(initialValues(fields, row));
  let error = $state('');
  let busy = $state(false);

  // re-derive options when a source the fields read from changes (rows arrive after connect / a poll)
  let tick = $state(0);
  $effect(() => {
    const used = [...new Set(fields.flatMap((f) => (f.optionsFrom ? [f.optionsFrom.source] : [])))];
    const stops = used.flatMap((s) => (page.sources[s] ? [page.sources[s].all.listen(() => tick++)] : []));
    return () => stops.forEach((stop) => stop());
  });
  const optionsOf = (f: FormField) => {
    void tick;
    if (!f.optionsFrom) return f.options ?? [];
    const rows = page.sources[f.optionsFrom.source]?.all.get() ?? [];
    return mergeOptions(f.options, distinctValues(rows, f.optionsFrom.key));
  };

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    const missing = missingRequired(fields, values);
    if (missing.length) { error = `Cần nhập: ${missing.map((f) => f.label).join(', ')}`; return; }
    busy = true;
    error = '';
    try {
      error = (await onsubmit(submitValues(fields, values))) ?? '';
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      busy = false;
    }
  }
</script>

<form onsubmit={send} aria-busy={busy}>
  {#if confirm}<p class="confirm">{confirm}</p>{/if}
  {#each fields as f (f.name)}
    {#if !f.hidden}
      <Field label={f.label} name={f.name} type={f.type} options={optionsOf(f)} allowCustom={f.allowCustom}
        required={f.required} readonly={f.readonly} hint={f.hint} bind:value={values[f.name]} />
    {/if}
  {/each}
  {#if error}<p class="error" role="alert">{error}</p>{/if}
  <!-- in a dialog Huỷ comes first, so a confirm dialog opens with the focus on it, not on the action -->
  <div class="actions" class:end={!!oncancel}>
    {#if oncancel}<Button variant="ghost" onclick={oncancel}>Huỷ</Button>{/if}
    <Button type="submit" variant={tone === 'danger' ? 'danger' : 'primary'} disabled={busy}>{busy ? 'Đang gửi…' : submit}</Button>
  </div>
</form>

<style>
  form { display: grid; gap: var(--s-3); }
  .confirm { margin: 0; }
  .error {
    margin: 0; padding: var(--s-2) var(--s-3); border-radius: var(--radius-sm); font-size: var(--fs-sm);
    color: var(--c-danger); background: var(--c-danger-bg); border: 1px solid var(--c-danger);
  }
  .actions { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .actions.end { justify-content: flex-end; }
</style>
