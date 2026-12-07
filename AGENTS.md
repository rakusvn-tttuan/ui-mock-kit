# AGENTS.md — mock-kit for coding agents (Codex, Cursor, Gemini, Claude Code…)

mock-kit renders one consistent static HTML page (report, artifact, app mock, lesson) from a small JSON spec of
catalog blocks. **Never hand-write HTML/CSS for a page**: write or patch the spec, let mock-kit validate and build it.
Claude Code reads `CLAUDE.md` (kit internals); this file is the short version for any agent.

## Pick how to connect

| You are… | Use |
|---|---|
| In this repo, with MCP support | `.mcp.json` → stdio server `node mcp/server.ts` (tools below) |
| On another machine / against the Docker container | MCP over HTTP: `POST <server>/mcp` with `Authorization: Bearer $MOCKKIT_API_TOKEN` |
| Claude Code, anywhere | plugin: `curl -fsSL <server>/api/setup.sh \| sh` → MCP + `/mock-kit:pages` skill |
| Without MCP (scripts, CI) | REST: `<server>/api/guide` (no token) is the full workflow; `/api/catalog` the block signatures |

`<server>` defaults to `http://127.0.0.1:8790` (`npm run api`, or the container). `GET <server>/api/setup` prints
the exact commands for that server.

## Workflow (MCP tool names; REST equivalents in `/api/guide`)

1. `list_catalog` once → `get_template` (`artifact-report` for tabbed reports, `bug-report`, …).
2. `create_page(id, spec)` → on errors fix only the listed paths (`body[1].children[0].rows: …`).
3. Images: `import_assets(id, html)` from an existing page, or REST `PUT /api/pages/<id>/assets/<file>`; reference by file name.
4. `build(id)` → HTML, **stored as build #n** with the spec version; `page_builds(id)` lists, `spec: n` / `restore: n`.
5. Edits: `get_page` → `patch_page(id, ops, version)` (JSON Patch). Never resend the whole spec; never skip `version`.
6. Hide a block from the published page without deleting it: `"hidden": true` on that block.
   **People edit the same pages in the builder** — the server refuses writes without the version you read (428),
   with a stale version (409: re-read, re-apply your change), or that would publish blocks someone hid (409 `unhidden`),
   and `/html` refuses a build older than the page (409: build again). Publish only the HTML of a build of the current
   version, never a file or spec kept from earlier (details: `/api/guide` §2b).
7. Rebuild an existing HTML page / artifact: `inspect_html({ html })` → map to blocks (tables → `Table`, evidence →
   `Steps`, diagrams → `Mermaid`, drafts → `Code {copy}`) → steps 2–4. Over HTTP send `html`, not `path`.

Humans edit the same pages at `<site>/builder/` (drag and drop, table grid, hide/show, build history).

## Changing the kit itself (code in this repo)

- Node ≥ 22.18 runs `.ts` directly: erasable TS only (no `enum`, `namespace`, parameter properties), `.ts` import extensions.
- Layer rules (`npm run check` enforces): tokens → lib → catalog → ui/stores → blocks → renderer → builder → layouts/pages;
  `db` and `mcp`/`scripts` beside them; `api/*.js` + `middleware.js` are self-contained JS. Table in `CLAUDE.md`.
- New block = `src/catalog/blocks.ts` entry + `src/blocks/<Name>.svelte` + line in `src/renderer/registry.ts`. Styles only `var(--…)`.
- Interactive logic = pure state machine in `src/lib/<name>.ts` with a co-located `*.test.ts`.
- Before committing: `npm run check && npm test && npm run build`. Commit per concern; never commit `.env`.
