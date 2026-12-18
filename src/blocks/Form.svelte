<script lang="ts">
  import Card from '../ui/Card.svelte';
  import FormBody from './FormBody.svelte';
  import { usePage } from '../stores/page.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, source, submit, fields }: PropsOf<'Form'> = $props();

  const page = usePage();
  let sent = $state(0); // a new key = a fresh, empty form after a successful submit

  async function send(values: Record<string, string>) {
    // addRow persists to Postgres when the source is listed in page.persist (and shows the toast); a row the backend
    // refused is not added and its message stays in the form with the values.
    if (!source) {
      page.notify(`${submit}: đã gửi`);
    } else {
      const r = await page.addRow(source, values);
      if (!r.ok) return r.error;
    }
    sent++;
    return null;
  }
</script>

<Card {title}>
  {#key sent}<FormBody {fields} {submit} onsubmit={send} />{/key}
</Card>
