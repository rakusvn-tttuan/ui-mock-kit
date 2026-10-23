<script lang="ts">
  // Interactive: a mini shell over the spec's files. The learner types a pipeline, sees each stage's
  // line count and the output, then submits it for the selected task (graded against task.answer).
  import Text from '../ui/Text.svelte';
  import { runPipeline, sameOutput, toFiles, type PipelineRun } from '../lib/shell.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, files, start, tasks }: PropsOf<'Shell'> = $props();

  const fs = toFiles(files);
  const names = Object.keys(fs);
  const SHOW = 200;

  let cmd = $state(start ?? '');
  let run = $state<PipelineRun | null>(null);
  let history = $state<string[]>([]);
  let back = $state(-1);
  let file = $state(names[0]);
  let active = $state(0);
  let status = $state(tasks.map(() => ({ tries: 0, ok: false, solution: false, feedback: '' })));
  const solved = $derived(status.filter((s) => s.ok).length);

  function exec() {
    const line = cmd.trim();
    if (!line) return;
    run = runPipeline(fs, line);
    if (history[history.length - 1] !== line) history = [...history, line];
    back = -1;
  }

  function onkey(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault();
      exec();
    } else if (e.key === 'ArrowUp' && history.length) {
      e.preventDefault();
      back = back < 0 ? history.length - 1 : Math.max(0, back - 1);
      cmd = history[back];
    } else if (e.key === 'ArrowDown' && back >= 0) {
      e.preventDefault();
      back = back + 1 < history.length ? back + 1 : -1;
      cmd = back < 0 ? '' : history[back];
    }
  }

  function submit() {
    const s = status[active];
    if (!run || run.error) {
      s.feedback = 'Chạy một lệnh không lỗi trước khi nộp.';
      return;
    }
    s.tries++;
    const right = sameOutput(run.output, tasks[active].answer);
    // A solved task stays solved; a later wrong try only changes the feedback.
    s.ok = s.ok || right;
    s.feedback = right ? '✓ Đúng: kết quả khớp đáp án.' : `✗ Chưa khớp (${run.output.length} dòng ra).`;
  }

  function showSolution() {
    const t = tasks[active];
    status[active].solution = true;
    if (t.solution) {
      cmd = t.solution;
      exec();
    }
  }
</script>

<section class="shell">
  {#if title}<b class="title">{title}</b>{/if}

  <div class="files">
    <div class="tabs" role="tablist" aria-label="File">
      {#each names as name (name)}
        <button role="tab" aria-selected={file === name} class:on={file === name} onclick={() => (file = name)}>
          {name} <span class="n">{fs[name].length} dòng</span>
        </button>
      {/each}
    </div>
    <pre class="preview">{fs[file].join('\n')}</pre>
  </div>

  <ol class="tasks">
    {#each tasks as t, i (i)}
      <li class:active={i === active} class:ok={status[i].ok}>
        <button onclick={() => (active = i)}>
          <span class="mark">{status[i].ok ? '✓' : status[i].tries ? '✗' : i + 1}</span>
          <Text text={t.q} />
        </button>
      </li>
    {/each}
  </ol>
  <div class="score">{solved}/{tasks.length} câu đúng</div>

  <div class="prompt">
    <span class="ps">$</span>
    <input
      bind:value={cmd}
      onkeydown={onkey}
      spellcheck="false"
      autocomplete="off"
      aria-label="Lệnh"
      placeholder={`ví dụ: grep ERROR ${names[0]} | wc -l`}
    />
    <button class="run" onclick={exec}>Chạy</button>
  </div>

  {#if run}
    <div class="stages">
      {#each run.stages as st, i (i)}
        <span class:err={!!st.error}>{st.cmd} <b>{st.error ? 'lỗi' : `${st.out.length} dòng`}</b></span>
        {#if i < run.stages.length - 1}<span class="arrow">→</span>{/if}
      {/each}
    </div>
    {#if run.error}
      <pre class="out error">{run.error}</pre>
    {:else}
      <pre class="out">{run.output.slice(0, SHOW).join('\n') || '(không có dòng nào)'}{run.output.length > SHOW ? `\n… còn ${run.output.length - SHOW} dòng` : ''}</pre>
    {/if}
  {/if}

  <div class="actions">
    <button class="submit" onclick={submit}>Nộp cho câu {active + 1}</button>
    {#if status[active].tries > 0 && !status[active].ok && tasks[active].solution}
      <button class="ghost" onclick={showSolution}>Xem lời giải</button>
    {/if}
    {#if status[active].feedback}<span class:good={status[active].ok} class="fb">{status[active].feedback}</span>{/if}
  </div>
  {#if status[active].tries > 0 && !status[active].ok && tasks[active].hint}
    <p class="hint">💡 <Text text={tasks[active].hint!} /></p>
  {/if}
  {#if status[active].solution && tasks[active].solution}
    <p class="hint">Lời giải mẫu: <code>{tasks[active].solution}</code></p>
  {/if}
</section>

<style>
  .shell { display: grid; gap: var(--s-3); padding: var(--s-4); background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius); min-width: 0; }
  .title { font-size: var(--fs-lg); }
  .files { min-width: 0; }
  .tabs { display: flex; flex-wrap: wrap; gap: 4px; }
  .tabs button, .tasks button, .run, .submit, .ghost { font: inherit; cursor: pointer; color: var(--c-text); }
  .tabs button {
    font-family: var(--font-mono); font-size: 13px; padding: 4px 10px; border: 1px solid var(--c-border);
    border-bottom: 0; border-radius: var(--radius-sm) var(--radius-sm) 0 0; background: var(--c-surface-2);
  }
  .tabs button.on { background: var(--c-term-bg); color: var(--c-term-cmd); border-color: var(--c-term-bg); }
  .n { color: var(--c-text-muted); font-size: 12px; }
  .tabs button.on .n { color: var(--c-term-prompt); }
  pre { margin: 0; overflow: auto; font: 13px / 1.5 var(--font-mono); border-radius: var(--radius-sm); }
  .preview { max-height: 220px; padding: 10px 12px; background: var(--c-term-bg); color: var(--c-term-text); border-top-left-radius: 0; }
  .tasks { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .tasks button {
    width: 100%; display: grid; grid-template-columns: 28px 1fr; gap: var(--s-2); align-items: baseline; text-align: left;
    padding: 6px 10px; background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .tasks .active button { border-color: var(--c-primary); background: var(--c-info-bg); }
  .tasks .ok button { border-color: var(--c-success); }
  .mark { font: 700 var(--fs-sm) var(--font-mono); color: var(--c-primary); }
  .tasks .ok .mark { color: var(--c-success); }
  .score { font: 600 var(--fs-sm) var(--font-mono); color: var(--c-text-muted); }
  .prompt { display: flex; align-items: center; gap: var(--s-2); padding: 6px 6px 6px 12px; background: var(--c-term-bg); border-radius: var(--radius-sm); }
  .ps { font: 700 14px var(--font-mono); color: var(--c-term-prompt); }
  .prompt input { flex: 1; min-width: 0; font: 14px var(--font-mono); color: var(--c-term-cmd); background: transparent; border: 0; outline: none; padding: 6px 0; }
  .run { padding: 4px 14px; border-radius: var(--radius-sm); border: 0; background: var(--c-primary); color: var(--c-primary-text); }
  .stages { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font: 12px var(--font-mono); }
  .stages span:not(.arrow) { padding: 2px 8px; border-radius: 999px; background: var(--c-neutral-bg); color: var(--c-neutral); max-width: 100%; overflow-wrap: anywhere; }
  .stages .err { background: var(--c-danger-bg); color: var(--c-danger); }
  .arrow { color: var(--c-text-muted); }
  .out { max-height: 320px; padding: 10px 12px; background: var(--c-code-bg); border: 1px solid var(--c-border); }
  .out.error { color: var(--c-danger); background: var(--c-danger-bg); border-color: var(--c-danger); }
  .actions { display: flex; flex-wrap: wrap; gap: var(--s-2); align-items: center; }
  .submit { padding: 6px 14px; border-radius: var(--radius-sm); border: 1px solid var(--c-primary); background: var(--c-primary); color: var(--c-primary-text); }
  .ghost { padding: 6px 14px; border-radius: var(--radius-sm); border: 1px solid var(--c-border); background: transparent; }
  .fb { font-size: var(--fs-sm); color: var(--c-danger); }
  .fb.good { color: var(--c-success); font-weight: 600; }
  .hint { font-size: var(--fs-sm); padding: 6px 10px; background: var(--c-warn-bg); border-radius: var(--radius-sm); }
  .hint code { font-family: var(--font-mono); }
</style>
