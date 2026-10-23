<script lang="ts">
  // Practice: find the first failing item of an ordered list by testing items. Item 0 is known good,
  // the last known bad; every test narrows the suspect range (src/lib/bisect.ts).
  import Text from '../ui/Text.svelte';
  import { initBisect, isDone, mark, midpoint, optimalTests, suspects, testAt, type BisectState } from '../lib/bisect.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, task, items, firstBad, skip = [], verb = 'Chạy test' }: PropsOf<'Bisect'> = $props();

  const n = items.length;
  const bad = items.findIndex((it) => it.id === firstBad);
  const skipIdx = skip.map((id) => items.findIndex((it) => it.id === id));
  // Few items: wide cells with labels; many (commits): a compact strip.
  const compact = n > 12;

  let s = $state<BisectState>(initBisect(n));
  let selected = $state<number | null>(null);
  let log = $state<string[]>([]);
  let tests = $state(0);
  let verdict = $state<{ ok: boolean; text: string } | null>(null);

  const left = $derived(suspects(s).length);
  const next = $derived(midpoint(s));
  const done = $derived(isDone(s));

  function stateOf(i: number) {
    if (i <= s.good) return 'good';
    if (i >= s.bad) return 'bad';
    return s.skipped.includes(i) ? 'skip' : 'suspect';
  }

  function run() {
    if (selected === null) return;
    const i = selected;
    const result = testAt(i, bad, skipIdx);
    tests++;
    s = mark(s, i, result);
    const word = result === 'good' ? 'PASS → good' : result === 'bad' ? 'FAIL → bad' : 'không chạy được → skip';
    log = [...log, `$ test ${items[i].label}  →  ${word}`, `  còn ${suspects(s).length} phần tử nghi ngờ`];
    verdict = null;
  }

  function answer() {
    if (selected === null) return;
    const i = selected;
    if (i !== bad) {
      const why = i <= s.good ? 'phần tử này đã test là good' : i > s.bad ? 'đã có phần tử trước nó bị lỗi' : 'nó không phải chỗ lỗi bắt đầu';
      verdict = { ok: false, text: `Chưa đúng: ${why}.` };
    } else if (!done || s.bad !== bad) {
      verdict = { ok: false, text: `Đúng là nó, nhưng chưa đủ bằng chứng: còn ${left} phần tử nghi ngờ. Test tiếp để chứng minh.` };
    } else {
      verdict = { ok: true, text: `Đạt: ${items[i].label} là phần tử lỗi đầu tiên, sau ${tests} lần test (tối ưu ≈ ${optimalTests(n)}).` };
    }
  }

  function reset() {
    s = initBisect(n);
    selected = null;
    log = [];
    tests = 0;
    verdict = null;
  }
</script>

<section>
  {#if title}<b class="title">{title}</b>{/if}
  <Text tag="p" text={task} />

  <div class="strip" class:compact role="listbox" aria-label="Danh sách phần tử">
    {#each items as it, i (it.id)}
      <button
        class="cell {stateOf(i)}"
        class:sel={selected === i}
        class:hint={next === i}
        title={`${i}. ${it.label}`}
        aria-selected={selected === i}
        onclick={() => (selected = i)}
      >{compact ? '' : it.label}</button>
    {/each}
  </div>
  {#if compact}
    <div class="ends"><span>{items[0].label}</span><span>{items[n - 1].label}</span></div>
  {/if}
  <div class="legend">
    <span class="k good"></span>good <span class="k bad"></span>bad <span class="k suspect"></span>còn nghi ngờ
    <span class="k skip"></span>không test được <span class="k hintk"></span>gợi ý giữa khoảng
  </div>

  <div class="stats">
    <span>Đã test: <b>{tests}</b></span>
    <span>Tối ưu ≈ ⌈log₂ {n - 1}⌉ = <b>{optimalTests(n)}</b></span>
    <span>Còn nghi ngờ: <b>{left}</b></span>
    {#if done}<span class="done">Hết phần tử để test</span>{/if}
  </div>

  <div class="panel">
    {#if selected === null}
      <p class="muted">Chọn một phần tử trên dải, hoặc bấm «Gợi ý».</p>
    {:else}
      {@const it = items[selected]}
      <p><span class="pos">#{selected}</span> <b><Text text={it.label} /></b></p>
      {#if it.detail}<p class="muted"><Text text={it.detail} /></p>{/if}
    {/if}
    <div class="actions">
      <button class="primary" disabled={selected === null || stateOf(selected) !== 'suspect'} onclick={run}>{verb}</button>
      <button disabled={next === null} onclick={() => (selected = next)}>Gợi ý: giữa khoảng</button>
      <button disabled={selected === null} onclick={answer}>Đây là phần tử lỗi đầu tiên</button>
      <button onclick={reset}>Làm lại</button>
    </div>
    {#if verdict}<p class="verdict" class:ok={verdict.ok}>{verdict.text}</p>{/if}
  </div>

  {#if log.length}
    <pre class="log">{log.join('\n')}</pre>
  {/if}
</section>

<style>
  section { display: grid; gap: var(--s-3); padding: var(--s-4); background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius); }
  .title { font-size: var(--fs-lg); }
  .strip { display: flex; flex-wrap: wrap; gap: 4px; }
  .cell {
    font: 600 var(--fs-sm) var(--font-mono); padding: 6px 10px; cursor: pointer; color: var(--c-text);
    border: 2px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface-2);
  }
  .compact .cell { width: 14px; height: 26px; padding: 0; border-width: 1px; }
  .cell.good { background: var(--c-success-bg); border-color: var(--c-success); color: var(--c-success); }
  .cell.bad { background: var(--c-danger-bg); border-color: var(--c-danger); color: var(--c-danger); }
  .cell.suspect { background: var(--c-warn-bg); border-color: var(--c-warn); }
  .cell.skip { background: repeating-linear-gradient(45deg, var(--c-surface-2) 0 3px, var(--c-border) 3px 6px); }
  .cell.hint { box-shadow: 0 0 0 2px var(--c-info); }
  .cell.sel { outline: 3px solid var(--c-primary); outline-offset: 1px; }
  .ends { display: flex; justify-content: space-between; font: 12px var(--font-mono); color: var(--c-text-muted); }
  .legend { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-size: 13px; color: var(--c-text-muted); }
  .k { display: inline-block; width: 12px; height: 12px; border-radius: 3px; border: 1px solid var(--c-border); }
  .k.good { background: var(--c-success-bg); border-color: var(--c-success); }
  .k.bad { background: var(--c-danger-bg); border-color: var(--c-danger); }
  .k.suspect { background: var(--c-warn-bg); border-color: var(--c-warn); }
  .k.skip { background: repeating-linear-gradient(45deg, var(--c-surface-2) 0 2px, var(--c-border) 2px 4px); }
  .k.hintk { box-shadow: 0 0 0 2px var(--c-info); }
  .stats { display: flex; flex-wrap: wrap; gap: var(--s-3); font-size: var(--fs-sm); }
  .done { color: var(--c-info); font-weight: 600; }
  .panel { display: grid; gap: var(--s-2); padding: var(--s-3); border: 1px dashed var(--c-border); border-radius: var(--radius-sm); }
  .muted { color: var(--c-text-muted); font-size: var(--fs-sm); }
  .pos { font-family: var(--font-mono); color: var(--c-text-muted); }
  .actions { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .actions button {
    font: inherit; font-size: var(--fs-sm); padding: 5px 12px; cursor: pointer; color: var(--c-text);
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .actions button.primary { background: var(--c-primary); border-color: var(--c-primary); color: var(--c-primary-text); }
  .actions button:disabled { opacity: 0.45; cursor: default; }
  .verdict { padding: 6px 10px; border-radius: var(--radius-sm); background: var(--c-danger-bg); color: var(--c-danger); font-weight: 600; }
  .verdict.ok { background: var(--c-success-bg); color: var(--c-success); }
  .log {
    margin: 0; padding: 10px 14px; max-height: 240px; overflow: auto; font: 13px / 1.55 var(--font-mono);
    background: var(--c-term-bg); color: var(--c-term-text); border-radius: var(--radius-sm);
  }
</style>
