<script lang="ts">
  // Catalog playground: pick a block, change its props with generated controls or edit the JSON,
  // see it render at once. What you see is exactly the spec node to put in a page (`Chép spec`).
  import { onMount } from 'svelte';
  import Story from './Story.svelte';
  import { validateBlock, type Node } from '../catalog/index.ts';
  import type { Row } from '../stores/source.ts';
  import type { Control, Gallery, GalleryEntry } from './gallery.ts';

  let { gallery }: { gallery: Gallery } = $props();

  const entries = gallery.groups.flatMap((g) => g.entries);
  const byName = Object.fromEntries(entries.map((e) => [e.name, e]));
  const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
  const pretty = (value: unknown) => JSON.stringify(value, null, 2);

  let entry = $state.raw<GalleryEntry>(entries[0]);
  /** What the controls and the JSON box show; `live` is its last valid version, the one rendered. */
  let draft = $state.raw<Record<string, unknown>>(clone(entries[0].example.node));
  let live = $state.raw<Record<string, unknown>>(clone(entries[0].example.node));
  let data = $state.raw<Record<string, Row[]>>(clone(entries[0].example.data ?? {}));
  let jsonText = $state(pretty(entries[0].example.node));
  let dataText = $state(pretty(entries[0].example.data ?? {}));
  let errors = $state<string[]>([]);
  let find = $state('');
  let copied = $state(false);

  const compact = $derived(JSON.stringify(live));
  const storyKey = $derived(`${entry.name}|${compact}|${JSON.stringify(data)}`);
  const jsNote = { always: 'Cần JS (trang tự hydrate)', props: 'Chỉ cần JS khi bật tools', never: 'HTML tĩnh, không cần JS' };

  function open(name: string) {
    const next = byName[name];
    if (!next) return;
    entry = next;
    data = clone(next.example.data ?? {});
    dataText = pretty(data);
    apply(clone(next.example.node), true);
  }

  /** Validate a new version of the node; render it when valid, keep the last good render otherwise. */
  function apply(next: Record<string, unknown>, rewriteJson: boolean) {
    draft = next;
    if (rewriteJson) jsonText = pretty(next);
    errors = validateBlock(next, Object.keys(data));
    if (errors.length === 0) live = next;
  }

  function setProp(key: string, value: unknown) {
    const next = { ...draft };
    if (value === undefined || value === '' || (Array.isArray(value) && value.length === 0)) delete next[key];
    else next[key] = value;
    apply(next, true);
  }

  function parse(text: string, what: string): unknown {
    try {
      return JSON.parse(text);
    } catch (e) {
      errors = [`${what}: JSON chưa hợp lệ (${(e as Error).message})`];
      return undefined;
    }
  }

  function editJson(text: string) {
    jsonText = text;
    const next = parse(text, 'spec');
    if (next !== undefined) apply(next as Record<string, unknown>, false);
  }

  function editData(text: string) {
    dataText = text;
    const next = parse(text, 'data');
    if (next === undefined) return;
    data = next as Record<string, Row[]>;
    apply(draft, false);
  }

  function editNested(c: Control, text: string) {
    if (text.trim() === '') return setProp(c.key, undefined);
    const value = parse(text, c.key);
    if (value !== undefined) setProp(c.key, value);
  }

  function toggleFlag(c: Control, option: string, on: boolean) {
    const current = Array.isArray(draft[c.key]) ? (draft[c.key] as string[]) : [];
    // Keep the catalog's order, whatever order the boxes were ticked in.
    setProp(c.key, c.options!.filter((o) => (o === option ? on : current.includes(o))));
  }

  async function copy() {
    await navigator.clipboard?.writeText(compact);
    copied = true;
    setTimeout(() => (copied = false), 1500);
  }

  onMount(() => {
    const fromHash = () => open(decodeURIComponent(location.hash.slice(1)));
    fromHash();
    addEventListener('hashchange', fromHash);
    return () => removeEventListener('hashchange', fromHash);
  });
</script>

<div class="pg">
  <nav aria-label="Danh sách block">
    <input type="search" placeholder="Tìm block" aria-label="Tìm block" bind:value={find} />
    {#each gallery.groups as group (group.label)}
      {@const shown = group.entries.filter((e) => e.name.toLowerCase().includes(find.trim().toLowerCase()))}
      {#if shown.length}
        <div class="group">{group.label}</div>
        {#each shown as e (e.name)}
          <a href="#{e.name}" aria-current={e.name === entry.name ? 'page' : undefined}>{e.name}</a>
        {/each}
      {/if}
    {/each}
    {#if gallery.templates.length}
      <div class="group">Template (trang mẫu)</div>
      {#each gallery.templates as t (t.id)}<a href={t.href} title={t.title}>{t.id} ↗</a>{/each}
    {/if}
  </nav>

  <div class="main">
    <header>
      <h2>{entry.name}</h2>
      <p>{entry.doc}</p>
      <p class="sig"><code>{entry.signature.split(' — ')[0]}</code></p>
      <p class="facts">{jsNote[entry.js]} · spec gọn: {compact.length} ký tự</p>
    </header>

    <section class="preview" aria-label="Xem trước">
      {#key storyKey}
        <Story nodes={[live, ...(entry.example.with ?? [])] as Node[]} {data} />
      {/key}
    </section>

    {#if errors.length}
      <ul class="errors" role="alert">
        {#each errors as e (e)}<li>{e}</li>{/each}
        <li class="keep">Đang hiện bản hợp lệ gần nhất.</li>
      </ul>
    {/if}

    <div class="edit">
      <section aria-label="Tuỳ chọn">
        <h3>Tuỳ chọn</h3>
        {#each entry.controls as c (entry.name + c.key)}
          {@const value = draft[c.key]}
          <div class="control">
            <label for="pg-{c.key}">{c.key}{#if !c.required}<span class="opt">?</span>{/if}</label>
            {#if c.kind === 'boolean'}
              <input id="pg-{c.key}" type="checkbox" checked={value === true} onchange={(e) => setProp(c.key, e.currentTarget.checked ? true : c.required ? false : undefined)} />
            {:else if c.kind === 'enum'}
              <select id="pg-{c.key}" value={value ?? ''} onchange={(e) => setProp(c.key, e.currentTarget.value)}>
                {#if !c.required}<option value="">(không đặt)</option>{/if}
                {#each c.options ?? [] as o (o)}<option value={o}>{o}</option>{/each}
              </select>
            {:else if c.kind === 'flags'}
              <div class="flags" id="pg-{c.key}">
                {#each c.options ?? [] as o (o)}
                  <label><input type="checkbox" checked={Array.isArray(value) && value.includes(o)} onchange={(e) => toggleFlag(c, o, e.currentTarget.checked)} /> {o}</label>
                {/each}
              </div>
            {:else if c.kind === 'number'}
              <input id="pg-{c.key}" type="number" value={value ?? ''} oninput={(e) => setProp(c.key, e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value))} />
            {:else if c.kind === 'string'}
              <input id="pg-{c.key}" type="text" value={value ?? ''} oninput={(e) => setProp(c.key, e.currentTarget.value)} />
            {:else}
              <textarea id="pg-{c.key}" rows="3" spellcheck="false" value={value === undefined ? '' : JSON.stringify(value)} onchange={(e) => editNested(c, e.currentTarget.value)}></textarea>
            {/if}
            {#if c.hint}<small>{c.hint}</small>{/if}
          </div>
        {/each}
      </section>

      <section aria-label="Spec JSON">
        <div class="head">
          <h3>Spec</h3>
          <button type="button" onclick={copy}>{copied ? 'Đã chép' : 'Chép spec'}</button>
          <button type="button" onclick={() => open(entry.name)}>Về ví dụ gốc</button>
        </div>
        <textarea class="json" rows="16" spellcheck="false" aria-label="Spec JSON của block" value={jsonText} oninput={(e) => editJson(e.currentTarget.value)}></textarea>
        {#if entry.example.data}
          <h3>data của trang</h3>
          <textarea class="json" rows="8" spellcheck="false" aria-label="Data của trang" value={dataText} oninput={(e) => editData(e.currentTarget.value)}></textarea>
        {/if}
      </section>
    </div>
  </div>
</div>

<style>
  .pg { display: grid; grid-template-columns: 190px minmax(0, 1fr); gap: var(--s-5); align-items: start; }
  nav { position: sticky; top: var(--s-4); max-height: calc(100vh - var(--s-6)); overflow: auto; display: grid; gap: 2px; font-size: var(--fs-sm); }
  nav a { padding: 3px 10px; border-radius: var(--radius-sm); color: var(--c-text); text-decoration: none; font-family: var(--font-mono); }
  nav a:hover { background: var(--c-surface-2); }
  nav a[aria-current] { background: var(--c-info-bg); color: var(--c-info); font-weight: 600; }
  .group { margin-top: var(--s-3); font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: var(--c-text-muted); }

  .main { display: grid; gap: var(--s-4); min-width: 0; }
  header { display: grid; gap: var(--s-1); }
  h2 { font-size: var(--fs-xl); font-family: var(--font-mono); }
  h3 { font-size: var(--fs-sm); text-transform: uppercase; letter-spacing: 0.06em; color: var(--c-text-muted); }
  .sig { font-size: var(--fs-sm); }
  .facts { font-size: var(--fs-sm); color: var(--c-text-muted); }

  .preview { padding: var(--s-4); border: 1px dashed var(--c-border); border-radius: var(--radius); min-width: 0; }
  .errors { margin: 0; padding: var(--s-3) var(--s-4) var(--s-3) var(--s-6); border-radius: var(--radius-sm); background: var(--c-danger-bg); color: var(--c-danger); font: var(--fs-sm) / 1.6 var(--font-mono); }
  .keep { list-style: none; font-family: var(--font); color: var(--c-text-muted); }

  .edit { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: var(--s-5); align-items: start; }
  .edit section { display: grid; gap: var(--s-3); min-width: 0; }
  .control { display: grid; grid-template-columns: 7.5rem minmax(0, 1fr); gap: var(--s-1) var(--s-3); align-items: start; font-size: var(--fs-sm); }
  .control > label { font-family: var(--font-mono); padding-top: 5px; overflow-wrap: anywhere; }
  .control small { grid-column: 2; color: var(--c-text-muted); }
  .opt { color: var(--c-text-muted); }
  .control input[type='checkbox'] { justify-self: start; margin-top: 9px; accent-color: var(--c-primary); }
  .flags { display: flex; flex-wrap: wrap; gap: var(--s-1) var(--s-3); padding-top: 5px; }
  .flags input { accent-color: var(--c-primary); }
  input[type='text'], input[type='number'], input[type='search'], select, textarea {
    font: inherit; font-size: var(--fs-sm); min-width: 0; width: 100%; padding: 5px 8px; color: var(--c-text);
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  textarea { font-family: var(--font-mono); font-size: 13px; line-height: 1.5; resize: vertical; }
  .json { white-space: pre; overflow: auto; }
  .head { display: flex; gap: var(--s-2); align-items: center; }
  .head h3 { flex: 1; }
  button { font: inherit; font-size: var(--fs-sm); padding: 3px 10px; cursor: pointer; color: var(--c-text); background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm); }
  button:hover { border-color: var(--c-primary); color: var(--c-primary); }
  :focus-visible { outline: 2px solid var(--c-primary); outline-offset: 1px; }

  @media (max-width: 960px) {
    .pg, .edit { grid-template-columns: minmax(0, 1fr); }
    nav { position: static; max-height: 12rem; }
  }
</style>
