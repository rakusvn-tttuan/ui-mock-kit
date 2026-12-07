---
name: pages
description: Build or edit a report / artifact / app-mock page with a mock-kit server (MCP tools of this plugin) — new page from a template, rebuild an existing HTML page or claude.ai artifact, edit tables, hide sections before publishing, build and keep build history, reopen an old build. Use when the user asks for a report page, bug report, investigation page, artifact, mock screen, or names a mock-kit page id.
---

# mock-kit pages (remote server)

mock-kit turns a small JSON spec into one consistent static HTML page. **Never write HTML/CSS** — write the spec,
the server validates it against the block catalog and renders it. The tools come from this plugin's MCP server
(`mock-kit`, HTTP at `$MOCKKIT_URL/mcp`). If they are missing: `claude mcp list` and check `MOCKKIT_URL` /
`MOCKKIT_API_TOKEN`; the server's own guide is `GET $MOCKKIT_URL/api/guide` (no token needed).

## New page

1. `list_catalog` once — every block with its props signature.
2. `get_template` → list; `get_template("artifact-report")` for a tabbed report (`bug-report`, … when the kind exists).
3. `create_page(id, spec)` → saved if valid. Invalid → a list of paths (`body[2].children[0].rows: …`): fix those only.
4. `build(id)` → the page is rendered **and kept as a build** with the spec version it came from.
5. Edits: `get_page(id)` → `patch_page(id, ops, version)` with JSON Patch. Never resend the whole spec for a small change.

## Rebuild an existing page (HTML file, claude.ai artifact)

The server cannot read files on your machine: send the HTML itself.

- `inspect_html({ html })` → compact outline (scripts, styles, base64 removed; images named `img-01.png`…).
- `import_assets({ id, html })` → the page's data-URI images stored with the page, referenced by file name.
- Map the outline to blocks, keeping the source's kinds: tables → `Table`, step evidence with screenshots →
  `Steps` (`items[].src`), diagrams → `Mermaid`, drafts to paste → `Code {copy, wrap}`, colored boxes → `Callout {tone}`.
  Tabs = top-level `Section`s with `id` + `"layout": {"main": "tabs"}`.

## Tables

`Table { cols: [string | {label, mono}], rows: [[cell…]] }`, cell = text or `{ t, tone?, badge?, mono?, span? }`
(`tone`: danger | warn | success | info | neutral; `span` ≥ 2 merges columns). Edit one cell with a patch:
`{ "op": "replace", "path": "/body/1/children/0/rows/3/2", "value": { "t": "NG", "tone": "danger", "badge": true } }`.
Add a row: `{ "op": "add", "path": "/body/1/children/0/rows/-", "value": ["…", "…"] }`.

## Hide / show when publishing

Any block may carry `"hidden": true` — it stays in the spec (and in the builder, dimmed) but is **left out of the
built / published page**. Hide: `{ "op": "add", "path": "/body/2/hidden", "value": true }`; show again:
`{ "op": "remove", "path": "/body/2/hidden" }`. A hidden Section hides everything inside it.

## Builds and versions

- `page_builds(id)` → every stored build: number, spec version, date.
- `page_builds(id, spec: n)` → the spec build n was made from; `page_builds(id, restore: n)` → save it as the next version.
- `page_history(id)` → spec versions (SQL stores keep 50); `page_history(id, revert: v)`.
- Humans: the drag-and-drop **page builder** at `<site>/builder/` opens a page, a stored build, or a built HTML file
  (it embeds its spec) and has a grid editor for tables and a hide/show switch per block.

## Skills (lesson series)

`list_skills`, `list_skills(id)`, `get_lesson(skill, slug)`, `save_lesson(skill, slug, spec, version)` — same
catalog; gated skills need a `Quiz` with `pass`.

## Rules

- Catalog props describe content, never styling. Link labels cannot contain backticks.
- Always pass `version` on writes (optimistic lock); on a conflict re-read, re-apply, never overwrite blindly.
- After `build`, tell the user the page id, the build number, and anything hidden.
