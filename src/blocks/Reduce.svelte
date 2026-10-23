<script lang="ts">
  // Practice (delta debugging): find a minimal set of items that still fails.
  // remove: start from the full failing input and drop items; apply: start from the good system and apply
  // differences. A run fails iff every id of some culprit set is present (src/lib/ddmin.ts).
  import Text from '../ui/Text.svelte';
  import { ddmin, failsWith, isOneMinimal } from '../lib/ddmin.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, task, mode, items, culprits }: PropsOf<'Reduce'> = $props();

  const ids = items.map((it) => it.id);
  const fails = (set: string[]) => failsWith(set, culprits);
  const reference = ddmin(ids, fails);
  const start = () => (mode === 'remove' ? [...ids] : []);

  type Run = { set: string[]; failed: boolean };
  let present = $state<string[]>(start());
  let runs = $state<Run[]>([]);
  let result = $state<{ tone: 'ok' | 'fail' | 'pass'; text: string } | null>(null);

  const lastFail = $derived([...runs].reverse().find((r) => r.failed));
  const on = (id: string) => present.includes(id);
  // Keep the item order of the spec whatever order items were toggled in.
  const ordered = (set: string[]) => ids.filter((id) => set.includes(id));

  function toggle(id: string) {
    present = on(id) ? present.filter((x) => x !== id) : ordered([...present, id]);
    result = null;
  }

  function half(which: 0 | 1) {
    const cur = ordered(present);
    const mid = Math.ceil(cur.length / 2);
    present = which === 0 ? cur.slice(0, mid) : cur.slice(mid);
    result = null;
  }

  function run() {
    const set = ordered(present);
    const failed = fails(set);
    runs = [...runs, { set, failed }];
    if (failed && isOneMinimal(set, fails)) {
      result = { tone: 'ok', text: `Đạt: ${set.length} phần tử vẫn gây lỗi và bỏ bất kỳ phần tử nào thì hết lỗi. Bạn dùng ${runs.length} lần chạy; ddmin tự động cần ${reference.runs}.` };
    } else if (failed) {
      result = { tone: 'fail', text: `FAIL: lỗi vẫn còn với ${set.length} phần tử. Vẫn còn bỏ bớt được.` };
    } else {
      result = { tone: 'pass', text: mode === 'remove' ? 'PASS: lỗi biến mất, nên phần vừa bỏ chứa thủ phạm. Quay lại lần fail gần nhất và thử bỏ phần khác.' : 'PASS: chừng này khác biệt chưa đủ gây lỗi.' };
    }
  }

  function reset() {
    present = start();
    runs = [];
    result = null;
  }
</script>

<section>
  {#if title}<b class="title">{title}</b>{/if}
  <Text tag="p" text={task} />

  <ol class="items" class:apply={mode === 'apply'}>
    {#each items as it (it.id)}
      <li class:off={!on(it.id)}>
        <label>
          <input type="checkbox" checked={on(it.id)} onchange={() => toggle(it.id)} />
          {#if mode === 'apply'}
            <span class="key">{it.label}</span>
            <span class="val good">{it.good ?? ''}</span>
            <span class="arrow">→</span>
            <span class="val bad">{it.bad ?? ''}</span>
          {:else}
            <code>{it.label}</code>
          {/if}
        </label>
      </li>
    {/each}
  </ol>

  <div class="actions">
    <button class="primary" onclick={run}>Chạy</button>
    <button onclick={() => half(0)} disabled={present.length < 2}>Giữ nửa đầu</button>
    <button onclick={() => half(1)} disabled={present.length < 2}>Giữ nửa sau</button>
    <button onclick={() => { if (lastFail) { present = [...lastFail.set]; result = null; } }} disabled={!lastFail}>Quay về lần fail gần nhất</button>
    <button onclick={reset}>Làm lại</button>
    <span class="count">{mode === 'apply' ? 'Đang áp' : 'Đang giữ'} {present.length}/{ids.length} · {runs.length} lần chạy</span>
  </div>
  {#if result}<p class="verdict {result.tone}">{result.text}</p>{/if}

  {#if runs.length}
    <div class="runs" aria-label="Các lần chạy">
      {#each runs as r, k (k)}
        <div class="run">
          <span class="no">#{k + 1}</span>
          <span class="bar">{#each ids as id (id)}<i class:kept={r.set.includes(id)}></i>{/each}</span>
          <span class:failed={r.failed} class="res">{r.failed ? 'FAIL' : 'pass'}</span>
          <span class="n">{r.set.length}</span>
        </div>
      {/each}
    </div>
  {/if}
</section>

<style>
  section { display: grid; gap: var(--s-3); padding: var(--s-4); background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius); }
  .title { font-size: var(--fs-lg); }
  .items { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; counter-reset: line; }
  .items li { counter-increment: line; border-radius: var(--radius-sm); }
  .items li:hover { background: var(--c-surface-2); }
  .items label { display: flex; gap: var(--s-2); align-items: baseline; padding: 2px 8px; cursor: pointer; font-size: var(--fs-sm); }
  .items:not(.apply) label::before { content: counter(line); font: 12px var(--font-mono); color: var(--c-text-muted); min-width: 2ch; text-align: right; }
  .items code { font-family: var(--font-mono); overflow-wrap: anywhere; }
  .items li.off { opacity: 0.45; }
  .items:not(.apply) li.off code { text-decoration: line-through; }
  .key { font: 600 var(--fs-sm) var(--font-mono); min-width: 14ch; }
  .val { font-family: var(--font-mono); padding: 0 6px; border-radius: 4px; }
  .val.good { background: var(--c-success-bg); color: var(--c-success); }
  .val.bad { background: var(--c-danger-bg); color: var(--c-danger); }
  .apply li.off .val.bad { background: transparent; color: var(--c-text-muted); }
  .arrow { color: var(--c-text-muted); }
  .actions { display: flex; flex-wrap: wrap; gap: var(--s-2); align-items: center; }
  .actions button {
    font: inherit; font-size: var(--fs-sm); padding: 5px 12px; cursor: pointer; color: var(--c-text);
    background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .actions button.primary { background: var(--c-primary); border-color: var(--c-primary); color: var(--c-primary-text); }
  .actions button:disabled { opacity: 0.45; cursor: default; }
  .count { font: 600 var(--fs-sm) var(--font-mono); color: var(--c-text-muted); }
  .verdict { padding: 6px 10px; border-radius: var(--radius-sm); font-weight: 600; }
  .verdict.ok { background: var(--c-success-bg); color: var(--c-success); }
  .verdict.fail { background: var(--c-danger-bg); color: var(--c-danger); }
  .verdict.pass { background: var(--c-info-bg); color: var(--c-info); }
  .runs { display: grid; justify-content: start; gap: 3px; max-height: 260px; overflow: auto; }
  .run { display: grid; grid-template-columns: 4ch auto 5ch 3ch; gap: var(--s-2); align-items: center; font: 12px var(--font-mono); }
  .no, .n { color: var(--c-text-muted); }
  .bar { display: flex; gap: 2px; }
  .bar i { width: 10px; height: 14px; border-radius: 2px; background: var(--c-surface-2); border: 1px solid var(--c-border); }
  .bar i.kept { background: var(--c-info); border-color: var(--c-info); }
  .res { color: var(--c-success); }
  .res.failed { color: var(--c-danger); font-weight: 700; }
</style>
