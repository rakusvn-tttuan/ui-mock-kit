---
name: build-page
description: Build a new HTML page (investigation report, bug report, list of findings, status page, app mock) with mock-kit from a small JSON spec instead of hand-written HTML/CSS/JS — the cheap path in tokens. Use when asked to make a report / artifact-style page, a page with a sortable or filterable table, or to pick the right catalog block. For rebuilding an existing HTML page use rebuild-page.
---

# Build a page with mock-kit

A page is one JSON spec made of catalog blocks. You never write HTML, CSS or JS for it: the kit owns the look
and the behaviour (sortable tables, collapsible cards, zoomable screenshots). A hand-written report page costs
tens of thousands of output tokens; its spec is the content plus a few hundred tokens of structure.

## Workflow (MCP server `mock-kit`)

1. `get_template()` → if the page kind exists (`bug-report`, `hanbai-investigation`), `get_template(name)` and fill it in.
2. `list_catalog` once per session: one line per block. Unsure about one block → `get_component(name)` returns a
   working example to copy. Don't ask for `schema: true` unless the example is not enough.
3. `create_page(id, spec)`. Errors come back as paths (`body[2].rows[0]: …`): fix those paths, don't rewrite.
4. Later changes: `patch_page(id, ops)` with JSON Patch. Never resend a whole spec for a small edit.
5. `build` → `dist/tasks/<id>/index.html`.

Without MCP (Codex, a terminal, a person): `npm run kit -- catalog | block <Name> | templates | new <id> [template] | check <file>`,
edit `tasks/<id>.json`, `npm run build`. A deployed site also serves the same catalog at `/catalog.json`.

People can see and try every block at `/catalog/` (`npm run dev` → http://localhost:4321/catalog/): pick a block,
change its options, copy the spec. Point the user there when they ask what a block looks like or want to choose one.

## Which block

| Content | Block |
|---|---|
| title, lede, meta under the title | page `title`, `summary`, `eyebrow`, `meta` |
| chapter (h2), shows in the side table of contents | `Section{id, toc, title}` |
| long report in several parts (work request, investigation summary) | page `layout: "tabs"`: every top-level `Section{id, toc}` is a tab; template `hanbai-workrequest` |
| part that can fold away (long detail, appendix) | `Card{title, sub, open:false}` |
| label → value overview | `Facts` |
| short table | `Table` |
| long list the reader has to search (tens of rows and more) | `Table` + `tools: ["search","sort","filter","columns"]`, `hide` for secondary columns |
| counts per group | `Bars`; several KPIs → `StatCards` with static `value` |
| open questions, proposal, settled answer | `Questions{id, q, why, rec, answer}` |
| done / not done items | `Checklist` |
| issue with severity | `Ticket` + `Part` |
| code, diff | `Code{file, add, del}` |
| screenshots | `Gallery` (files in `public/tasks/<id>/`) |
| box-and-arrow diagram, dependency matrix, line chart | `Diagram`, `Matrix`, `LineChart` |
| list + filters + detail + form over mock rows | `data` + `FilterBar`, `DataTable`, `DetailPanel`, `Form` |

## Keeping the spec small

- Table rows are arrays of strings; use the object form `{t, tone, badge}` only for the cells that need it.
- Put `mono` on the column (`{label, mono:true}`), not on every cell.
- More than ~30 rows that already exist as data (sheet, CSV, JSON): generate the `rows` with a throwaway script
  and write `tasks/<id>.json` directly instead of typing them through `create_page`.
- Rows shared by several blocks, or an app mock: `data` (inline, or `tasks/mock/<name>.json`) + `DataTable`.
- Text takes `` `code` ``, `**bold**`, `[label](#anchor)`; no HTML.

## Table tools

`tools` on `Table` / `DataTable`: `search` (box over all cells), `sort` (click a header; Shift + click adds a
secondary sort), `filter` (funnel per column: tick the values to keep, several columns combine), `columns`
(show / hide columns; `hide` lists the labels hidden at first). A table with tools makes its page hydrate (JS);
without tools the page stays static HTML. `span` cells cannot be combined with tools.

## Missing something

A pattern that will come back → add a generic block (schema in `src/catalog/blocks.ts`, component in `src/blocks/`,
line in `src/renderer/registry.ts`, example + group in `src/catalog/examples.ts`). A one-off → approximate with
existing blocks and say so. Never add styling props.

Before committing: `npm run check && npm test && npm run build`.
