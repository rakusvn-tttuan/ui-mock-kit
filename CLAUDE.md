# mock-kit — rules for Claude

Goal: one consistent static page per task, generated from a small JSON spec. Two page kinds share one catalog:
**app mocks** (data + interactive blocks) and **documents** (reports: sections, tickets, tables, code, screenshots).

## Making / editing a task page (default workflow)

Use the `mock-kit` MCP tools. Do NOT write Svelte/HTML/CSS for a task.

1. `get_template()` → start from a template if the kind exists (e.g. `bug-report`); `list_catalog` once.
2. `create_page(id, spec)` → saved to `tasks/<id>.json` if valid; fix the listed paths if not.
3. Edits: `get_page` then `patch_page(id, ops)` (JSON Patch). Never resend the whole spec for a small change.
4. `build` → `dist/tasks/<id>/index.html`.

Mock data: inline rows in `data` for small sets; otherwise `tasks/mock/<name>.json`.
Rows added via `Form` that must survive reloads: list the source in `"persist": [...]` (saved to Postgres via `/api/rows`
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

New block = entry in `src/catalog/blocks.ts` + component in `src/blocks/` + line in `src/renderer/registry.ts`.
`"gated": true` in a manifest locks each lesson until its deps are passed: every ready lesson needs a `Quiz` with `pass`
(percent); progress lives in the browser (`src/lib/progress.ts`, applied by `SkillLayout`), so the lock is soft.
Catalog props describe content, never styling. Styles: only `var(--…)` from tokens, scoped `<style>`.
New recurring page kind → `templates/<kind>.json` (validated by tests).
Document pages (no `data`) are NOT hydrated: a block used there must render correctly as static HTML
(interactivity only via the layout's delegated script, like Gallery's `data-zoom`).

Before committing: `npm run check && npm test && npm run build`. Commit per concern.
Full stack locally (middleware + API + embedded Postgres): `npm run build && npm run serve`.
