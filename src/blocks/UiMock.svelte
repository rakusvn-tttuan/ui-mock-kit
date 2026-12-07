<script lang="ts">
  // Static mock of one app / game screen. Every visual value comes from the tokens, so a project theme skin
  // ("skin": "game" on the block) turns the same spec into its own look. No JS; images zoom like Gallery.
  import Text from '../ui/Text.svelte';
  import { paragraphs } from '../lib/inline.ts';
  import type { PropsOf } from '../catalog/index.ts';

  let { title, sub, size = 'md', tabs, rows, toast, dialog, caption }: PropsOf<'UiMock'> = $props();
  const pct = (value: number, max = 100) => Math.max(0, Math.min(100, (value / max) * 100));
</script>

<figure class="ui-mock {size}">
  <div class="frame">
    {#if title || sub}
      <div class="bar">
        <span class="title">{title ?? ''}</span>
        {#if sub}<span class="sub">{sub}</span>{/if}
        <span class="x" aria-hidden="true">✕</span>
      </div>
    {/if}
    {#if tabs?.length}
      <div class="tabs" role="tablist">
        {#each tabs as t, i (i)}
          <span class="tab" class:active={t.active} role="tab" aria-selected={t.active ? 'true' : 'false'}>
            {t.label}{#if t.badge}<span class="dot">{t.badge}</span>{/if}
          </span>
        {/each}
      </div>
    {/if}

    <div class="rows">
      {#each rows as row, r (r)}
        {#if row.kind === 'text'}
          <div class="text {row.tone ?? ''}" class:muted={row.muted} class:center={row.center}>
            {#each paragraphs(row.text) as p, i (i)}<Text text={p} tag="p" />{/each}
          </div>
        {:else if row.kind === 'slots'}
          <div class="slots-wrap">
            {#if row.label}<div class="label">{row.label}</div>{/if}
            <div class="slots" style:grid-template-columns={row.cols ? `repeat(${row.cols}, minmax(0, 1fr))` : undefined}>
              {#each row.items as s, i (i)}
                <span class="slot {s.tone ?? ''}" class:empty={s.empty} class:selected={s.selected} class:locked={s.locked} title={s.label}>
                  {#if s.src}<img src={s.src} alt={s.label ?? ''} loading="lazy" />{:else if s.icon}<span class="icon">{s.icon}</span>{/if}
                  {#if s.count !== undefined && s.count !== ''}<span class="count">{s.count}</span>{/if}
                  {#if s.locked}<span class="lock" aria-label="khoá">🔒</span>{/if}
                </span>
              {/each}
            </div>
          </div>
        {:else if row.kind === 'buttons'}
          <div class="buttons {row.align ?? 'end'}">
            {#each row.items as b, i (i)}
              <span class="btn {b.variant ?? 'secondary'}" class:disabled={b.disabled}>
                {#if b.icon}<span class="icon">{b.icon}</span>{/if}{b.label}{#if b.hint}<kbd>{b.hint}</kbd>{/if}
              </span>
            {/each}
          </div>
        {:else if row.kind === 'progress'}
          <div class="progress {row.tone ?? ''}">
            <div class="plabel"><span>{row.label ?? ''}</span><span>{row.text ?? `${row.value}/${row.max ?? 100}`}</span></div>
            <div class="track"><div class="fill" style:width="{pct(row.value, row.max)}%"></div></div>
          </div>
        {:else if row.kind === 'chips'}
          <div class="chips">
            {#each row.items as c, i (i)}<span class="chip {c.tone ?? 'neutral'}">{#if c.icon}<span class="icon">{c.icon}</span>{/if}{c.text}</span>{/each}
          </div>
        {:else if row.kind === 'stats'}
          <dl class="stats" style:grid-template-columns="repeat({row.cols ?? 2}, minmax(0, 1fr))">
            {#each row.items as st, i (i)}<div class="stat"><dt>{st.label}</dt><dd class={st.tone ?? ''}>{st.value}</dd></div>{/each}
          </dl>
        {:else if row.kind === 'list'}
          <ul class="list">
            {#each row.items as it, i (i)}
              <li class:selected={it.selected} class={it.tone ?? ''}>
                {#if it.icon}<span class="icon">{it.icon}</span>{/if}
                <span class="main"><span>{it.text}</span>{#if it.sub}<small>{it.sub}</small>{/if}</span>
                {#if it.right}<span class="right">{it.right}</span>{/if}
              </li>
            {/each}
          </ul>
        {:else if row.kind === 'image'}
          <button type="button" class="image" data-zoom aria-label="Phóng to {row.alt ?? row.src}"><img src={row.src} alt={row.alt ?? ''} loading="lazy" /></button>
        {:else if row.kind === 'divider'}
          <div class="divider">{#if row.label}<span>{row.label}</span>{/if}</div>
        {/if}
      {/each}
    </div>

    {#if toast}<div class="toast {toast.tone ?? ''}" role="status">{toast.text}</div>{/if}
    {#if dialog}
      <div class="overlay">
        <div class="dialog" role="dialog" aria-label={dialog.title}>
          <div class="dtitle">{dialog.title}</div>
          {#if dialog.text}{#each paragraphs(dialog.text) as p, i (i)}<Text text={p} tag="p" />{/each}{/if}
          {#if dialog.buttons?.length}
            <div class="buttons end">{#each dialog.buttons as b, i (i)}<span class="btn {b.variant ?? 'secondary'}">{b.label}</span>{/each}</div>
          {/if}
        </div>
      </div>
    {/if}
  </div>
  {#if caption}<figcaption><Text text={caption} /></figcaption>{/if}
</figure>

<style>
  figure { margin: 0; display: grid; gap: var(--s-2); justify-items: start; min-width: 0; }
  figcaption { font-size: var(--fs-sm); color: var(--c-text-muted); }
  .frame {
    position: relative; width: 100%; overflow: hidden;
    background: var(--c-surface); color: var(--c-text);
    border: 2px solid var(--c-border); border-radius: var(--radius); box-shadow: var(--shadow);
    font-size: var(--fs-sm);
  }
  figure.sm { width: 360px; max-width: 100%; }
  figure.md { width: 560px; max-width: 100%; }
  figure.lg { width: 840px; max-width: 100%; }
  /* A block-level skin wraps the mock in a backdrop of that skin: hug the mock instead of the full width. */
  :global(.mk-skin:has(> figure.ui-mock)) { width: fit-content; max-width: 100%; padding: var(--s-3); }

  .bar { display: flex; align-items: baseline; gap: var(--s-2); padding: var(--s-2) var(--s-3); background: var(--c-surface-2); border-bottom: 1px solid var(--c-border); }
  .title { font-weight: 700; font-size: var(--fs-md); }
  .sub { color: var(--c-text-muted); }
  .x { margin-left: auto; color: var(--c-text-muted); }

  .tabs { display: flex; flex-wrap: wrap; gap: var(--s-1); padding: var(--s-2) var(--s-3) 0; border-bottom: 1px solid var(--c-border); }
  .tab {
    display: inline-flex; align-items: center; gap: var(--s-1); padding: var(--s-1) var(--s-3);
    border: 1px solid var(--c-border); border-bottom: 0; border-radius: var(--radius-sm) var(--radius-sm) 0 0;
    background: var(--c-surface-2); color: var(--c-text-muted); white-space: nowrap;
  }
  .tab.active { background: var(--c-surface); color: var(--c-primary); font-weight: 700; margin-bottom: -1px; padding-bottom: calc(var(--s-1) + 1px); }
  .dot { font-size: 11px; line-height: 1; padding: 2px 5px; border-radius: 999px; background: var(--c-danger); color: var(--c-surface); }

  .rows { display: grid; gap: var(--s-3); padding: var(--s-3); }
  .text :global(p + p) { margin-top: var(--s-1); }
  .muted { color: var(--c-text-muted); }
  .center { text-align: center; }
  .label { font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--c-text-muted); margin-bottom: var(--s-1); }

  .slots { display: grid; gap: var(--s-1); grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); }
  .slot {
    position: relative; aspect-ratio: 1; display: grid; place-items: center; min-width: 0;
    background: var(--c-surface-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
  }
  .slot .icon { font-size: 1.5em; line-height: 1; }
  .slot img { width: 80%; height: 80%; object-fit: contain; image-rendering: pixelated; }
  .slot .count { position: absolute; right: 3px; bottom: 1px; font: 700 11px var(--font-mono); text-shadow: 0 0 2px var(--c-surface); }
  .slot .lock { position: absolute; font-size: 0.9em; }
  .slot.empty { background: transparent; border-style: dashed; }
  .slot.locked > :not(.lock) { opacity: 0.35; }
  .slot.selected { outline: 2px solid var(--c-primary); outline-offset: 1px; }

  .buttons { display: flex; flex-wrap: wrap; gap: var(--s-2); }
  .start { justify-content: flex-start; } .center { justify-content: center; } .end { justify-content: flex-end; }
  .between { justify-content: space-between; } .stretch > .btn { flex: 1; justify-content: center; }
  .btn {
    display: inline-flex; align-items: center; gap: var(--s-1); padding: var(--s-1) var(--s-3);
    border: 1px solid var(--c-border); border-radius: var(--radius-sm); font-weight: 600; white-space: nowrap;
    background: var(--c-surface-2); color: var(--c-text); box-shadow: var(--shadow);
  }
  .btn.primary { background: var(--c-primary); color: var(--c-primary-text); border-color: var(--c-primary); }
  .btn.danger { background: var(--c-danger-bg); color: var(--c-danger); border-color: var(--c-danger); }
  .btn.ghost { background: transparent; border-color: transparent; box-shadow: none; color: var(--c-text-muted); }
  .btn.disabled { opacity: 0.45; }
  kbd { font: 11px var(--font-mono); padding: 0 4px; border: 1px solid currentColor; border-radius: 3px; opacity: 0.7; }

  .plabel { display: flex; justify-content: space-between; gap: var(--s-2); margin-bottom: 3px; }
  .plabel span:last-child { font-family: var(--font-mono); color: var(--c-text-muted); }
  .track { height: 10px; border-radius: 999px; background: var(--c-surface-2); border: 1px solid var(--c-border); overflow: hidden; }
  .fill { height: 100%; background: var(--tone, var(--c-primary)); }

  .chips { display: flex; flex-wrap: wrap; gap: var(--s-1); }
  .chip { display: inline-flex; gap: 4px; align-items: center; padding: 1px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; color: var(--tone, var(--c-neutral)); background: var(--tone-bg, var(--c-neutral-bg)); }

  .stats { display: grid; gap: var(--s-1) var(--s-3); margin: 0; }
  .stat { display: flex; justify-content: space-between; gap: var(--s-2); border-bottom: 1px dotted var(--c-border); }
  dt { color: var(--c-text-muted); }
  dd { margin: 0; font-weight: 700; font-family: var(--font-mono); }
  dd.danger, dd.warn, dd.success, dd.info { color: var(--tone); }

  .list { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .list li { display: flex; align-items: center; gap: var(--s-2); padding: var(--s-1) var(--s-2); border-radius: var(--radius-sm); }
  .list li.selected { background: var(--c-info-bg); outline: 1px solid var(--c-primary); }
  .main { display: grid; min-width: 0; flex: 1; }
  .main small { color: var(--c-text-muted); }
  .right { font-family: var(--font-mono); color: var(--c-text-muted); }

  .image { padding: 0; border: 0; background: none; cursor: zoom-in; display: block; width: 100%; }
  .image img { display: block; max-width: 100%; border-radius: var(--radius-sm); }
  .divider { display: flex; align-items: center; gap: var(--s-2); color: var(--c-text-muted); font-size: 12px; }
  .divider::before, .divider::after { content: ''; flex: 1; border-top: 1px solid var(--c-border); }

  .toast {
    width: fit-content; max-width: calc(100% - 2 * var(--s-3)); margin: 0 auto var(--s-3);
    padding: var(--s-1) var(--s-3); border-radius: var(--radius-sm); background: var(--c-text); color: var(--c-bg);
    box-shadow: var(--shadow); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .toast.danger, .toast.warn, .toast.success, .toast.info { background: var(--tone-bg); color: var(--tone); border: 1px solid var(--tone); }
  .overlay { position: absolute; inset: 0; display: grid; place-items: center; padding: var(--s-3); background: rgb(0 0 0 / 0.45); }
  .dialog {
    width: min(100%, 320px); display: grid; gap: var(--s-2); padding: var(--s-3);
    background: var(--c-surface); border: 2px solid var(--c-border); border-radius: var(--radius); box-shadow: var(--shadow);
  }
  .dtitle { font-weight: 700; font-size: var(--fs-md); }

  .danger { --tone: var(--c-danger); --tone-bg: var(--c-danger-bg); }
  .warn { --tone: var(--c-warn); --tone-bg: var(--c-warn-bg); }
  .success { --tone: var(--c-success); --tone-bg: var(--c-success-bg); }
  .info { --tone: var(--c-info); --tone-bg: var(--c-info-bg); }
  .neutral { --tone: var(--c-neutral); --tone-bg: var(--c-neutral-bg); }
  .text.danger, .text.warn, .text.success, .text.info { color: var(--tone); }
  .slot.danger, .slot.warn, .slot.success, .slot.info { border-color: var(--tone); }
  .list li.danger, .list li.warn, .list li.success, .list li.info { color: var(--tone); }
</style>
