<script lang="ts">
  import type { Snippet } from 'svelte';

  let { variant = 'primary', type = 'button', disabled = false, onclick, children }: {
    variant?: 'primary' | 'ghost' | 'danger';
    type?: 'button' | 'submit';
    disabled?: boolean;
    onclick?: () => void;
    children: Snippet;
  } = $props();
</script>

<button class={variant} {type} {disabled} {onclick}>{@render children()}</button>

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
  .danger { background: var(--c-danger); color: var(--c-primary-text); }
  button:hover:not(:disabled) { filter: brightness(1.08); }
  button:disabled { opacity: 0.6; cursor: default; }
  button:focus-visible { outline: 2px solid var(--c-primary); outline-offset: 2px; }
</style>
