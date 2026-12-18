<script lang="ts">
  // One form field generated from the catalog's JSON Schema: text, number, switch, choice, list of items,
  // nested object, or raw JSON for shapes a form would hide (tuples, records, tables of cells).
  // An optional field left empty is removed from the spec (onchange(undefined)).
  import Self from './SchemaField.svelte';
  import { sampleOf, type JSchema } from './schema.ts';

  let { schema, value, name, required = false, onchange, depth = 0 }: {
    schema: JSchema; value: unknown; name: string; required?: boolean; onchange: (v: unknown) => void; depth?: number;
  } = $props();

  const LONG = new Set(['text', 'code', 'task', 'why', 'summary', 'caption', 'note', 'q', 'sub', 'goal', 'cmd', 'out', 'mermaid']);
  const isStr = (s?: JSchema) => s?.type === 'string' && !s.enum;
  const isTextUnion = (s: JSchema) => !!s.anyOf && s.anyOf.length === 2 && isStr(s.anyOf[0]) && s.anyOf[1].type === 'array' && isStr(s.anyOf[1].items);

  const kind = $derived.by(() => {
    const s = schema;
    if (s.enum) return 'enum';
    if (s.anyOf) return isTextUnion(s) ? 'paragraphs' : 'json';
    if (s.oneOf || s.const !== undefined) return 'json';
    if (s.type === 'string') return 'string';
    if (s.type === 'integer' || s.type === 'number') return 'number';
    if (s.type === 'boolean') return 'boolean';
    if (s.type === 'array' && !s.prefixItems && s.items) {
      if (isStr(s.items)) return 'lines';
      if (s.items.type === 'integer' || s.items.type === 'number') return 'numbers';
      if (s.items.type === 'object' && s.items.properties) return 'list';
    }
    if (s.type === 'object' && s.properties && Object.keys(s.properties).length) return 'object';
    return 'json';
  });

  const label = $derived(`${name}${required ? ' *' : ''}`);
  const help = $derived(schema.description && !/^(string|Block|Tone|Format|Field\[)/.test(schema.description) ? schema.description : '');
  const set = (v: unknown) => onchange(v === '' && !required ? undefined : v);

  // raw JSON editing keeps the text while it does not parse
  let draft = $state<string | null>(null);
  let jsonError = $state('');
  const jsonText = $derived(draft ?? (value === undefined ? '' : JSON.stringify(value, null, 2)));
  function onjson(text: string) {
    draft = text;
    if (!text.trim()) { jsonError = ''; draft = null; return onchange(undefined); }
    try { const v = JSON.parse(text); jsonError = ''; onchange(v); } catch (e) { jsonError = (e as Error).message; }
  }

  const items = $derived(Array.isArray(value) ? value : []);
  const props = $derived(schema.properties ?? {});
  const obj = $derived((value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown>);
  function setKey(k: string, v: unknown) {
    const next = { ...obj, [k]: v };
    if (v === undefined) delete next[k];
    onchange(next);
  }
  function setItem(i: number, v: unknown) { const next = [...items]; next[i] = v; onchange(next); }
  function moveItem(i: number, by: number) {
    const j = i + by;
    if (j < 0 || j >= items.length) return;
    const next = [...items];
    [next[i], next[j]] = [next[j], next[i]];
    onchange(next);
  }
  const removeItem = (i: number) => { const next = items.filter((_, k) => k !== i); onchange(next.length || required ? next : undefined); };
  const addItem = () => onchange([...items, sampleOf(schema.items ?? {}, name)]);
  const itemLabel = (it: unknown, i: number) => {
    const o = (it ?? {}) as Record<string, unknown>;
    const t = o.title ?? o.label ?? o.q ?? o.name ?? o.id ?? o.text ?? o.key;
    return `${i + 1}. ${typeof t === 'string' ? t.slice(0, 40) : ''}`;
  };
</script>

<div class="field" class:nested={depth > 0}>
  {#if kind === 'boolean'}
    <label class="check"><input type="checkbox" checked={value === true} onchange={(e) => set(e.currentTarget.checked ? true : required ? false : undefined)} /> {label}</label>
  {:else}
    <label class="name" for="f-{name}-{depth}">{label}</label>
  {/if}
  {#if help}<div class="help">{help}</div>{/if}

  {#if kind === 'enum'}
    <select id="f-{name}-{depth}" value={value ?? ''} onchange={(e) => set(e.currentTarget.value === '' ? '' : (typeof schema.enum![0] === 'number' ? Number(e.currentTarget.value) : e.currentTarget.value))}>
      {#if !required}<option value="">—</option>{/if}
      {#each schema.enum ?? [] as opt (opt)}<option value={opt}>{opt}</option>{/each}
    </select>
  {:else if kind === 'string'}
    {#if LONG.has(name) || (typeof value === 'string' && value.includes('\n'))}
      <textarea id="f-{name}-{depth}" rows={name === 'code' ? 8 : 3} class:mono={name === 'code'} value={value ?? ''} oninput={(e) => set(e.currentTarget.value)}></textarea>
    {:else}
      <input id="f-{name}-{depth}" value={value ?? ''} oninput={(e) => set(e.currentTarget.value)} />
    {/if}
  {:else if kind === 'number'}
    <input id="f-{name}-{depth}" type="number" min={schema.minimum} max={schema.maximum && schema.maximum < 1e9 ? schema.maximum : undefined} step={schema.type === 'integer' ? 1 : 'any'}
      value={value ?? ''} oninput={(e) => set(e.currentTarget.value === '' ? '' : Number(e.currentTarget.value))} />
  {:else if kind === 'paragraphs'}
    <textarea id="f-{name}-{depth}" rows="4" value={Array.isArray(value) ? value.join('\n\n') : (value ?? '')}
      oninput={(e) => { const parts = e.currentTarget.value.split(/\n\s*\n/); set(parts.length > 1 ? parts : parts[0]); }}></textarea>
    <div class="help">Dòng trống = đoạn mới. Markup: `code`, **đậm**, [nhãn](#neo)</div>
  {:else if kind === 'lines'}
    <textarea id="f-{name}-{depth}" rows="3" value={items.join('\n')}
      oninput={(e) => { const lines = e.currentTarget.value.split('\n'); onchange(lines.length === 1 && lines[0] === '' && !required ? undefined : lines); }}></textarea>
    <div class="help">Mỗi dòng một mục</div>
  {:else if kind === 'numbers'}
    <input id="f-{name}-{depth}" value={items.join(', ')} placeholder="1, 2, 3"
      oninput={(e) => { const v = e.currentTarget.value.split(/[,\s]+/).filter(Boolean).map(Number).filter((n) => !Number.isNaN(n)); onchange(v.length || required ? v : undefined); }} />
  {:else if kind === 'list'}
    <div class="list">
      {#each items as it, i (i)}
        <details class="item" open={items.length <= 3}>
          <summary>
            <span>{itemLabel(it, i)}</span>
            <span class="tools">
              <button type="button" title="Lên" onclick={(e) => { e.preventDefault(); moveItem(i, -1); }}>↑</button>
              <button type="button" title="Xuống" onclick={(e) => { e.preventDefault(); moveItem(i, 1); }}>↓</button>
              <button type="button" title="Xoá" onclick={(e) => { e.preventDefault(); removeItem(i); }}>✕</button>
            </span>
          </summary>
          <Self schema={schema.items!} value={it} name="item" required onchange={(v) => setItem(i, v)} depth={depth + 1} />
        </details>
      {/each}
      <button type="button" class="add" onclick={addItem}>+ Thêm mục</button>
    </div>
  {:else if kind === 'object'}
    <div class="object">
      {#each Object.entries(props) as [k, s] (k)}
        <Self schema={s} value={obj[k]} name={k} required={(schema.required ?? []).includes(k)} onchange={(v) => setKey(k, v)} depth={depth + 1} />
      {/each}
    </div>
  {:else if kind === 'json'}
    <textarea id="f-{name}-{depth}" class="mono" rows={Math.min(14, Math.max(3, jsonText.split('\n').length))} value={jsonText}
      oninput={(e) => onjson(e.currentTarget.value)} onblur={() => { if (!jsonError) draft = null; }}></textarea>
    {#if jsonError}<div class="err">JSON lỗi: {jsonError}</div>{:else}<div class="help">JSON</div>{/if}
  {/if}
</div>

<style>
  .field { display: grid; gap: 4px; min-width: 0; }
  .name, .check { font-size: 13px; font-weight: 600; font-family: var(--font-mono); }
  .check { display: flex; gap: var(--s-2); align-items: center; }
  .help { font-size: 12px; color: var(--c-text-muted); line-height: 1.4; }
  .err { font-size: 12px; color: var(--c-danger); }
  input, select, textarea {
    font: inherit; font-size: var(--fs-sm); width: 100%; padding: 4px var(--s-2);
    border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface); color: var(--c-text);
  }
  input[type='checkbox'] { width: auto; }
  textarea { resize: vertical; line-height: 1.5; }
  .mono { font-family: var(--font-mono); font-size: 12px; }
  .object { display: grid; gap: var(--s-3); padding-left: var(--s-2); border-left: 2px solid var(--c-surface-2); }
  .nested > .object { padding-left: 0; border: 0; }
  .list { display: grid; gap: var(--s-2); }
  .item { border: 1px solid var(--c-border); border-radius: var(--radius-sm); padding: var(--s-1) var(--s-2) var(--s-2); }
  summary { display: flex; justify-content: space-between; gap: var(--s-2); cursor: pointer; font-size: 13px; }
  .tools { display: flex; gap: 2px; }
  .tools button, .add {
    font: inherit; font-size: 12px; padding: 0 6px; border: 1px solid var(--c-border); border-radius: var(--radius-sm);
    background: var(--c-surface); color: var(--c-text); cursor: pointer;
  }
  .add { justify-self: start; padding: 2px var(--s-2); }
</style>
