<script lang="ts">
  import type { Snippet } from 'svelte';

  let { variant = 'primary', type = 'button', onclick, children }: {
    variant?: 'primary' | 'ghost';
    type?: 'button' | 'submit';
    onclick?: () => void;
    children: Snippet;
  } = $props();
</script>

<button class={variant} {type} {onclick}>{@render children()}</button>

<style>
  button {
    font: inherit;
    padding: var(--s-2) var(--s-4);
    border-radius: var(--radius-sm);
    border: 1px solid transparent;
    cursor: pointer;
  }
  .primary { background: var(--c-primary); color: var(--c-primary-text); }
  .ghost { background: transparent; color: var(--c-text); border-color: var(--c-border); }
  button:hover { filter: brightness(1.08); }
</style>
