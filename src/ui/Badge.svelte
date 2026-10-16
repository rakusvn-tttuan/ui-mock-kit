<script lang="ts">
  import type { Tone } from '../lib/format.ts';

  let { tone = 'neutral', text }: { tone?: Tone; text: string } = $props();
</script>

<span class={tone}>{text}</span>

<style>
  span {
    display: inline-block;
    padding: 1px 10px;
    border-radius: 999px;
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;
    color: var(--fg);
    background: var(--bg);
  }
  .danger { --fg: var(--c-danger); --bg: var(--c-danger-bg); }
  .warn { --fg: var(--c-warn); --bg: var(--c-warn-bg); }
  .success { --fg: var(--c-success); --bg: var(--c-success-bg); }
  .info { --fg: var(--c-info); --bg: var(--c-info-bg); }
  .neutral { --fg: var(--c-neutral); --bg: var(--c-neutral-bg); }
</style>
