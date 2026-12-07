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
   Page of a project (`"project": "<key>"`): `list_catalog(project)` and `get_template(name, project)` first — the project's
   components (`<key>.<Name>`), templates and theme skins (`"skin"`) come with it (docs/projects.md on the server repo).
3. `create_page(id, spec)` → saved if valid. Invalid → a list of paths (`body[2].children[0].rows: …`): fix those only.
4. `build(id)` → the page is rendered **and kept as a build** with the spec version it came from.
5. Edits: `get_page(id)` → `patch_page(id, ops, version)` with JSON Patch. Never resend the whole spec for a small change.
   People also edit these pages in the builder: see "Working alongside the page builder" below.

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
- After `build`, tell the user the page id, the version, the build number, and how many blocks are hidden.

## Working alongside the page builder (people edit the same pages) — mandatory

The server checks both ways; treat its refusals as signals, not obstacles to work around.

| Refusal | Meaning | Do |
|---|---|---|
| `Version required` (HTTP 428) | write to an existing page without `version` | `get_page`, send that version |
| `Conflict` (409 + version) | someone saved after you read (often the builder: moved blocks, edited tables) | re-read, re-apply **your** change on the new spec (recompute paths), send the new version — never overwrite with your old copy |
| `Would publish hidden blocks` (409 + unhidden) | your write drops `"hidden": true` a person set | keep the flag; only if the user asks to show it: patch `…/hidden` or `unhide: true` |
| `/html` 409 stale build | the page changed after the last build | `build(id)` again, then take the HTML |

- Read the latest page (`get_page`) right before every edit and before publishing. Never edit from a local copy of
  the spec or a script that regenerates it — it does not contain what the user changed in the builder.
- Small `patch_page` edits; `create_page` on an existing page only when the user asks for a full rebuild.
- Publish = `build(id)` from the current version → the HTML of that build (`GET /api/pages/<id>/html`) → publish
  exactly that. Never publish an older HTML file from disk.
- `page_history(id)` notes who saved each version (`page builder`, `mcp`, …).
