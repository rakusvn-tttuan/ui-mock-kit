<script lang="ts">
  import Card from '../ui/Card.svelte';
  import Field from '../ui/Field.svelte';
  import Button from '../ui/Button.svelte';
  import { usePage } from '../stores/page.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, source, submit, fields }: PropsOf<'Form'> = $props();

  const page = usePage();
  const empty = () => Object.fromEntries(fields.map((f) => [f.name, '']));
  let values = $state(empty());

  function onsubmit(e: SubmitEvent) {
    e.preventDefault();
    // addRow persists to Postgres when the source is listed in page.persist (and shows the toast).
    if (source) page.addRow(source, { ...values });
    else page.notify(`${submit}: đã gửi`);
    values = empty();
  }
</script>

<Card {title}>
  <form {onsubmit}>
    {#each fields as f (f.name)}
      <Field label={f.label} name={f.name} type={f.type} options={f.options} bind:value={values[f.name]} />
    {/each}
    <div><Button type="submit">{submit}</Button></div>
  </form>
</Card>

<style>
  form { display: grid; gap: var(--s-3); }
</style>
