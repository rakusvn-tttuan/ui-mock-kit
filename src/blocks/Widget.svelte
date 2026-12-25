<script lang="ts">
  // Host side of a project widget (src/catalog/widget.ts): the widget's html runs in an iframe sandboxed without
  // allow-same-origin under its CSP; this component answers its postMessage contract with the page state.
  import { onMount } from 'svelte';
  import { usePage } from '../stores/page.ts';
  import { widgetDocument, type PropsOf } from '../catalog/index.ts';

  let { name, html, csp, height, props, bind, write, geolocation, popups }: PropsOf<'Widget'> = $props();

  const page = usePage();
  const THEME_VARS = ['--c-bg', '--c-surface', '--c-surface-2', '--c-border', '--c-text', '--c-text-muted', '--c-primary', '--c-primary-text',
    '--c-danger', '--c-warn', '--c-success', '--c-info', '--font', '--font-mono', '--radius', '--radius-sm', '--fs-sm'];
  const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null));

  let frame: HTMLIFrameElement | undefined = $state();
  // srcdoc is set after mount, so the message listener exists before the widget says hello.
  let doc = $state('');
  let h = $state(height);
  // mk:fullscreen → the frame covers the window with CSS: the Fullscreen API is missing on iPhone and needs an iframe permission.
  let full = $state(false);
  // The frame may navigate itself (a link without target, location=…): reload the widget instead of showing that page.
  let loads = 0;
  function onload() {
    if (!doc) return;
    if (++loads > 1 && frame) { loads = 0; frame.srcdoc = doc; }
  }

  onMount(() => {
    let ready = false;
    const post = (m: Record<string, unknown>) => frame?.contentWindow?.postMessage(m, '*');
    const theme = () => {
      const cs = getComputedStyle(frame ?? document.documentElement);
      return { vars: Object.fromEntries(THEME_VARS.map((v) => [v, cs.getPropertyValue(v).trim()]).filter(([, x]) => x)) };
    };
    const sendRows = (source: string) => {
      const s = page.sources[source];
      if (s) post({ mk: 'rows', source, rows: plain(s.visible.get()) });
    };
    const onMessage = (e: MessageEvent) => {
      if (!frame || e.source !== frame.contentWindow) return;
      const m = (e.data ?? {}) as Record<string, unknown>;
      const source = String(m.source ?? '');
      switch (m.mk) {
        case 'hello':
          ready = true;
          post({ mk: 'init', props: plain(props), theme: theme() });
          bind.forEach(sendRows);
          break;
        case 'select': {
          if (!bind.includes(source)) return;
          const row = page.sources[source]?.visible.get()[Number(m.index)];
          page.sources[source]?.select(row ?? null);
          break;
        }
        case 'add':
          if (write.includes(source) && m.row && typeof m.row === 'object' && !Array.isArray(m.row)) void page.addRow(source, plain(m.row));
          break;
        case 'locate':
          if (!geolocation || !navigator.geolocation) return post({ mk: 'location', error: 'geolocation not allowed' });
          navigator.geolocation.getCurrentPosition(
            (p) => post({ mk: 'location', lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, at: p.timestamp }),
            (err) => post({ mk: 'location', error: err.message }),
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
          );
          break;
        case 'open':
          if (popups && /^https?:\/\//.test(String(m.url))) window.open(String(m.url), '_blank', 'noopener');
          break;
        case 'fullscreen':
          full = m.on === true;
          document.documentElement.style.overflow = full ? 'hidden' : '';
          break;
        case 'resize': {
          const n = Number(m.height);
          if (n >= 80 && n <= 2000) h = Math.round(n);
          break;
        }
      }
    };
    addEventListener('message', onMessage);
    const stops = bind.flatMap((source) => {
      const s = page.sources[source];
      if (!s) return [];
      const unsub = s.visible.subscribe(() => { if (ready) sendRows(source); });
      const every = Number((props as Record<string, unknown>).refresh);
      return every > 0 ? [unsub, page.poll(source, every)] : [unsub];
    });
    doc = widgetDocument({ html, csp });
    return () => { if (full) document.documentElement.style.overflow = ''; removeEventListener('message', onMessage); stops.forEach((f) => f()); };
  });
</script>

<iframe bind:this={frame} srcdoc={doc || undefined} onload={onload} title={name} sandbox="allow-scripts" class:full style:height={full ? null : `${h}px`} data-widget={name}></iframe>

<style>
  iframe { display: block; width: 100%; border: 1px solid var(--c-border); border-radius: var(--radius-sm); background: var(--c-surface); }
  iframe.full { position: fixed; inset: 0; z-index: 30; height: 100vh; height: 100dvh; border: 0; border-radius: 0; }
</style>
