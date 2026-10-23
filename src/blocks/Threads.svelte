<script lang="ts">
  // Interactive: the learner picks which thread runs its next step. The schedule is the only state;
  // everything shown (registers, vars, locks, lost updates, deadlock cycle) is replayed from it by lib/threads.
  import { onDestroy } from 'svelte';
  import Text from '../ui/Text.svelte';
  import {
    allDone, canRun, deadlocked, enumerate, holds, isFailure, replay, stepLabel, waitGraph, waitingFor,
    type ThreadProgram,
  } from '../lib/threads.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, task, goal, vars, expect, threads }: PropsOf<'Threads'> = $props();

  const program: ThreadProgram = { vars, threads };
  const counts = enumerate(program, goal, expect);

  let schedule = $state<number[]>([]);
  let lastRun = $state<number[]>([]);
  let playing = $state(false);
  let timer: ReturnType<typeof setInterval> | undefined;

  const run = $derived(replay(program, schedule));
  const now = $derived(run.states[run.states.length - 1]);
  const finished = $derived(allDone(program, now));
  const stuck = $derived(deadlocked(program, now));
  const over = $derived(finished || stuck);
  const failed = $derived(over && isFailure(program, now, goal, expect));
  const graph = $derived(stuck ? waitGraph(program, now) : { edges: [], cycle: [] });
  const name = (t: number) => threads[t].name;

  function go(t: number) {
    if (playing || !canRun(program, now, t)) return;
    schedule = [...schedule, t];
    if (allDone(program, run.states.at(-1)!) || deadlocked(program, run.states.at(-1)!)) lastRun = schedule;
  }
  function reset() {
    stop();
    schedule = [];
  }
  function stop() {
    playing = false;
    if (timer) clearInterval(timer);
  }
  /** Capture & replay: run the last finished schedule again, one step at a time. */
  function playBack() {
    const target = lastRun;
    stop();
    schedule = [];
    playing = true;
    timer = setInterval(() => {
      if (schedule.length >= target.length) return stop();
      schedule = [...schedule, target[schedule.length]];
    }, 450);
  }
  onDestroy(stop);
</script>

<section>
  <header>
    {#if title}<b>{title}</b>{/if}
    <Text tag="p" text={task} />
    <p class="stat">
      Thử hết mọi thứ tự chạy: <b>{counts.bad}/{counts.total}</b> thứ tự {goal === 'race' ? 'cho kết quả sai' : 'bị treo (deadlock)'}.
    </p>
  </header>

  <div class="shared">
    {#each Object.entries(now.vars) as [k, v] (k)}
      <span class="var"><code>{k}</code> = <b>{v}</b>{#if expect && k in expect}<small> (đúng: {expect[k]})</small>{/if}</span>
    {/each}
    {#each Object.entries(now.owner) as [m, o] (m)}
      <span class="lock">🔒 <code>{m}</code> do {name(o)} giữ</span>
    {/each}
  </div>

  <div class="lanes" style="--n: {threads.length}">
    {#each threads as th, t (t)}
      {@const wait = waitingFor(program, now, t)}
      <div class="lane" class:cycle={graph.cycle.includes(t)}>
        <div class="head">
          <b>{th.name}</b>
          {#if th.steps.some((x) => x.op === 'load' || x.op === 'add')}<span class="reg">r = {now.regs[t]}</span>{/if}
          {#if holds(now, t).length}<span class="held">giữ {holds(now, t).join(', ')}</span>{/if}
        </div>
        <ol>
          {#each th.steps as st, i (i)}
            <li class:done={i < now.pc[t]} class:next={i === now.pc[t]}><code>{stepLabel(st)}</code></li>
          {/each}
        </ol>
        <button disabled={over || playing || !canRun(program, now, t)} onclick={() => go(t)}>
          {now.pc[t] >= th.steps.length ? 'Xong' : wait ? `Chờ ${wait}…` : `Chạy bước của ${th.name}`}
        </button>
      </div>
    {/each}
  </div>

  {#if run.events.length}
    <ol class="timeline">
      {#each run.events as e, i (i)}
        <li class:lost={e.overwrote !== undefined}>
          <span class="who">{name(e.thread)}</span><code>{e.label}</code>
          <span class="after">
            {#if e.label.startsWith('store')}→ {Object.entries(run.states[i + 1].vars).map(([k, v]) => `${k}=${v}`).join(', ')}{:else if !e.label.startsWith('lock') && !e.label.startsWith('unlock')}r={run.states[i + 1].regs[e.thread]}{/if}
          </span>
          {#if e.overwrote !== undefined}<span class="why">ghi đè kết quả của {name(e.overwrote)} mà không đọc lại</span>{/if}
        </li>
      {/each}
    </ol>
  {/if}

  {#if over}
    <div class="verdict" class:ok={failed}>
      {#if failed && goal === 'race'}
        <b>Đạt: đã tái hiện lỗi.</b> Kết quả {Object.entries(now.vars).map(([k, v]) => `${k} = ${v}`).join(', ')} thay vì
        {Object.entries(expect ?? {}).map(([k, v]) => `${k} = ${v}`).join(', ')}: có một lần ghi bị mất.
      {:else if failed}
        <b>Đạt: chương trình bị treo.</b> Vòng chờ:
        {graph.cycle.map((t) => { const e = graph.edges.find((x) => x.from === t)!; return `${name(t)} chờ ${e.mutex} (${name(e.to)} giữ)`; }).join(' → ')} → quay lại {name(graph.cycle[0])}.
      {:else}
        <b>Chưa lộ lỗi</b> với thứ tự này ({goal === 'race' ? 'kết quả đúng' : 'chạy hết, không treo'}). Thử thứ tự khác.
      {/if}
      <div class="order">Thứ tự đã chạy: <code>{schedule.map(name).join(' ')}</code></div>
    </div>
  {/if}

  <div class="actions">
    <button class="ghost" onclick={reset} disabled={!schedule.length && !playing}>Làm lại</button>
    <button class="ghost" onclick={playBack} disabled={!lastRun.length || playing}>Phát lại thứ tự vừa rồi</button>
  </div>
</section>

<style>
  section { display: grid; gap: var(--s-3); padding: var(--s-4); background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius); }
  header { display: grid; gap: var(--s-1); }
  .stat { font-size: var(--fs-sm); color: var(--c-text-muted); }
  .shared { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .var, .lock { padding: 4px 12px; border-radius: 999px; background: var(--c-surface-2); font-size: var(--fs-sm); }
  .lock { background: var(--c-warn-bg); color: var(--c-warn); }
  .var small { color: var(--c-text-muted); }
  .lanes { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); gap: var(--s-3); }
  .lane { display: grid; gap: var(--s-2); align-content: start; padding: var(--s-3); border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-bg); }
  .lane.cycle { border-color: var(--c-danger); background: var(--c-danger-bg); }
  .head { display: flex; flex-wrap: wrap; gap: var(--s-2); align-items: baseline; }
  .reg { font: 600 13px var(--font-mono); color: var(--c-info); }
  .held { font-size: 13px; color: var(--c-warn); }
  ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 2px; }
  .lane li { padding: 2px 8px; border-radius: var(--radius-sm); font-size: 13px; color: var(--c-text-muted); }
  .lane li.done { color: var(--c-text); text-decoration: line-through; text-decoration-color: var(--c-border); }
  .lane li.next { background: var(--c-info-bg); color: var(--c-info); font-weight: 600; }
  button {
    font: inherit; font-size: var(--fs-sm); padding: 6px 12px; cursor: pointer; border-radius: var(--radius-sm);
    border: 1px solid var(--c-primary); background: var(--c-primary); color: var(--c-primary-text);
  }
  button:disabled { opacity: 0.45; cursor: default; }
  button.ghost { background: transparent; color: var(--c-text); border-color: var(--c-border); }
  .timeline { counter-reset: ev; max-height: 260px; overflow-y: auto; border-top: 1px solid var(--c-border); padding-top: var(--s-2); }
  .timeline li { counter-increment: ev; display: flex; flex-wrap: wrap; gap: var(--s-2); align-items: baseline; font-size: 13px; padding: 2px 6px; border-radius: var(--radius-sm); }
  .timeline li::before { content: counter(ev); font-family: var(--font-mono); color: var(--c-text-muted); min-width: 2ch; text-align: right; }
  .timeline li.lost { background: var(--c-danger-bg); }
  .who { font-weight: 700; min-width: 3ch; }
  .after { font-family: var(--font-mono); color: var(--c-text-muted); }
  .why { color: var(--c-danger); font-weight: 600; }
  .verdict { padding: var(--s-3); border-radius: var(--radius-sm); background: var(--c-neutral-bg); font-size: var(--fs-sm); display: grid; gap: var(--s-1); }
  .verdict.ok { background: var(--c-success-bg); }
  .order { color: var(--c-text-muted); }
  .actions { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  @media (max-width: 720px) { .lanes { grid-template-columns: minmax(0, 1fr); } }
</style>
