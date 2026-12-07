---
name: rebuild-page
description: Rebuild an existing HTML page (claude.ai artifact, exported report, prototype) as a mock-kit task page — analyze it, map it to catalog blocks, add missing common blocks, extract images, build and verify. Also use when asked for a new page of a kind that has a template (e.g. bug report).
---

# Rebuild a page with mock-kit

Goal: same content, kit's unified look, **spec only** (no per-page code). Reuse first; add a block only when a pattern is reusable.

## 1. Get the source locally — never read raw HTML into context

- claude.ai artifact link → Artifact tool `read` with `path: "index.html"` and an `out_dir` (outside `tasks/`).
- Then, with the MCP server (`mock-kit`):
  - `import_assets(id, path)` → images to `public/tasks/<id>/img-01.png…`
  - `inspect_html(path)` → compact outline (styles/scripts/base64 stripped, images named like the files)
- Without MCP: `node scripts/import-html.ts <file> <id>` → outline in `tasks/_import/<id>.outline.html`.

## 2. Start from what exists

`get_template()` (e.g. `bug-report`, `hanbai-investigation`) and `list_catalog`. Map the outline top-down:

| Source pattern | Block |
|---|---|
| eyebrow / h1 / lede / `<dl>` meta under the title | page `eyebrow`, `title`, `summary`, `meta` |
| sticky index / table of contents | `toc` on page + on Sections/Tickets (auto-generated) |
| `<section><h2>` | `Section{id, toc, title}` |
| issue/ticket card with severity color | `Ticket{ref, severity{label,tone}, tags}` |
| small uppercase label + content | `Part{label}` |
| paragraphs / small muted note | `Prose` / `Prose{note:true}` |
| colored left-border box | `Callout{tone}` |
| grid of small titled boxes | `Cards` |
| `<table>` with static rows | `Table` (badge/tone/mono/span per cell) |
| `<pre>` code, diff, `file:line` label | `Code{file, add, del}` |
| `<pre>` draft / log with a Copy button, wrapped lines | `Code{copy:true, wrap:true}` |
| Mermaid source (`<pre class=mmd-src>`, mermaid.js) | `Mermaid{code, caption}` (same source, rendered in the browser) |
| `<ol>` numbered steps / `<ul>` | `List{ordered}` / `List` |
| screenshots + figcaption, zoom | `Gallery{items[src,tag,caption], phone?}` |
| numbered timeline of evidence screenshots (`ol.timeline`) | `Steps{items[title,text,src]}` (text = caption) |
| Q1…Qn with rationale | `Questions` |
| collapsible card (`<details>` + title + muted sub line) | `Card{id,title,sub,open}` |
| `<dl>` label → value block inside the body | `Facts` |
| ☑ / ☐ checklist with a small detail line | `Checklist{items[text,done,detail]}` (a 2-column "Mục / Trạng thái" table stays a `Table`) |
| tabbed artifact (artifact-layout `al-tab`) | page `layout: {main:"tabs"}` + one top-level `Section{id}` per tab |
| groups of numbered questions / checklists under a heading | `Part{label}` + `List{ordered}` |
| SVG box-and-arrow diagram (C4, dependency map) | `Diagram{width,height,nodes[x,y],edges[kind,label],groups,legend}` |
| dependency / adjacency matrix (row → col counts) | `Matrix{rows,cols,cells:[r,c,total,highlighted],rings}` |
| interactive list/filter/form (app mock) | `DataTable`, `FilterBar`, `DetailPanel`, `Form`, `StatCards` + `data` |

**Page rendered by JS from data arrays** (`var SUBS = [...]`, tables/diagrams built in `<script>`): don't transcribe by hand.
Write a throwaway Node script that evaluates only the data part with `node:vm` and maps it to the spec
(keep it outside the repo). Copy the page's own helpers (e.g. its `codeify()` regex) so inline formatting matches.

Inline: `<code>`→`` `x` ``, `<b>`→`**x**`, `<a href="#id">`→`[x](#id)`, `<br>`→`\n`. Drop font-only spans (the font stack covers Japanese). Colors → `Tone` (must→danger, should→warn, imo→neutral, OK→success, info→info).

## 3. Gaps: add a block or approximate?

- **Add a block** if the pattern is semantic and likely to recur (another report would use it). Recipe, one concern:
  1. schema in `src/catalog/blocks.ts` (props = content, not styling)
  2. `src/blocks/<Name>.svelte` — only `ui/`, `stores/`, `lib/`, tokens; containers take `children: Snippet` (`ContainerProps`)
  3. one line in `src/renderer/registry.ts`
- **Approximate** one-off styling with existing blocks; note the difference in your summary. Never add style props (color, px) to the catalog.

## 4. Write, build, verify

1. Write the spec (`create_page`, or `tasks/<id>.json` for long docs). Keep text verbatim.
2. `npm run check && npm test && npm run build` (or MCP `build`).
3. Compare with the source section by section: headings count, tables (rows/cols), code blocks, image count, TOC entries. Screenshot if a preview tool exists.
   Keep the source's block kinds: a source table stays a table, a sequence diagram stays a `Mermaid` sequence.
4. New recurring page kind → save a skeleton as `templates/<kind>.json` (a test validates every template).
5. Page already in the store (people may have edited it in the page builder): `get_page` first, edit with
   `patch_page(…, version)`, keep `"hidden": true` flags, build and publish only the HTML of a build of the current
   version. A rebuild that replaces the whole spec needs the user's go-ahead (see `/api/guide` §2b).

## 5. Commit per concern

`feat(catalog+blocks): <new blocks>` · `feat(tasks): <id> …` (spec + `public/tasks/<id>/`) · `feat(templates): …` · docs. Never commit `tasks/_import/`.

## Known limits

One tone per table cell; Section TOC tag is "—". Document pages (no `data`) build to plain HTML with no JS bundle;
app pages hydrate and load `_astro/` JS (serve the `dist/` folder). Block interactivity on document pages must work without
hydration (e.g. Gallery zoom = delegated script in the layout).
