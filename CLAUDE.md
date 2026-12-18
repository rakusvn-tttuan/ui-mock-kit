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
npm test                             # node --test over src/, db/, mcp/, test/
node --test src/lib/bisect.test.ts   # one test file (add --test-name-pattern="…" for one case)
npm run build && npm run serve       # middleware + /api/rows + embedded PGlite, http://localhost:8787, password "dev"
npm run mcp                          # the mock-kit MCP server (normally started by Claude Code via .mcp.json)
npm run api                          # HTTP API for agents (mcp/http.ts) + MCP over HTTP at /mcp, http://127.0.0.1:8790
npm run page -- <cmd>                # page store CLI: list|get|put|patch|rm|history|revert|import|export|build [id|--home]|layout
                                     #   builds <id>|build-get <id> <n>|build-restore <id> <n> (stored builds)
                                     #   skills|skill-get|skill-import|skill-export|skill-rm|dump (→ Postgres SQL, docs/postgres-import.md)
MOCKKIT_API_TOKEN=… docker compose up --build -d   # API :8790 + site :8787 in one container (scripts/docker-start.ts)
```

Dependencies: pnpm (`pnpm-lock.yaml`; `npm run x` ≡ `pnpm run x`). Vercel runs `pnpm run check && pnpm run db:migrate && pnpm run build` (`vercel.json`); `db:migrate` is a no-op without `DATABASE_URL`.

Page store (`db/`, driver from `.env`): `PAGE_STORE=file` (default, `tasks/*.json` + `skills/`) | `sqlite` (`SQLITE_FILE`, built-in
`node:sqlite`) | `postgres` (`DATABASE_URL`). Task pages, **skills** (manifest, lesson pages, STORY.md, prebuilt app
files: `mk_skills*` tables) and **project items** (templates, components, themes: `mk_project_items`; shared templates =
project `_`, the file driver keeps them in `templates/`) are read and written only through it (API, CLI, build, `npm run check`). SQL drivers keep the last 50 versions, inline `tasks/mock` refs on save and store page images
(`putAsset`); `db:migrate` seeds an empty SQL store (tasks, and skills when it has none) and writes stored images /
skill app files to `public/tasks/` / `public/skills/` before a build (Vercel + Neon:
`PAGE_STORE=postgres`; the API triggers production with `POST /api/deploy`).

## Making / editing a task page (default workflow)

Use the `mock-kit` MCP tools. Do NOT write Svelte/HTML/CSS for a task.

1. `get_template()` → start from a template if the kind exists (e.g. `bug-report`); `list_catalog` once.
2. `create_page(id, spec)` → saved to the page store if valid; fix the listed paths if not.
3. Edits: `get_page` then `patch_page(id, ops, version)` (JSON Patch). Never resend the whole spec for a small change.
   Writes are checked both ways against the page builder (`mcp/pages.ts` WriteOptions): an existing page needs the
   version read (428 / 409), a write that drops `hidden` is refused unless `unhide`, `/html` refuses a stale build.
4. `build` with `id` → `out/<id>/tasks/<id>/index.html` (only that page), **kept in the store as build #n** with its spec
   (`page_builds`); without → whole site in `dist/`.
5. Any block may carry `"hidden": true`: stays in the spec, left out of the build (`publishedBody`, `src/catalog/page.ts`).

Project scope (`docs/projects.md`, `mcp/projects.ts`): a page with `"project": "<key>"` may use that project's
**components** (catalog blocks composed as data, `src/catalog/component.ts`, expanded before validation / build),
**templates** and **theme** (token skins, `src/catalog/theme.ts`; `"skin"` on the page or a block). Stored per project in
the page store (`mk_project_items` / `projects/<key>/`); MCP: `list_catalog(project)`, `save_component`,
`save_template`, `save_theme`, `import_project` (whole bundle from the project repo, e.g. `docs/examples/cq.bundle.json`).

Artifact reports: add `"layout": {…}` (`src/catalog/layout.ts`) → artifact frame (sticky nav, tabs = top-level Sections
with `id`, grid / single, Mục lục, Mở hết/Đóng hết, theme). Start from `get_template("artifact-report")`.
Default layout for all pages: `layout_settings`. Agents without MCP: the HTTP API (`mcp/http.ts`, same validation).
Remote agents: `/mcp` (same tools, `mcp/tools.ts`; no server file paths) and the Claude Code plugin in `plugins/mock-kit/`
(`/api/setup.sh` installs it; marketplace `.claude-plugin/marketplace.json`), see `AGENTS.md`, `docs/container.md`.
Humans: the drag-and-drop page builder at `/builder/` (`src/builder/`, saves pages / templates / skill lessons through the API).

Mock data: inline rows in `data` for small sets; otherwise `tasks/mock/<name>.json`.
Rows added via `Form` / `DataTable.actions` that must survive reloads: list the source in `"persist": [...]` (saved to Postgres via `/api/rows`
when the deployment has `DATABASE_URL`; otherwise kept in memory automatically).
Images: `public/tasks/<id>/<file>`, referenced by file name (`Gallery.src`).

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
| `src/renderer` | blocks, stores, catalog, lib, db | spec → components, page state, build-time loader (tasks from the page store) |
| `src/builder` | renderer, blocks, stores, catalog, ui, lib | visual page builder (client-only Svelte app at `/builder/`); tree edits are pure functions in `model.ts` (tested) |
| `src/layouts` / `src/pages` | tokens, lib / layouts, renderer, builder, lib | static Astro shell (header, TOC, skills sidebar) + routes (home, login, `[kind]/[id]`, `skills/…`) |
| `db` | – | page store: `PageStore` contract, file / SQLite / Postgres drivers, `.env` config (Node only) |
| `mcp`, `scripts` | catalog, db / mcp, api, db, middleware.js | tools for Claude (MCP + HTTP API, `mcp/pages.ts` service), CI checks, db:migrate, local servers, page CLI |
| `api/*.js`, root `middleware.js` | – (npm packages only) | **deploy entrypoints**: plain JS + JSDoc, self-contained (Vercel compiles them one by one; relative `.ts` imports break at runtime). Tests in `test/` |

New block = entry in `src/catalog/blocks.ts` + component in `src/blocks/` + line in `src/renderer/registry.ts`.

How a page gets built: `src/renderer/load.ts` (task/template routes `src/pages/[kind]/[id].astro`; tasks from the page store,
`MOCKKIT_ONLY=<id>` limits the build to one task) and `src/renderer/skills.ts`
(lesson routes) glob the spec JSON at build time, validate it with the catalog (an invalid spec fails the build with the
same path-style errors MCP returns) and resolve `data` refs from `tasks/mock/`. A page hydrates (`<Render client:load>`)
only if it has data sources or uses a block marked `interactive: true` in `blocks.ts`; otherwise it ships as static
HTML and `astro.config.mjs` strips all HTML comments from it. Blocks sharing a `source` share state via `src/stores/`.
Interactive practice blocks keep their logic as a pure state machine in `src/lib/<name>.ts` with a co-located
`*.test.ts` (see `bisect.ts`, `ddmin.ts`, `shell.ts`); the Svelte component only renders it.
Catalog props describe content, never styling. Styles: only `var(--…)` from tokens, scoped `<style>`.
New recurring page kind → `templates/<kind>.json` (validated by tests).
Document pages (no `data`) are NOT hydrated: a block used there must render correctly as static HTML
(interactivity only via the layout's delegated script, like Gallery's `data-zoom`).

Before committing: `npm run check && npm test && npm run build`. Commit per concern.
Full stack locally (middleware + API + embedded Postgres): `npm run build && npm run serve`.
