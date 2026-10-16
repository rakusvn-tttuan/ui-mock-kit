# mock-kit — rules for Claude

Goal: one consistent static page per task, generated from a small JSON spec.

## Making / editing a task page (default workflow)

Use the `mock-kit` MCP tools. Do NOT write Svelte/HTML/CSS for a task.

1. `list_catalog` once → block signatures.
2. `create_page(id, spec)` → spec saved to `tasks/<id>.json` if valid; fix the listed paths if not.
3. Edits: `get_page` then `patch_page(id, ops)` (JSON Patch). Never resend the whole spec for a small change.
4. `build` → `dist/tasks/<id>/index.html`.

Mock data: inline rows in `data` for small sets (< ~10 rows); otherwise a file in `tasks/mock/` referenced by name.

## Changing the kit itself

Layers, imports allowed only downward (enforced by `npm run check`):

| layer | may import | role |
|---|---|---|
| `src/tokens` | – | CSS variables, the only source of visual values |
| `src/lib` | – | pure helpers |
| `src/catalog` | – | Zod schemas = contract for specs (no svelte/nanostores) |
| `src/ui` | lib | stateless primitives: props in, events out |
| `src/stores` | lib | nanostores state + actions, no UI |
| `src/blocks` | ui, stores, catalog, lib | catalog blocks; props typed `PropsOf<'Name'>` |
| `src/renderer` | blocks, stores, catalog, lib | spec → components, page state, build-time loader |
| `src/layouts`, `src/pages` | tokens / layouts, renderer | static Astro shell + routes |
| `mcp`, `scripts` | catalog / mcp | tools for Claude, CI checks |

New block = entry in `src/catalog/blocks.ts` + component in `src/blocks/` + line in `src/renderer/registry.ts`.
Styles: only `var(--…)` from tokens, scoped `<style>` in the component.

Before committing: `npm run check && npm test && npm run build`.
