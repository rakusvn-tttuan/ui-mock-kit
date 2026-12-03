// Page store CLI (driver from .env: PAGE_STORE=file|sqlite|postgres).
//   npm run page -- <command>
//     info                         driver, target, page count
//     list                         id  version  title
//     get <id>                     spec JSON (stdout)
//     put <id> <spec.json>         validate + save a full spec
//     patch <id> <ops.json>        JSON Patch ops
//     rm <id>
//     history <id> | revert <id> <version>
//     import [ids…]                tasks/*.json → store (SQL drivers inline tasks/mock data)
//     export [ids…] [--dir <dir>]  store → <dir>/<id>.json (default tasks/)
//     build [id]                   id → out/<id>/tasks/<id>/index.html; none → whole site in dist/
//     layout [json | reset]        show / set / reset the default artifact layout
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { describeStore, openStore, ordered, type PageDoc } from '../db/index.ts';
import { buildPages, layoutSettings, patchPage, revertPage, savePage, setDefaultLayout, type SaveResult } from '../mcp/pages.ts';
import { ROOT, TASKS } from '../mcp/repo.ts';

const [cmd = 'help', ...args] = process.argv.slice(2);
const path = (p: string) => (isAbsolute(p) ? p : join(process.cwd(), p));
const readJson = async (p: string) => JSON.parse(await readFile(path(p), 'utf8'));
const flag = (name: string) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };

const store = await openStore();
let failed = false;
let closed = false;
const report = (id: string, r: SaveResult) => {
  if (r.ok) console.log(`✓ ${id} v${r.page.version}`);
  else { failed = true; console.error(`✗ ${id}\n  ${r.errors.join('\n  ')}`); }
};
const need = (n: number, usage: string) => { if (args.length < n) { console.error(`usage: npm run page -- ${usage}`); process.exit(2); } };

try {
  switch (cmd) {
    case 'info':
      console.log(`${describeStore()} · ${(await store.list()).length} page(s)`);
      break;
    case 'list':
      for (const p of await store.list()) console.log(`${p.id}\tv${p.version}\t${p.title}`);
      break;
    case 'get': {
      need(1, 'get <id>');
      const page = await store.get(args[0]);
      if (!page) throw new Error(`page "${args[0]}" not found`);
      console.log(JSON.stringify(page.spec, null, 2));
      break;
    }
    case 'put':
      need(2, 'put <id> <spec.json>');
      report(args[0], await savePage(store, args[0], await readJson(args[1])));
      break;
    case 'patch':
      need(2, 'patch <id> <ops.json>');
      report(args[0], await patchPage(store, args[0], await readJson(args[1])));
      break;
    case 'rm':
      need(1, 'rm <id>');
      console.log((await store.remove(args[0])) ? `✓ deleted ${args[0]}` : `• ${args[0]} not found`);
      break;
    case 'history':
      need(1, 'history <id>');
      for (const h of await store.history(args[0])) console.log(`v${h.version}\t${h.createdAt}\t${h.note ?? ''}`);
      break;
    case 'revert':
      need(2, 'revert <id> <version>');
      report(args[0], await revertPage(store, args[0], Number(args[1])));
      break;
    case 'import': {
      if (store.driver === 'file') throw new Error('PAGE_STORE=file already reads tasks/*.json: set PAGE_STORE=sqlite|postgres first');
      const ids = args.length ? args : (await readdir(TASKS)).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
      for (const id of ids) report(id, await savePage(store, id, await readJson(join(TASKS, `${id}.json`)), { note: 'import from tasks/' }));
      break;
    }
    case 'export': {
      const dir = path(flag('--dir') ?? TASKS);
      const ids = args.length ? args : (await store.list()).map((p) => p.id);
      await mkdir(dir, { recursive: true });
      for (const id of ids) {
        const page = await store.get(id);
        if (!page) { failed = true; console.error(`✗ ${id} not found`); continue; }
        await writeFile(join(dir, `${id}.json`), `${JSON.stringify(ordered(page.spec as PageDoc), null, 2)}\n`);
        console.log(`✓ ${id} → ${join(dir, `${id}.json`).replace(`${ROOT}`, '.')}`);
      }
      break;
    }
    case 'build': {
      await store.close(); // the build opens its own connection (single-connection servers such as PGlite)
      closed = true;
      const r = await buildPages(args[0]);
      if (!r.ok) throw new Error(r.error);
      console.log(`✓ ${r.files.join(', ')}${args[0] ? (r.standalone ? '  (self-contained)' : '  (hydrated: needs _astro/)') : ''}`);
      break;
    }
    case 'layout': {
      if (args[0]) {
        const r = await setDefaultLayout(store, args[0] === 'reset' ? null : JSON.parse(args[0]));
        if (!r.ok) throw new Error(r.errors.join('\n'));
      }
      const { stored, resolved } = await layoutSettings(store);
      console.log(`stored:   ${JSON.stringify(stored)}\nresolved: ${JSON.stringify(resolved)}`);
      break;
    }
    default:
      console.log((await readFile(new URL(import.meta.url), 'utf8')).split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'));
  }
} catch (e) {
  failed = true;
  console.error(`✗ ${(e as Error).message}`);
} finally {
  if (!closed) await store.close();
}
process.exit(failed ? 1 : 0);
