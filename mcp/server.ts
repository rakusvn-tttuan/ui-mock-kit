// MCP server: lets Claude create/edit task pages as small JSON specs instead of writing code.
// Token strategy: compact catalog, path-based errors, JSON Patch edits, terse replies.
import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { blockNames, catalogText, describeBlock, type BlockName } from './describe.ts';
import { outline } from './html.ts';
import { applyPatch } from './patch.ts';
import { ROOT, checkTask, importAssets, listTasks, readTask, writeTask } from './repo.ts';

const TEMPLATES = join(ROOT, 'templates');
const readLocal = (path: string) => readFile(isAbsolute(path) ? path : join(ROOT, path), 'utf8');

const server = new McpServer({ name: 'mock-kit', version: '0.1.0' });

const ok = (text: string) => ({ content: [{ type: 'text' as const, text }] });
const fail = (text: string) => ({ ...ok(text), isError: true });

const id = z.string().describe('Task id, e.g. TASK-123');
// Some clients send objects as JSON strings — accept both.
const json = z.union([z.record(z.string(), z.unknown()), z.string()]).transform((v) => (typeof v === 'string' ? JSON.parse(v) : v));

async function save(taskId: string, spec: unknown) {
  const result = checkTask(spec, taskId);
  if (!result.ok) return fail(`Invalid spec, nothing saved:\n${result.errors.join('\n')}`);
  await writeTask(taskId, result.page);
  return ok(`Saved tasks/${taskId}.json. Run build to render it.`);
}

server.registerTool('list_catalog', {
  description: 'Compact signatures of every block usable in a page spec. Call once, before writing a spec. Humans browse the same catalog at /catalog/ (live playground).',
}, async () => ok(catalogText()));

server.registerTool('get_component', {
  description: 'One block: signature + a working example to copy (and its page data). Only needed if the compact signature is unclear; schema=true adds the full JSON schema.',
  inputSchema: { name: z.enum(blockNames as [BlockName, ...BlockName[]]), schema: z.boolean().optional() },
}, async ({ name, schema }) => ok(describeBlock(name, schema)));

server.registerTool('list_pages', {
  description: 'Existing task ids with their titles.',
}, async () => {
  const ids = await listTasks();
  const rows = await Promise.all(ids.map(async (t) => `${t}  ${(await readTask(t) as { title?: string }).title ?? ''}`));
  return ok(rows.join('\n') || '(no pages)');
});

server.registerTool('get_page', {
  description: 'Current spec of a page (minified JSON). Use before patch_page.',
  inputSchema: { id },
}, async ({ id: taskId }) => ok(JSON.stringify(await readTask(taskId))));

server.registerTool('create_page', {
  description: 'Validate and save a full page spec as tasks/<id>.json (replaces an existing one).',
  inputSchema: { id, spec: json },
}, async ({ id: taskId, spec }) => save(taskId, spec));

server.registerTool('patch_page', {
  description: 'Edit a page with JSON Patch ops (add|replace|remove), e.g. {"op":"replace","path":"/body/1/cols/0/label","value":"Mã"}. Validated before saving.',
  inputSchema: {
    id,
    ops: z.array(z.object({ op: z.enum(['add', 'replace', 'remove']), path: z.string(), value: z.unknown().optional() })).min(1),
  },
}, async ({ id: taskId, ops }) => {
  try {
    return await save(taskId, applyPatch(await readTask(taskId), ops));
  } catch (e) {
    return fail(String((e as Error).message));
  }
});

server.registerTool('get_template', {
  description: 'Starter spec for a known page kind (e.g. bug-report). No name → list available templates.',
  inputSchema: { name: z.string().optional() },
}, async ({ name }) => {
  if (!name) return ok((await readdir(TEMPLATES)).map((f) => f.replace(/\.json$/, '')).join('\n'));
  return ok(JSON.stringify(JSON.parse(await readLocal(join(TEMPLATES, `${name}.json`)))));
});

server.registerTool('inspect_html', {
  description: 'Compact outline of an existing HTML page (styles, scripts, base64 removed; images named img-01.png…). Use to rebuild a page with the catalog.',
  inputSchema: { path: z.string().describe('Local HTML file, absolute or relative to the repo') },
}, async ({ path }) => ok(outline(await readLocal(path))));

server.registerTool('import_assets', {
  description: 'Extract the data: URI images of an HTML page into public/tasks/<id>/ (same names as inspect_html). Reference them in specs by file name.',
  inputSchema: { id, path: z.string() },
}, async ({ id: taskId, path }) => {
  const names = await importAssets(taskId, await readLocal(path));
  return ok(`${names.length} image(s) → public/tasks/${taskId}/: ${names.join(', ')}`);
});

server.registerTool('build', {
  description: 'Build all pages to static HTML in dist/. Returns output paths or the build error.',
}, async () => {
  const astro = join(ROOT, 'node_modules', 'astro', 'bin', 'astro.mjs');
  try {
    await promisify(execFile)(process.execPath, [astro, 'build', '--silent'], { cwd: ROOT, maxBuffer: 1 << 24 });
    const ids = await listTasks();
    return ok(`Built ${ids.length} page(s):\n${ids.map((t) => `dist/tasks/${t}/index.html`).join('\n')}`);
  } catch (e) {
    const err = e as { stderr?: string; stdout?: string; message: string };
    return fail((err.stderr || err.stdout || err.message).split('\n').slice(-15).join('\n'));
  }
});

await server.connect(new StdioServerTransport());
