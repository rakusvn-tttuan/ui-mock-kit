# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

# mock-kit — rules for Claude

Goal: one consistent static page per task, generated from a small JSON spec. Two page kinds share one catalog:
**app mocks** (data + interactive blocks) and **documents** (reports: sections, tickets, tables, code, screenshots).

## Commands

Node ≥ 22.18 runs the `.ts` files directly (type stripping, no compile step), so use only erasable TS syntax (no
`enum`/`namespace`/parameter properties) and write relative imports with the `.ts` extension.

```bash
npm run dev                          # Astro dev server, http://localhost:4321 (no auth layer)
npm run build                        # dist/ (static HTML per task/template/skill/lesson)
npm run check                        # layer boundaries + validate every tasks/, templates/, skills/ spec
npm test                             # node --test over src/, mcp/, test/
node --test src/lib/bisect.test.ts   # one test file (add --test-name-pattern="…" for one case)
npm run build && npm run serve       # middleware + /api/rows + embedded PGlite, http://localhost:8787, password "dev"
npm run mcp                          # the mock-kit MCP server (normally started by Claude Code via .mcp.json)
npm run kit -- catalog               # the catalog without MCP: catalog | block <Name> | templates | new <id> [template] | check <file>
```

Vercel runs `npm run check && npm run db:migrate && npm run build` (`vercel.json`); `db:migrate` is a no-op without `DATABASE_URL`.

## Making / editing a task page (default workflow)

Use the `mock-kit` MCP tools. Do NOT write Svelte/HTML/CSS for a task.

1. `get_template()` → start from a template if the kind exists (e.g. `bug-report`); `list_catalog` once;
   `get_component(name)` = signature + a working example of one block.
2. `create_page(id, spec)` → saved to `tasks/<id>.json` if valid; fix the listed paths if not.
3. Edits: `get_page` then `patch_page(id, ops)` (JSON Patch). Never resend the whole spec for a small change.
4. `build` → `dist/tasks/<id>/index.html`.

Mock data: inline rows in `data` for small sets; otherwise `tasks/mock/<name>.json`.
Rows added via `Form` that must survive reloads: list the source in `"persist": [...]` (saved to Postgres via `/api/rows`
when the deployment has `DATABASE_URL`; otherwise kept in memory automatically).
Images: `public/tasks/<id>/<file>`, referenced by file name (`Gallery.src`).

Long lists: `Table` / `DataTable` with `tools: ["search","sort","filter","columns"]` (multi-column sort and filters, column picker).
Long multi-part reports: page `"layout": "tabs"` (body = Sections with `id`, one tab each; sticky bar with contents,
open / close all Cards, light / dark theme, back to top) — start from template `hanbai-workrequest`.
Every block can be tried at `/catalog/` (playground: live options, copy the spec); the same data is served as `/catalog.json`.

**New page from scratch → `.claude/skills/build-page/SKILL.md`.**
**Rebuilding an existing HTML page / artifact → follow `.claude/skills/rebuild-page/SKILL.md`.**
Never read raw HTML with base64 into context: use `inspect_html` + `import_assets` (or `scripts/import-html.ts`).

## Skills (lesson series)

`/skills/<skill>/` = manifest `skills/<skill>.json` (schema `src/catalog/skill.ts`: tracks → lessons) + one lesson per page.
**New skills: write each lesson as a page spec `skills/<skill>/<lesson slug>.json`** (same format as a task; slug `1.3` → `1-3`),
built from the catalog like any task — walkthrough blocks (Steps, Terminal, Code, Table, Cards, Dialogue for story scenes) and practice blocks
(Quiz, Bisect, Reduce, Shell, Threads, DebugTrace, AlgoTrace; pages using them hydrate) and LineChart for charts.
Missing interaction → add a generic block, not a page-specific app.
`"gated": true` in a manifest locks each lesson until its deps are passed: every ready lesson needs a `Quiz` with `pass`
(percent); progress lives in the browser (`src/lib/progress.ts`, applied by `SkillLayout`), so the lock is soft.
A skill told as a story keeps its bible in `skills/<skill>/STORY.md` (cast, places, timeline, roles assigned before
parallel authors start): read it before writing a Dialogue; `npm run check` rejects speakers missing from its Nhân vật table.
Legacy: ML Viz / Test Viz are prebuilt apps imported with `node scripts/import-skill.ts <project dir> --id <skill> [--build]`
(manifest `app` + `public/skills/<skill>/app.html`, lessons shown in a frame); re-import instead of hand-editing their lists.

## Changing the kit itself

Layers, imports allowed only downward (enforced by `npm run check`):

| layer | may import | role |
|---|---|---|
| `src/tokens` | – | CSS variables, the only source of visual values |
| `src/lib` | – | pure helpers (format, safe inline markup) |
| `src/catalog` | – | Zod schemas = contract for specs (no svelte/nanostores) |
| `src/ui` | lib | stateless primitives: props in, events out |
| `src/stores` | lib | nanostores state + actions, no UI |
| `src/blocks` | ui, stores, catalog, lib | catalog blocks; props `PropsOf<'Name'>`, containers `ContainerProps<'Name'>` |
| `src/renderer` | blocks, stores, catalog, lib | spec → components, page state, build-time loader |
| `src/layouts` / `src/pages` | tokens, lib / layouts, renderer, lib | static Astro shell (header, TOC, skills sidebar) + routes (home, login, `[kind]/[id]`, `skills/…`) |
| `mcp`, `scripts` | catalog / mcp, api, middleware.js | tools for Claude, CI checks, db:migrate, local server |
| `api/*.js`, root `middleware.js` | – (npm packages only) | **deploy entrypoints**: plain JS + JSDoc, self-contained (Vercel compiles them one by one; relative `.ts` imports break at runtime). Tests in `test/` |

New block = entry in `src/catalog/blocks.ts` + component in `src/blocks/` + line in `src/renderer/registry.ts`
+ example and group in `src/catalog/examples.ts` (shown in the `/catalog/` playground, returned by `get_component`; a test requires it).

How a page gets built: `src/renderer/load.ts` (task/template routes `src/pages/[kind]/[id].astro`) and `src/renderer/skills.ts`
(lesson routes) glob the spec JSON at build time, validate it with the catalog (an invalid spec fails the build with the
same path-style errors MCP returns) and resolve `data` refs from `tasks/mock/`. A page hydrates (`<Render client:load>`)
only if it has data sources or uses a block marked `interactive` in `blocks.ts` (`true`, or a test on the props:
a `Table` is interactive only with `tools`); otherwise it ships as static
HTML and `astro.config.mjs` strips all HTML comments from it. Blocks sharing a `source` share state via `src/stores/`.
Interactive practice blocks keep their logic as a pure state machine in `src/lib/<name>.ts` with a co-located
`*.test.ts` (see `bisect.ts`, `ddmin.ts`, `shell.ts`, `tablekit.ts` for the table tools); the Svelte component only renders it.
Catalog props describe content, never styling. Styles: only `var(--…)` from tokens, scoped `<style>`.
New recurring page kind → `templates/<kind>.json` (validated by tests).
The tabs layout lives in `src/layouts/TaskLayout.astro`: plain links + one inline script that shows the active tab with a
generated CSS rule (it never edits block DOM, so it works on static and hydrated pages; without JS all sections show).
Theme = `data-theme` on `<html>` (tokens.css), saved in localStorage `mock-kit:theme`.
Document pages (no `data`) are NOT hydrated: a block used there must render correctly as static HTML
(interactivity only via the layout's delegated script, like Gallery's `data-zoom`).

Before committing: `npm run check && npm test && npm run build`. Commit per concern.
Full stack locally (middleware + API + embedded Postgres): `npm run build && npm run serve`.
