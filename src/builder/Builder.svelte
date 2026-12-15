<script lang="ts">
  // Visual page builder: palette + outline (left), canvas with the real blocks or a preview (middle),
  // inspector (right). Specs open from / save to the page store through the HTTP API (pages, templates,
  // skill lessons); a draft is kept in localStorage, and JSON can always be exported for MCP / the CLI.
  // Every build of a page is stored (API): the history dialog views / reopens / restores them, and a built
  // HTML file can be opened again (it embeds its spec). Links: /builder/#open=page:<id> | template:<name> |
  // lesson:<skill>/<slug> | new.
  import Canvas from './Canvas.svelte';
  import Inspector from './Inspector.svelte';
  import Outline from './Outline.svelte';
  import Palette from './Palette.svelte';
  import Render from '../renderer/Render.svelte';
  import { inline } from '../lib/inline.ts';
  import { contextFromItems } from '../catalog/index.ts';
  import { onMount } from 'svelte';
  import { blankSpec, type Spec } from './model.ts';
  import { blockInfo, type Sample } from './schema.ts';
  import { Builder, targetLabel, type Target } from './state.svelte.ts';
  import { ApiError, call, callText, openHtml as showHtml, loadApi, saveApi, type ApiConfig, type PageMeta, type SkillManifest, type SkillMeta } from './api.ts';
  import type { Row } from '../stores/source.ts';

  let props: {
    samples: Record<string, Sample>;
    templates: Record<string, Spec>;
    mocks: Record<string, Row[]>;
  } = $props();
  // The island's props arrive as reactive proxies (not structured-cloneable): work on plain copies.
  // svelte-ignore state_referenced_locally
  const { samples, templates, mocks } = $state.snapshot(props) as typeof props;
  const b = new Builder(blockInfo(), samples);
  let left = $state<'blocks' | 'outline'>('blocks');
  // Side panels can be collapsed to give the canvas the whole width, and made dense (tighter spacing inside
  // them, the canvas keeps its own); remembered per browser.
  const PANELS = 'mk-builder-panels';
  const panels = $state<{ left: boolean; right: boolean; dense: boolean }>({ left: true, right: true, dense: false });
  onMount(() => { try { Object.assign(panels, JSON.parse(localStorage.getItem(PANELS) ?? '{}')); } catch { /* keep both open */ } });
  function toggle(side: 'left' | 'right' | 'dense') {
    panels[side] = !panels[side];
    localStorage.setItem(PANELS, JSON.stringify(panels));
  }
  let api = $state<ApiConfig>(loadApi());
  let dialog = $state<'open' | 'save' | 'api' | 'builds' | null>(null);
  let openTab = $state<'template' | 'page' | 'lesson' | 'html' | 'json'>('template');
  let toast = $state('');
  let busy = $state(false);
  let failure = $state<{ message: string; errors: string[]; conflict?: number } | null>(null);

  const data = $derived(Object.fromEntries(Object.entries((b.spec.data ?? {}) as Record<string, unknown>)
    .map(([k, v]) => [k, (Array.isArray(v) ? v : mocks[String(v)] ?? []) as Row[]])));
  const dataKey = $derived(JSON.stringify(data));

  function flash(text: string) { toast = text; setTimeout(() => { if (toast === text) toast = ''; }, 2500); }
  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    busy = true;
    failure = null;
    try { return await fn(); } catch (e) {
      const err = e as ApiError;
      // 409 stale version / 428 exists but no version sent: both offer "overwrite version n".
      failure = { message: err.message, errors: err.errors ?? [], conflict: err.status === 409 || err.status === 428 ? err.version : undefined };
    } finally { busy = false; }
  }

  // ── open ──
  let pages = $state<PageMeta[] | null>(null);
  let skills = $state<SkillMeta[] | null>(null);
  let skill = $state<{ id: string; version: number; manifest: SkillManifest; lessons: Record<string, Spec> } | null>(null);
  /** Templates kept in the store ("_" = shared, else per project), next to the kit's templates/*.json (props). */
  type StoredTemplate = { project: string; name: string; version: number; title?: string };
  let stored = $state<StoredTemplate[] | null>(null);
  let storedNote = $state('');
  async function loadStored(): Promise<StoredTemplate[]> {
    if (stored) return stored;
    try { stored = await call<StoredTemplate[]>(api, 'GET', '/api/templates?store=1'); storedNote = ''; } catch (e) { stored = []; storedNote = `Không tải được template trong store: ${(e as Error).message}`; }
    return stored;
  }
  const storedGroups = $derived(Object.entries((stored ?? []).reduce<Record<string, StoredTemplate[]>>((g, t) => { (g[t.project] ??= []).push(t); return g; }, {})));
  const kitTemplates = $derived(Object.entries(templates).filter(([name]) => !(stored ?? []).some((t) => t.project === '_' && t.name === name)));
  /** Open a stored template: to edit it (saved back where it lives) or as the start of a new page. */
  async function openStored(t: { project: string; name: string; version?: number }, asNew: boolean) {
    const r = await run(async () => t.project === '_'
      ? { spec: await call<Spec>(api, 'GET', `/api/templates/${t.name}`), version: t.version }
      : await call<{ spec: Spec; version?: number }>(api, 'GET', `/api/projects/${t.project}/templates/${t.name}`));
    if (!r) return;
    // a project template may omit "project": add it so the builder loads that project's components
    const spec = t.project === '_' || typeof r.spec.project === 'string' ? r.spec : { ...r.spec, project: t.project };
    open(spec, asNew ? { kind: 'none' } : { kind: 'template', id: t.name, ...(t.project === '_' ? {} : { project: t.project }), version: r.version });
  }
  /** Site / deep-link id of a template: "<project>.<name>" (project store), a shared store name, or a kit file. */
  async function openTemplateRef(ref: string) {
    const m = ref.match(/^([a-z][a-z0-9-]{0,31})\.(.+)$/);
    if (m) return openStored({ project: m[1], name: m[2] }, false);
    const shared = (await loadStored()).find((t) => t.project === '_' && t.name === ref);
    if (shared) return openStored(shared, false);
    if (templates[ref]) open(templates[ref], { kind: 'template', id: ref });
  }
  let pasted = $state('');
  const slugOf = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, '-');

  async function showOpen(tab: typeof openTab) {
    openTab = tab;
    failure = null;
    if (tab === 'page' && !pages) pages = (await run(() => call<PageMeta[]>(api, 'GET', '/api/pages'))) ?? null;
    if (tab === 'template') await loadStored();
    if (tab === 'lesson' && !skills) skills = (await run(() => call<SkillMeta[]>(api, 'GET', '/api/skills'))) ?? null;
  }
  function confirmDiscard() { return !b.dirty || confirm('Trang đang sửa chưa lưu. Bỏ thay đổi và mở trang khác?'); }
  function open(spec: Spec, target: Target) {
    if (!confirmDiscard()) return;
    b.load(spec, target);
    dialog = null;
    flash(`Đã mở: ${targetLabel(target)}`);
  }
  async function openPage(id: string) {
    const r = await run(() => call<{ version: number; spec: Spec }>(api, 'GET', `/api/pages/${id}`));
    if (r) open(r.spec, { kind: 'page', id, version: r.version });
  }
  async function pickSkill(id: string) {
    const r = await run(() => call<{ version: number; skill: { manifest: SkillManifest; lessons: Record<string, Spec> } }>(api, 'GET', `/api/skills/${id}`));
    if (r) skill = { id, version: r.version, manifest: r.skill.manifest, lessons: r.skill.lessons };
  }
  function openJson() {
    try {
      const spec = JSON.parse(pasted);
      if (!spec || !Array.isArray(spec.body)) throw new Error('cần một page spec có "body"');
      open(spec, { kind: 'none' });
      pasted = '';
    } catch (e) { failure = { message: `JSON không hợp lệ: ${(e as Error).message}`, errors: [] }; }
  }
  async function openFile(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (file) { pasted = await file.text(); openJson(); }
  }

  // ── a built HTML file (it embeds <script id="mk-spec">: the published spec + page id / version) ──
  let htmlNote = $state('');
  async function openHtml(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    htmlNote = '';
    const doc = new DOMParser().parseFromString(await file.text(), 'text/html');
    const raw = doc.getElementById('mk-spec')?.textContent;
    if (!raw) { failure = { message: 'File này không có spec nhúng (build bằng mock-kit bản cũ?): dùng tab JSON hoặc trang gốc.', errors: [] }; return; }
    const embedded = JSON.parse(raw) as { kind: string; id: string; version?: number; spec: Spec };
    if (embedded.kind === 'templates') return openTemplateRef(embedded.id);
    // The embedded spec has no hidden blocks: prefer the stored version it was built from (full spec).
    const id = embedded.id;
    const current = await call<{ version: number; spec: Spec }>(api, 'GET', `/api/pages/${id}`).catch(() => null);
    let spec = embedded.spec;
    let from = 'spec nhúng trong HTML (không có block ẩn)';
    if (embedded.version !== undefined) {
      const stored = await call<{ spec: Spec }>(api, 'GET', `/api/pages/${id}/versions/${embedded.version}`).catch(() => null);
      if (stored) { spec = stored.spec; from = `bản v${embedded.version} trong page store`; }
    }
    open(spec, { kind: 'page', id, version: current?.version ?? 0 });
    flash(`Đã mở ${id} từ ${from}${current && current.version !== embedded.version ? ` — trang hiện ở v${current.version}, Lưu sẽ tạo bản mới` : ''}`);
  }

  // ── builds + versions of the open page ──
  type BuildMeta = { build: number; specVersion?: number; hash: string; size: number; createdAt: string; note?: string };
  type VersionMeta = { version: number; createdAt: string; note?: string };
  let buildList = $state<BuildMeta[] | null>(null);
  let versionList = $state<VersionMeta[]>([]);
  const pageId = $derived(b.target.kind === 'page' ? b.target.id : '');
  const apiBase = $derived(api.base.replace(/\/+$/, ''));
  async function showBuilds() {
    if (!pageId) return;
    dialog = 'builds';
    failure = null;
    buildList = null;
    const id = pageId;
    buildList = (await run(() => call<BuildMeta[]>(api, 'GET', `/api/pages/${id}/builds`))) ?? [];
    versionList = (await run(() => call<{ versions: VersionMeta[] }>(api, 'GET', `/api/pages/${id}/history`)))?.versions ?? [];
  }
  async function openBuildSpec(n: number) {
    const id = pageId;
    const r = await run(() => call<{ spec: Spec; specVersion?: number }>(api, 'GET', `/api/pages/${id}/builds/${n}/spec`));
    if (r) { open(r.spec, { kind: 'page', id, version: (b.target as { version?: number }).version }); flash(`Đã mở spec của build #${n} — Lưu sẽ thành bản mới của ${id}`); }
  }
  async function openVersion(v: number) {
    const id = pageId;
    const r = await run(() => call<{ spec: Spec }>(api, 'GET', `/api/pages/${id}/versions/${v}`));
    if (r) { open(r.spec, { kind: 'page', id, version: (b.target as { version?: number }).version }); flash(`Đã mở v${v} — Lưu sẽ thành bản mới của ${id}`); }
  }
  async function restore(n: number) {
    const id = pageId;
    if (!confirm(`Lưu spec của build #${n} thành phiên bản mới của ${id}?`)) return;
    const r = await run(() => call<{ page: PageMeta }>(api, 'POST', `/api/pages/${id}/builds/${n}/restore`));
    if (r) { b.dirty = false; await openPage(id); flash(`Đã khôi phục build #${n} → v${r.page.version}`); }
  }
  /** Built HTML from the store, in a new tab; images from this site (<site>/tasks/<id>/). */
  async function viewBuild(n: number, win: Window | null = window.open('', '_blank')) {
    const id = pageId;
    const html = await run(() => callText(api, `/api/pages/${id}/builds/${n}`));
    if (html) showHtml(html, new URL(`${import.meta.env.BASE_URL}tasks/${id}/`, location.origin).href, win);
    else win?.close();
  }
  const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.ceil(n / 1024)} KB`);
  const when = (iso: string) => new Date(iso).toLocaleString('vi-VN');

  // ── the page changed on the server (an agent, another tab) while it is open here ──
  let remote = $state<{ version: number; note?: string } | null>(null);
  async function checkRemote() {
    const t = b.target;
    if (t.kind !== 'page' || !t.version || busy || document.hidden) return;
    const r = await call<{ version: number }>(api, 'GET', `/api/pages/${t.id}`).catch(() => null);
    if (!r || r.version === t.version || b.target !== t) { if (r && r.version === t.version) remote = null; return; }
    const h = await call<{ versions: { version: number; note?: string }[] }>(api, 'GET', `/api/pages/${t.id}/history`).catch(() => null);
    remote = { version: r.version, note: h?.versions.find((v) => v.version === r.version)?.note };
  }
  async function reloadRemote() {
    if (b.target.kind !== 'page') return;
    if (b.dirty && !confirm('Bỏ các thay đổi chưa lưu ở đây và tải bản mới trên server?')) return;
    b.dirty = false;
    await openPage(b.target.id);
    remote = null;
  }
  onMount(() => {
    const onFocus = () => void checkRemote();
    addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    const timer = setInterval(onFocus, 60_000);
    return () => { removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); clearInterval(timer); };
  });
  $effect(() => { void b.target; remote = null; });

  // ── project components / theme: loaded from the API when the page declares "project" ──
  $effect(() => {
    const project = typeof b.spec.project === 'string' ? b.spec.project : '';
    if (project === b.project) return;
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(project)) { b.useProject('', {}); return; }
    void call<{ theme?: unknown; components?: unknown[] }>(api, 'GET', `/api/projects/${project}/bundle`).then((bundle) => {
      const context = contextFromItems([
        ...(bundle.components ?? []).map((doc) => ({ kind: 'component', doc })),
        ...(bundle.theme ? [{ kind: 'theme', doc: bundle.theme }] : []),
      ]);
      b.useProject(project, context);
      flash(`Dự án ${project}: ${Object.keys(context.components ?? {}).length} component`);
    }).catch(() => { b.useProject(project, {}); flash(`Không tải được component của dự án ${project} (API?)`); });
  });

  // ── deep links: /builder/#open=page:ID | template:NAME | lesson:SKILL/SLUG | new ──
  onMount(() => {
    const m = location.hash.match(/^#open=(page|template|lesson):(.+)$/);
    if (location.hash === '#new') open(blankSpec(), { kind: 'none' });
    else if (m) {
      const [, kind, ref] = m;
      const name = decodeURIComponent(ref);
      if (kind === 'page') void openPage(name);
      else if (kind === 'template') void openTemplateRef(name);
      else if (kind === 'lesson') {
        const [sk, slug] = name.split('/');
        void pickSkill(sk).then(() => { const spec = skill?.lessons[slug]; if (spec) open(spec, { kind: 'lesson', skill: sk, slug, version: skill!.version }); });
      }
    }
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  });

  // ── save ──
  let saveKind = $state<'page' | 'template' | 'lesson'>('page');
  let saveId = $state('');
  let saveSkill = $state('');
  let saveSlug = $state('');
  let saveProject = $state('');

  let pending: Target | null = null;
  /** force = overwrite the version the server reported in the conflict (the user saw it and chose to). */
  async function saveTo(target: Target, force = false) {
    const forced = force ? failure?.conflict : undefined; // run() clears failure
    if (target.kind === 'none') { dialog = 'save'; return; }
    pending = target;
    const spec = b.spec;
    const r = await run(async (): Promise<Target> => {
      if (target.kind === 'page') {
        const res = await call<{ page: PageMeta }>(api, 'PUT', `/api/pages/${target.id}`, {
          spec, version: force ? forced : target.version,
          unhide: true, note: 'page builder', // hiding / showing in the builder is the user's explicit choice
        });
        return { kind: 'page', id: target.id, version: res.page.version };
      }
      if (target.kind === 'template') {
        // In the store, version-checked like pages: the project's templates, or the shared ones (project "_").
        const path = target.project ? `/api/projects/${target.project}/templates/${target.id}` : `/api/templates/${target.id}`;
        const res = await call<{ item: { version: number } }>(api, 'PUT', path, { spec, version: force ? forced : target.version, note: 'page builder' });
        stored = null; // the Open dialog lists it again with its new version
        return { kind: 'template', id: target.id, ...(target.project ? { project: target.project } : {}), version: res.item.version };
      }
      const res = await call<{ skill: { version: number } }>(api, 'PUT', `/api/skills/${target.skill}/lessons/${target.slug}`, { spec, version: force ? forced : target.version });
      return { ...target, version: res.skill.version };
    });
    if (!r) { if (failure && dialog !== 'save') dialog = 'save'; return; }
    b.saved(r);
    dialog = null;
    flash(`Đã lưu: ${targetLabel(r)}`);
  }
  function saveAs() {
    const t = b.target;
    saveKind = t.kind === 'none' ? 'page' : t.kind;
    saveId = t.kind === 'page' || t.kind === 'template' ? t.id : '';
    saveSkill = t.kind === 'lesson' ? t.skill : '';
    saveSlug = t.kind === 'lesson' ? t.slug : '';
    saveProject = t.kind === 'template' ? t.project ?? '' : typeof b.spec.project === 'string' ? b.spec.project : '';
    failure = null;
    dialog = 'save';
  }
  function submitSave() {
    // A page saved under a new id must not exist yet (version 0): the API answers 409 and the user may overwrite.
    const target: Target = saveKind === 'lesson' ? { kind: 'lesson', skill: saveSkill.trim(), slug: slugOf(saveSlug.trim()) }
      : saveKind === 'page' ? { kind: 'page', id: saveId.trim(), version: 0 }
      : { kind: 'template', id: saveId.trim(), ...(saveProject.trim() ? { project: saveProject.trim() } : {}) };
    const same = JSON.stringify({ ...b.target, version: undefined }) === JSON.stringify({ ...target, version: undefined });
    void saveTo(same ? b.target : target);
  }
  async function buildAndView() {
    if (b.target.kind !== 'page') return;
    const id = b.target.id;
    const win = window.open('', '_blank'); // now, while the click still counts (popup blockers)
    win?.document.write('<p style="font:14px sans-serif;padding:2em">Đang build…</p>');
    if (b.dirty) await saveTo(b.target);
    if (b.dirty) { win?.close(); return; }
    const r = await run(() => call<{ build?: { build: number } }>(api, 'POST', `/api/pages/${id}/build`));
    if (!r) { win?.close(); dialog = 'builds'; return; }
    if (r.build) { flash(`Build #${r.build.build} đã lưu vào page store`); await viewBuild(r.build.build, win); }
    else if (win) win.location.href = `${apiBase}/preview/${id}/`;
  }

  // ── export ──
  const specJson = () => `${JSON.stringify(b.spec, null, 2)}\n`;
  function download() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([specJson()], { type: 'application/json' }));
    a.download = `${b.target.kind === 'page' || b.target.kind === 'template' ? b.target.id : b.target.kind === 'lesson' ? b.target.slug : 'page'}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }
  async function copy() { await navigator.clipboard.writeText(specJson()); flash('Đã chép JSON spec'); }

  // ── keyboard ──
  function onkeydown(e: KeyboardEvent) {
    const typing = (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]');
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveTo(b.target); return; }
    if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); toggle(e.shiftKey ? 'right' : 'left'); return; }
    if (typing) return;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) b.redo(); else b.undo(); }
    else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); b.redo(); }
    else if (mod && e.key.toLowerCase() === 'd' && b.selected) { e.preventDefault(); b.duplicateAt(b.selected); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && b.selected) { e.preventDefault(); b.removeAt(b.selected); }
    else if (e.key === 'Escape') { if (dialog) dialog = null; else b.select(null); }
  }
</script>

<svelte:window {onkeydown} />

<div class="app" class:noleft={!panels.left} class:noright={!panels.right} class:dense={panels.dense}>
  <header class="bar">
    <button class="side" class:on={panels.left} onclick={() => toggle('left')} aria-pressed={panels.left}
      title={`${panels.left ? 'Ẩn' : 'Hiện'} thanh Block / Cấu trúc (Ctrl+B)`}>◧</button>
    <strong class="brand">mock-kit · Page builder</strong>
    <span class="target" class:dirty={b.dirty} title="Phiên bản đang mở trong builder">{targetLabel(b.target)}{b.dirty ? ' • chưa lưu' : ''}</span>
    <span class="grow"></span>
    <button onclick={() => { dialog = 'open'; showOpen(openTab); }}>Mở…</button>
    <button onclick={() => open(blankSpec(), { kind: 'none' })}>Trang trống</button>
    <span class="sep"></span>
    <button onclick={() => b.undo()} disabled={!b.canUndo} title="Hoàn tác (Ctrl+Z)">↶</button>
    <button onclick={() => b.redo()} disabled={!b.canRedo} title="Làm lại (Ctrl+Y)">↷</button>
    <span class="sep"></span>
    <div class="seg">
      <button class:on={b.mode === 'edit'} onclick={() => (b.mode = 'edit')}>Sửa</button>
      <button class:on={b.mode === 'preview'} onclick={() => (b.mode = 'preview')}>Xem trước</button>
    </div>
    <span class="sep"></span>
    <span class="status" class:bad={b.errors.length > 0} title={b.errors.join('\n')}>
      {b.errors.length ? `✗ ${b.errors.length} lỗi` : '✓ hợp lệ'}
    </span>
    <button onclick={copy} title="Chép JSON spec">Chép JSON</button>
    <button onclick={download} title="Tải file JSON">Tải JSON</button>
    {#if b.hidden}<span class="hiddenc" title="Các block này vẫn ở trong spec nhưng không có trong bản build / publish">⊘ {b.hidden} ẩn</span>{/if}
    {#if b.target.kind === 'page'}
      <button onclick={buildAndView} disabled={busy} title="Lưu, build trang (lưu bản build vào page store) và mở">Build & xem</button>
      <button onclick={showBuilds} title="Các bản build và phiên bản đã lưu của trang">Lịch sử</button>
    {/if}
    <button onclick={saveAs}>Lưu thành…</button>
    <button class="primary" onclick={() => saveTo(b.target)} disabled={busy} title="Ctrl+S">Lưu</button>
    <button onclick={() => (dialog = 'api')} title="Cấu hình API">⚙</button>
    <button class="side dense-btn" class:on={panels.dense} onclick={() => toggle('dense')} aria-pressed={panels.dense}
      title="Dense: giảm padding trong các panel">Gọn</button>
    <button class="side" class:on={panels.right} onclick={() => toggle('right')} aria-pressed={panels.right}
      title={`${panels.right ? 'Ẩn' : 'Hiện'} thanh thuộc tính (Ctrl+Shift+B)`}>◨</button>
  </header>

  {#if remote}
    <div class="remote" role="alert">
      Trang trên server đã sang <b>v{remote.version}</b>{remote.note ? ` (${remote.note})` : ''} sau bản v{(b.target as { version?: number }).version} đang mở ở đây.
      {b.dirty ? 'Lưu lúc này sẽ bị từ chối (xung đột) — tải bản mới rồi sửa lại, hoặc chọn ghi đè khi lưu.' : ''}
      <button onclick={reloadRemote}>Tải bản v{remote.version}</button>
      <button onclick={() => (remote = null)}>Để sau</button>
    </div>
  {/if}

  <aside class="left" hidden={!panels.left}>
    <div class="seg full">
      <button class:on={left === 'blocks'} onclick={() => (left = 'blocks')}>Block</button>
      <button class:on={left === 'outline'} onclick={() => (left = 'outline')}>Cấu trúc</button>
    </div>
    <div class="scroll">{#if left === 'blocks'}<Palette {b} />{:else}<Outline {b} />{/if}</div>
  </aside>

  <main class="center">
    {#if b.mode === 'edit'}
      {#key dataKey}<Canvas {b} {data} />{/key}
    {:else}
      <div class="preview">
        {#if b.hidden}<p class="muted">Xem trước như bản publish: {b.hidden} block ẩn không hiển thị.</p>{/if}
        <h1>{b.spec.title}</h1>
        {#if b.spec.summary}<p class="muted">{@html inline(String(b.spec.summary))}</p>{/if}
        {#key JSON.stringify(b.spec)}
          <svelte:boundary>
            <Render body={b.published} {data} />
            {#snippet failed()}<p class="bad">Chưa xem trước được: sửa các lỗi trước.</p>{/snippet}
          </svelte:boundary>
        {/key}
      </div>
    {/if}
  </main>

  <aside class="right" hidden={!panels.right}><div class="scroll"><Inspector {b} /></div></aside>
</div>

{#if toast}<div class="toast" role="status">{toast}</div>{/if}

{#if dialog}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="backdrop" onclick={(e) => { if (e.target === e.currentTarget) dialog = null; }}>
    <div class="dialog" role="dialog" aria-modal="true">
      {#if dialog === 'open'}
        <h2>Mở</h2>
        <div class="seg">
          <button class:on={openTab === 'template'} onclick={() => showOpen('template')}>Template</button>
          <button class:on={openTab === 'page'} onclick={() => showOpen('page')}>Trang (page store)</button>
          <button class:on={openTab === 'lesson'} onclick={() => showOpen('lesson')}>Bài học skill</button>
          <button class:on={openTab === 'html'} onclick={() => showOpen('html')}>HTML đã build</button>
          <button class:on={openTab === 'json'} onclick={() => showOpen('json')}>JSON</button>
        </div>
        {#if openTab === 'template'}
          <ul class="pick">
            <li class="track">Kit (templates/*.json)</li>
            {#each kitTemplates as [name, spec] (name)}
              <li>
                <span><b>{name}</b> — {spec.title}</span>
                <span>
                  <button onclick={() => open(spec, { kind: 'none' })}>Dùng làm trang mới</button>
                  <button onclick={() => open(spec, { kind: 'template', id: name })}>Sửa template</button>
                </span>
              </li>
            {/each}
            {#each storedGroups as [project, list] (project)}
              <li class="track">{project === '_' ? 'Chung (store)' : `Dự án ${project}`}</li>
              {#each list as t (t.name)}
                <li>
                  <span><b>{t.name}</b>{t.title ? ` — ${t.title}` : ''} <span class="muted">v{t.version}</span></span>
                  <span>
                    <button onclick={() => openStored(t, true)}>Dùng làm trang mới</button>
                    <button onclick={() => openStored(t, false)}>Sửa template</button>
                  </span>
                </li>
              {/each}
            {/each}
            {#if storedNote}<li class="muted">{storedNote}</li>{/if}
          </ul>
        {:else if openTab === 'page'}
          {#if pages}
            <ul class="pick">
              {#each pages as p (p.id)}<li><span><b>{p.id}</b> — {p.title} <span class="muted">v{p.version}</span></span><button onclick={() => openPage(p.id)}>Mở</button></li>{/each}
              {#if pages.length === 0}<li class="muted">Page store trống.</li>{/if}
            </ul>
          {/if}
        {:else if openTab === 'lesson'}
          {#if skill}
            <p><button onclick={() => (skill = null)}>← Skill khác</button> <b>{skill.manifest.title}</b></p>
            <ul class="pick">
              {#each skill.manifest.tracks as track (track.title)}
                <li class="track">{track.title}</li>
                {#each track.lessons as l (l.id)}
                  {@const spec = skill.lessons[slugOf(l.id)]}
                  <li>
                    <span><b>{l.id}</b> — {l.title}</span>
                    {#if spec}
                      <button onclick={() => open(spec, { kind: 'lesson', skill: skill!.id, slug: slugOf(l.id), version: skill!.version })}>Mở</button>
                    {:else}
                      <button onclick={() => open({ title: l.title, body: blankSpec().body }, { kind: 'lesson', skill: skill!.id, slug: slugOf(l.id), version: skill!.version })}>Soạn mới</button>
                    {/if}
                  </li>
                {/each}
              {/each}
            </ul>
          {:else if skills}
            <ul class="pick">
              {#each skills as s (s.id)}<li><span><b>{s.id}</b> — {s.title} <span class="muted">{s.lessons} bài</span></span><button onclick={() => pickSkill(s.id)}>Chọn</button></li>{/each}
            </ul>
          {/if}
        {:else if openTab === 'html'}
          <p class="muted">Chọn file <code>index.html</code> mock-kit đã build (tải về từ artifact, <code>out/&lt;id&gt;/…</code> hoặc bản build trong page store).
            Trang build gần đây có nhúng spec + id + phiên bản: builder mở lại đúng phiên bản đó từ page store (gồm cả block ẩn); không có thì dùng spec nhúng.</p>
          <input type="file" accept=".html,text/html" onchange={openHtml} />
          {#if htmlNote}<p class="muted">{htmlNote}</p>{/if}
        {:else}
          <textarea class="paste" rows="10" placeholder="Dán JSON page spec…" bind:value={pasted}></textarea>
          <div class="row">
            <input type="file" accept=".json,application/json" onchange={openFile} />
            <button class="primary" onclick={openJson} disabled={!pasted.trim()}>Mở JSON</button>
          </div>
        {/if}
      {:else if dialog === 'save'}
        <h2>Lưu vào page store</h2>
        <label>Loại
          <select bind:value={saveKind}>
            <option value="page">Trang (tasks — page store)</option>
            <option value="template">Template (store: chung hoặc của một dự án)</option>
            <option value="lesson">Bài học của skill</option>
          </select>
        </label>
        {#if saveKind === 'lesson'}
          <label>Skill id <input bind:value={saveSkill} placeholder="debugging" /></label>
          <label>Bài (id trong manifest, vd 1.2) <input bind:value={saveSlug} placeholder="1-2" /></label>
        {:else}
          <label>{saveKind === 'page' ? 'Page id' : 'Tên template'} <input bind:value={saveId} placeholder={saveKind === 'page' ? 'TASK-123' : 'my-report'} /></label>
          {#if saveKind === 'template'}
            <label>Dự án <input bind:value={saveProject} placeholder="trống = template chung" /></label>
          {/if}
        {/if}
        <div class="row">
          <button onclick={() => (dialog = null)}>Huỷ</button>
          <button class="primary" disabled={busy || (saveKind === 'lesson' ? !saveSkill || !saveSlug : !saveId)} onclick={submitSave}>Lưu</button>
        </div>
      {:else if dialog === 'builds'}
        <h2>Lịch sử của {pageId}</h2>
        <h3>Bản build <span class="muted">(mỗi lần build 1 trang qua API / MCP / CLI được lưu kèm spec)</span></h3>
        {#if buildList}
          <ul class="pick">
            {#each buildList as m (m.build)}
              <li>
                <span><b>#{m.build}</b> {m.specVersion ? `· spec v${m.specVersion}` : ''} · {size(m.size)} · <span class="muted">{when(m.createdAt)}{m.note ? ` · ${m.note}` : ''}</span></span>
                <span>
                  <button onclick={() => viewBuild(m.build)} title="Mở bản build này trong tab mới">Xem</button>
                  <button onclick={() => openBuildSpec(m.build)} title="Mở spec của bản build này để sửa">Mở để sửa</button>
                  <button onclick={() => restore(m.build)} title="Lưu spec của bản build thành phiên bản mới">Khôi phục</button>
                </span>
              </li>
            {/each}
            {#if buildList.length === 0}<li class="muted">Chưa có bản build nào: bấm “Build & xem”.</li>{/if}
          </ul>
        {/if}
        {#if versionList.length}
          <h3>Phiên bản spec <span class="muted">(page store SQL giữ 50 bản gần nhất)</span></h3>
          <ul class="pick">
            {#each versionList as v (v.version)}
              <li><span><b>v{v.version}</b> <span class="muted">{when(v.createdAt)}{v.note ? ` · ${v.note}` : ''}</span></span><button onclick={() => openVersion(v.version)}>Mở</button></li>
            {/each}
          </ul>
        {/if}
      {:else if dialog === 'api'}
        <h2>Kết nối API</h2>
        <p class="muted">Builder lưu / mở trang qua HTTP API của mock-kit (<code>npm run api</code>). Origin của trang này phải có trong <code>MOCKKIT_API_CORS</code>.</p>
        <label>URL <input bind:value={api.base} /></label>
        <label>Bearer token (<code>MOCKKIT_API_TOKEN</code>, để trống nếu API chạy không token) <input type="password" bind:value={api.token} /></label>
        <div class="row">
          <button onclick={async () => { const r = await run(() => call<PageMeta[]>(api, 'GET', '/api/pages')); if (r) flash(`API OK · ${r.length} trang`); }}>Kiểm tra</button>
          <button class="primary" onclick={() => { saveApi(api); pages = null; skills = null; dialog = null; flash('Đã lưu cấu hình API'); }}>Lưu</button>
        </div>
      {/if}

      {#if failure}
        <div class="failure">
          <b>{failure.message}</b>
          {#if failure.errors.length}<ul>{#each failure.errors as e (e)}<li>{e}</li>{/each}</ul>{/if}
          {#if failure.conflict !== undefined}
            <button onclick={() => saveTo(pending ?? b.target, true)}>Ghi đè bản v{failure.conflict}</button>
          {/if}
        </div>
      {/if}
      {#if busy}<p class="muted">Đang xử lý…</p>{/if}
    </div>
  </div>
{/if}

<style>
  .app {
    --lw: 270px; --rw: 360px;
    height: 100vh; display: grid; grid-template-columns: var(--lw) minmax(0, 1fr) var(--rw); grid-template-rows: auto auto minmax(0, 1fr);
    grid-template-areas: 'bar bar bar' 'remote remote remote' 'left center right'; background: var(--c-bg); color: var(--c-text);
  }
  .bar {
    grid-area: bar; display: flex; align-items: center; gap: var(--s-2); flex-wrap: wrap;
    padding: var(--s-2) var(--s-3); border-bottom: 1px solid var(--c-border); background: var(--c-surface);
  }
  .brand { font-size: var(--fs-sm); }
  .target { font-size: var(--fs-sm); color: var(--c-text-muted); }
  .target.dirty { color: var(--c-warn); }
  .grow { flex: 1; }
  .sep { width: 1px; height: 20px; background: var(--c-border); }
  .app.noleft { --lw: 0px; }
  .app.noright { --rw: 0px; }
  aside[hidden] { display: none; }
  .side { font-size: 15px; line-height: 1; padding: 3px 6px; color: var(--c-text-muted); }
  .side.on { color: var(--c-primary); }
  .dense-btn { font-size: 13px; }
  .dense-btn.on { background: var(--c-surface-2); border-color: var(--c-primary); }
  /* dense: the side panels' spacing tokens shrink (same steps as the compact theme density) */
  .dense > .left, .dense > .right { --s-1: 3px; --s-2: 5px; --s-3: 8px; --s-4: 12px; --s-5: 16px; --s-6: 24px; }
  .dense > .bar { padding-block: var(--s-1); }
  .left { grid-area: left; border-right: 1px solid var(--c-border); background: var(--c-surface); display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; }
  .right { grid-area: right; border-left: 1px solid var(--c-border); background: var(--c-surface); min-height: 0; }
  .scroll { overflow: auto; height: 100%; }
  .center { grid-area: center; overflow: auto; min-height: 0; }
  .preview { max-width: 980px; margin: 0 auto; padding: var(--s-5); display: grid; gap: var(--s-4); }
  h1 { font-size: var(--fs-2xl); }
  button {
    font: inherit; font-size: 13px; padding: 3px var(--s-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
    background: var(--c-surface); color: var(--c-text); cursor: pointer;
  }
  button:disabled { opacity: 0.45; cursor: default; }
  .primary { background: var(--c-primary); color: var(--c-primary-text); border-color: var(--c-primary); }
  .seg { display: inline-flex; }
  .seg button { border-radius: 0; margin-left: -1px; }
  .seg button:first-child { border-radius: var(--radius-sm) 0 0 var(--radius-sm); margin-left: 0; }
  .seg button:last-child { border-radius: 0 var(--radius-sm) var(--radius-sm) 0; }
  .seg button.on { background: var(--c-primary); color: var(--c-primary-text); border-color: var(--c-primary); }
  .seg.full { display: flex; padding: var(--s-2) var(--s-3) 0; }
  .seg.full button { flex: 1; }
  .status { font-size: 13px; color: var(--c-success); }
  .hiddenc { font-size: 12px; color: var(--c-warn); }
  .remote {
    grid-area: remote; display: flex; flex-wrap: wrap; gap: var(--s-2); align-items: center; padding: var(--s-2) var(--s-3);
    background: var(--c-warn-bg); color: var(--c-warn); font-size: var(--fs-sm); border-bottom: 1px solid var(--c-border);
  }
  .dialog h3 { font-size: var(--fs-md); margin: 0; }
  .btn {
    font-size: 13px; padding: 3px var(--s-2); border: 1px solid var(--c-border); border-radius: var(--radius-sm);
    background: var(--c-surface); color: var(--c-text); text-decoration: none;
  }
  .status.bad, .bad { color: var(--c-danger); }
  .toast {
    position: fixed; right: var(--s-4); bottom: var(--s-4); z-index: 20; padding: var(--s-2) var(--s-4);
    border-radius: var(--radius-sm); background: var(--c-text); color: var(--c-bg); font-size: var(--fs-sm);
  }
  .backdrop { position: fixed; inset: 0; z-index: 10; background: rgb(0 0 0 / 0.35); display: grid; place-items: start center; padding-top: 8vh; }
  .dialog {
    width: min(720px, 94vw); max-height: 80vh; overflow: auto; display: grid; gap: var(--s-3);
    padding: var(--s-4); border-radius: var(--radius); background: var(--c-surface); box-shadow: var(--shadow); border: 1px solid var(--c-border);
  }
  .dialog h2 { font-size: var(--fs-lg); }
  .dialog label { display: grid; gap: 4px; font-size: var(--fs-sm); }
  .dialog input, .dialog select, .paste {
    font: inherit; font-size: var(--fs-sm); padding: 4px var(--s-2); border: 1px solid var(--c-border);
    border-radius: var(--radius-sm); background: var(--c-surface); color: var(--c-text);
  }
  .paste { font-family: var(--font-mono); font-size: 12px; width: 100%; }
  .row { display: flex; gap: var(--s-2); justify-content: flex-end; align-items: center; }
  .pick { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
  .pick li { display: flex; justify-content: space-between; align-items: center; gap: var(--s-2); padding: 4px var(--s-2); border-radius: var(--radius-sm); font-size: var(--fs-sm); }
  .pick li:hover { background: var(--c-surface-2); }
  .pick li.track { font-weight: 600; color: var(--c-text-muted); margin-top: var(--s-2); }
  .pick li > span:last-child { display: flex; gap: var(--s-1); flex: none; }
  .failure { padding: var(--s-3); border-radius: var(--radius-sm); background: var(--c-danger-bg); color: var(--c-danger); font-size: var(--fs-sm); display: grid; gap: var(--s-2); }
  .failure ul { margin: 0; padding-left: var(--s-4); }
  .failure button { justify-self: start; }
  @media (max-width: 1100px) { .app { --lw: 220px; --rw: 300px; } }
</style>
