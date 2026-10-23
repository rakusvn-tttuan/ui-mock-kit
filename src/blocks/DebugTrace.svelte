<script lang="ts">
  // Interactive: a debugger over a recorded run. Position, breakpoints and watches are local state; every
  // stop is computed by lib/debugtrace from the trace. Each event = the line about to run + all frames' locals.
  import Text from '../ui/Text.svelte';
  import { changed, cont, stepInto, stepOut, stepOver, watchValue, type Stop, type Watch } from '../lib/debugtrace.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, task, code, trace, answer }: PropsOf<'DebugTrace'> = $props();

  const lines = code.split('\n');
  const REASON: Record<Stop['reason'], string> = {
    step: 'Dừng sau một bước',
    breakpoint: 'Dừng ở breakpoint',
    watch: 'Watch: giá trị vừa đổi',
    end: 'Chương trình đã chạy hết',
  };

  let at = $state(0);
  let reason = $state<Stop['reason'] | null>(null);
  let breakpoints = $state<number[]>([]);
  let watches = $state<Watch[]>([]);
  let frame = $state<number | null>(null); // selected depth; null = innermost
  let actions = $state(0);
  let picked = $state<number | null>(null);

  const ev = $derived(trace[at]);
  const depth = $derived(frame ?? ev.stack.length);
  const sel = $derived(ev.stack[Math.min(depth, ev.stack.length) - 1]);
  const prevLine = $derived(at > 0 ? trace[at - 1].line : null);
  const diff = $derived(changed(trace, at));

  function act(s: Stop) {
    at = s.at;
    reason = s.reason;
    frame = null;
    actions += 1;
  }
  const toggleBp = (line: number) => (breakpoints = breakpoints.includes(line) ? breakpoints.filter((l) => l !== line) : [...breakpoints, line]);
  function toggleWatch(name: string) {
    const w = { depth, fn: sel.fn, name };
    const has = watches.some((x) => x.depth === w.depth && x.fn === w.fn && x.name === w.name);
    watches = has ? watches.filter((x) => !(x.depth === w.depth && x.fn === w.fn && x.name === w.name)) : [...watches, w];
  }
  const watching = (name: string) => watches.some((x) => x.depth === depth && x.fn === sel.fn && x.name === name);
  function restart() {
    at = 0;
    reason = null;
    frame = null;
    actions = 0;
    picked = null;
  }
</script>

<section>
  <header>
    {#if title}<b>{title}</b>{/if}
    <Text tag="p" text={task} />
  </header>

  <div class="bar">
    <button onclick={() => act(cont(trace, at, breakpoints, watches))} title="Chạy tới breakpoint / watch tiếp theo">▶ Tiếp tục</button>
    <button onclick={() => act(stepOver(trace, at))} title="Chạy hết dòng này, không đi vào hàm con">↷ Step over</button>
    <button onclick={() => act(stepInto(trace, at))} title="Đi vào hàm được gọi ở dòng này">↓ Step into</button>
    <button onclick={() => act(stepOut(trace, at))} title="Chạy tới khi hàm hiện tại return">↑ Step out</button>
    <button class="ghost" onclick={restart}>⟲ Chạy lại</button>
    <span class="count">{actions} thao tác · bước {at + 1}/{trace.length}</span>
  </div>
  <p class="reason">
    {reason ? REASON[reason] : 'Đang dừng ở dòng đầu tiên'} — dòng sắp chạy: <b>{ev.line}</b>
    {#if prevLine !== null}, dòng vừa chạy: <b>{prevLine}</b>{/if}
    {#if diff.length} · vừa đổi: {diff.map((d) => `${trace[at].stack[d.depth - 1].fn}.${d.name}`).join(', ')}{/if}
  </p>

  <div class="panes">
    <ol class="src">
      {#each lines as l, i (i)}
        {@const n = i + 1}
        <li class:cur={n === ev.line} class:prev={n === prevLine && n !== ev.line}>
          <button class="gutter" class:bp={breakpoints.includes(n)} onclick={() => toggleBp(n)} title="Bật / tắt breakpoint">{breakpoints.includes(n) ? '●' : n}</button>
          <code>{l || ' '}</code>
        </li>
      {/each}
    </ol>

    <div class="side">
      <div>
        <b class="label">Call stack</b>
        <ol class="stack">
          {#each [...ev.stack].reverse() as f, i (i)}
            {@const d = ev.stack.length - i}
            <li><button class:on={d === depth} onclick={() => (frame = d)}>{f.fn}</button></li>
          {/each}
        </ol>
      </div>
      <div>
        <b class="label">Biến của <code>{sel.fn}</code></b>
        <table>
          <tbody>
            {#each Object.entries(sel.vars) as [k, v] (k)}
              <tr class:changed={diff.some((d) => d.depth === depth && d.name === k)}>
                <td><code>{k}</code></td>
                <td><code>{v}</code></td>
                <td><button class="eye" class:on={watching(k)} onclick={() => toggleWatch(k)} title="Watch: dừng khi giá trị đổi">👁</button></td>
              </tr>
            {:else}
              <tr><td colspan="3" class="muted">Chưa có biến</td></tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if watches.length}
        <div>
          <b class="label">Watch</b>
          <ul class="watches">
            {#each watches as w, i (i)}<li><code>{w.fn}.{w.name}</code> = <code>{watchValue(ev, w) ?? '—'}</code></li>{/each}
          </ul>
        </div>
      {/if}
    </div>
  </div>

  <div class="answer">
    <span>Dòng sai đầu tiên là:</span>
    <button onclick={() => (picked = ev.line)}>dòng sắp chạy ({ev.line})</button>
    {#if prevLine !== null}<button onclick={() => (picked = prevLine)}>dòng vừa chạy ({prevLine})</button>{/if}
    {#if picked !== null}
      <p class={picked === answer ? 'ok' : 'ng'}>
        {#if picked === answer}✓ Đạt: dòng {answer} là chỗ giá trị bắt đầu sai. Bạn dùng {actions} thao tác.
        {:else}✗ Dòng {picked} chưa phải. Giá trị sai lúc này có thể chỉ là hệ quả; tìm lần đầu tiên giá trị lệch khỏi điều bạn mong đợi.{/if}
      </p>
    {/if}
  </div>
</section>

<style>
  section { display: grid; gap: var(--s-3); padding: var(--s-4); background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius); }
  header { display: grid; gap: var(--s-1); }
  .bar, .answer { display: flex; flex-wrap: wrap; gap: var(--s-2); align-items: center; }
  button {
    font: inherit; font-size: var(--fs-sm); padding: 5px 12px; cursor: pointer; border-radius: var(--radius-sm);
    border: 1px solid var(--c-primary); background: var(--c-primary); color: var(--c-primary-text);
  }
  button.ghost { background: transparent; color: var(--c-text); border-color: var(--c-border); }
  .count { margin-left: auto; font: 600 13px var(--font-mono); color: var(--c-text-muted); }
  .reason { font-size: var(--fs-sm); color: var(--c-text-muted); }
  .panes { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: var(--s-3); }
  .src { margin: 0; padding: var(--s-2) 0; list-style: none; background: var(--c-code-bg); border: 1px solid var(--c-border); border-radius: var(--radius-sm); overflow-x: auto; }
  .src li { display: grid; grid-template-columns: 3.2em 1fr; align-items: center; }
  .src code { font: 14px / 1.55 var(--font-mono); white-space: pre; padding: 0 var(--s-3) 0 0; background: none; border: 0; }
  .src li.cur { background: var(--c-info-bg); box-shadow: inset 3px 0 var(--c-info); }
  .src li.cur code { color: var(--c-info); font-weight: 600; }
  .src li.prev { background: var(--c-warn-bg); }
  .gutter {
    padding: 0 8px 0 0; border: 0; background: none; color: var(--c-text-muted); text-align: right;
    font: 12px var(--font-mono); cursor: pointer; border-radius: 0;
  }
  .gutter.bp { color: var(--c-danger); font-size: 15px; }
  .side { display: grid; gap: var(--s-3); align-content: start; min-width: 0; }
  .label { display: block; font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--c-text-muted); margin-bottom: var(--s-1); }
  .stack { margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; }
  .stack button { width: 100%; text-align: left; background: var(--c-surface-2); color: var(--c-text); border-color: var(--c-border); font-family: var(--font-mono); }
  .stack button.on { background: var(--c-info-bg); border-color: var(--c-info); color: var(--c-info); font-weight: 600; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  td { padding: 3px 6px; border-bottom: 1px solid var(--c-border); vertical-align: top; overflow-wrap: anywhere; }
  tr.changed td { background: var(--c-warn-bg); }
  .eye { padding: 0 6px; background: none; border-color: var(--c-border); color: var(--c-text); opacity: 0.5; }
  .eye.on { opacity: 1; border-color: var(--c-warn); background: var(--c-warn-bg); }
  .muted { color: var(--c-text-muted); }
  .watches { margin: 0; padding-left: var(--s-4); font-size: 13px; }
  .answer p { flex-basis: 100%; font-size: var(--fs-sm); padding: 6px 10px; border-radius: var(--radius-sm); }
  .ok { background: var(--c-success-bg); }
  .ng { background: var(--c-danger-bg); }
  @media (max-width: 860px) { .panes { grid-template-columns: minmax(0, 1fr); } }
</style>
