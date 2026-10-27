<script lang="ts">
  // Interactive: each question is graded when a choice is clicked; the score sums up answered questions.
  // With a pass mark, finishing at or above it emits a bubbling `quiz-pass` DOM event (the skill layout
  // records the lesson as passed); the block itself stores nothing.
  import Text from '../ui/Text.svelte';
  import { reachesPass } from '../lib/progress.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, items, pass }: PropsOf<'Quiz'> = $props();

  let root = $state<HTMLElement>();
  let picked = $state<(number | null)[]>(items.map(() => null));
  const answered = $derived(picked.filter((p) => p !== null).length);
  const right = $derived(picked.filter((p, i) => p === items[i].answer).length);
  const done = $derived(answered === items.length);
  const passed = $derived(pass !== undefined && done && reachesPass(right, items.length, pass));

  $effect(() => {
    if (passed) root?.dispatchEvent(new CustomEvent('quiz-pass', { bubbles: true, detail: { right, total: items.length } }));
  });
</script>

<section bind:this={root}>
  <header>
    {#if title}<b>{title}</b>{/if}
    <span class="score">{right}/{items.length} đúng · đã trả lời {answered}</span>
    {#if pass !== undefined}<span class="score">Đạt khi đúng ≥ {pass}%</span>{/if}
    {#if answered > 0}<button class="reset" onclick={() => (picked = items.map(() => null))}>Làm lại</button>{/if}
  </header>
  {#each items as item, i (i)}
    {@const p = picked[i]}
    <div class="q">
      <div class="n">{i + 1}</div>
      <div class="body">
        <Text tag="p" text={item.q} />
        <div class="choices">
          {#each item.choices as choice, c (c)}
            <button
              class:right={p !== null && c === item.answer}
              class:wrong={p === c && c !== item.answer}
              disabled={p !== null}
              onclick={() => (picked[i] = c)}
            ><Text text={choice} /></button>
          {/each}
        </div>
        {#if p !== null}
          <p class={p === item.answer ? 'ok' : 'ng'}>
            {p === item.answer ? '✓ Đúng.' : '✗ Chưa đúng.'}
            {#if item.why}<Text text={item.why} />{/if}
          </p>
        {/if}
      </div>
    </div>
  {/each}
  {#if pass !== undefined && done}
    <p class={passed ? 'verdict ok' : 'verdict ng'}>
      {passed ? '✓ Đạt khảo hạch: các bài cần bài này đã được mở.' : `✗ Chưa đạt (${Math.round((right * 100) / items.length)}%). Ôn lại phần giải thích rồi bấm “Làm lại”.`}
    </p>
  {/if}
</section>

<style>
  section { display: grid; gap: var(--s-3); }
  header { display: flex; flex-wrap: wrap; gap: var(--s-3); align-items: baseline; }
  .score { font: 600 var(--fs-sm) var(--font-mono); color: var(--c-text-muted); }
  .reset { margin-left: auto; font: inherit; font-size: var(--fs-sm); background: none; border: 1px solid var(--c-border); border-radius: var(--radius-sm); padding: 2px 10px; cursor: pointer; color: var(--c-text); }
  .q {
    display: grid; grid-template-columns: 32px minmax(0, 1fr); gap: var(--s-3);
    padding: var(--s-3) var(--s-4); background: var(--c-surface); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .n { font: 700 var(--fs-md) var(--font-mono); color: var(--c-primary); }
  .body { display: grid; gap: var(--s-2); min-width: 0; }
  .choices { display: grid; gap: 6px; }
  .choices button {
    font: inherit; text-align: left; padding: 6px 12px; cursor: pointer; color: var(--c-text);
    background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .choices button:not(:disabled):hover { border-color: var(--c-primary); }
  .choices button:disabled { cursor: default; }
  .choices .right { background: var(--c-success-bg); border-color: var(--c-success); color: var(--c-success); font-weight: 600; }
  .choices .wrong { background: var(--c-danger-bg); border-color: var(--c-danger); color: var(--c-danger); }
  .ok, .ng { font-size: var(--fs-sm); padding: 6px 10px; border-radius: var(--radius-sm); }
  .ok { background: var(--c-success-bg); }
  .ng { background: var(--c-danger-bg); }
  .verdict { font-size: var(--fs-md); font-weight: 600; padding: var(--s-3) var(--s-4); }
</style>
