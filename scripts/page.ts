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
//     build [id] [--note <text>]   id → out/<id>/tasks/<id>/index.html, stored as the page's next build; none → dist/
//     build --home                 only the home page → out/_home/index.html (+ dist/index.html when built)
//     builds <id>                  stored builds: #n  spec version  size  date  note
//     build-get <id> <n> [--out f] HTML of build n (stdout or file); --spec → the spec it was built from
//     build-restore <id> <n>       save the spec of build n as the page's next version
//     layout [json | reset]        show / set / reset the default artifact layout
//   skills (lesson series: manifest + lesson pages + STORY.md + prebuilt app files)
//     skills                       id  version  lessons  title
//     skill-get <id>               { manifest, lessons, story } JSON (stdout)
//     skill-import [ids…]          skills/ (+ public/skills/<id>/ app files) → store, validated
//     skill-export [ids…] [--dir <root>]  store → <root>/skills/… (default: this repo)
//     skill-rm <id>
//     widget-approve <project>.<Name> [--by <name>]   a person approves a widget's capabilities (network, location…)
//   Postgres SQL script (any driver → schema + pages + images + settings + skills; docs/postgres-import.md)
//     dump [ids…] [--out <file.sql>] [--no-assets] [--no-skills]   default out: mock-kit.sql
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { createWriteStream } from 'node:fs';
import { once } from 'node:events';
import { describeStore, dumpSql, openStore, ordered, type PageDoc } from '../db/index.ts';
import { exportSkills, importSkills } from '../mcp/skills.ts';
import { buildAndRecord, buildHome, buildPages, layoutSettings, restoreBuild, patchPage, revertPage, savePage, setDefaultLayout, type SaveResult } from '../mcp/pages.ts';
import { ROOT, TASKS } from '../mcp/repo.ts';
import { approveWidget, getWidgetDef } from '../mcp/projects.ts';

const [cmd = 'help', ...args] = process.argv.slice(2);
const path = (p: string) => (isAbsolute(p) ? p : join(process.cwd(), p));
const readJson = async (p: string) => JSON.parse(await readFile(path(p), 'utf8'));
const flag = (name: string) => { const i = args.indexOf(name); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const bool = (name: string) => { const i = args.indexOf(name); if (i >= 0) args.splice(i, 1); return i >= 0; };
const log = (line: string) => { if (line.startsWith('✗')) { failed = true; console.error(line); } else console.log(line); };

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
    case 'widget-approve': {
      need(1, 'widget-approve <project>.<Name> [--by <name>]');
      const view = await getWidgetDef(store, args[0]);
      if (!view) { failed = true; console.error(`✗ widget "${args[0]}" not found`); break; }
      console.log(`${view.signature}\ncapabilities: ${JSON.stringify(view.def.capabilities ?? {})}`);
      const byAt = args.indexOf('--by');
      const r = await approveWidget(store, args[0], byAt >= 0 ? args[byAt + 1] : (process.env.USERNAME ?? process.env.USER ?? 'cli'), view.version);
      if (r.ok) console.log(`✓ ${args[0]} approved (v${r.item.version})`);
      else { failed = true; console.error(`✗ ${r.errors.join('\n  ')}`); }
      break;
    }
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
      if (bool('--home')) { // only the home page
        await store.close();
        closed = true;
        const r = await buildHome();
        if (!r.ok) throw new Error(r.error);
        console.log(`✓ ${r.files.join(', ')}`);
        break;
      }
      const note = flag('--note');
      if (args[0] && !(await store.get(args[0]))) throw new Error(`page "${args[0]}" not found`);
      await store.close(); // the build opens its own connection (single-connection servers such as PGlite)
      closed = true;
      const r = await buildPages(args[0]);
      if (!r.ok) throw new Error(r.error);
      console.log(`✓ ${r.files.join(', ')}${args[0] ? (r.standalone ? '  (self-contained)' : '  (hydrated: needs _astro/)') : ''}`);
      if (args[0]) { // record it: reopen once the build has let go of the database
        const again = await openStore();
        try {
          const rec = await buildAndRecord(again, args[0], { build: async () => r, note });
          if (rec.ok && rec.build) console.log(`  build #${rec.build.build}${rec.build.specVersion ? ` of v${rec.build.specVersion}` : ''} stored (${rec.build.hash})`);
        } finally { await again.close(); }
      }
      break;
    }
    case 'builds':
      need(1, 'builds <id>');
      for (const b of await store.builds(args[0])) console.log([`#${b.build}`, b.specVersion ? `v${b.specVersion}` : '-', b.size, b.createdAt, b.note ?? ''].join('\t'));
      break;
    case 'build-get': {
      const out = flag('--out');
      const spec = bool('--spec');
      need(2, 'build-get <id> <n> [--spec] [--out <file>]');
      const b = await store.getBuild(args[0], Number(args[1]));
      if (!b) throw new Error(`page "${args[0]}" has no build ${args[1]}`);
      const text = spec ? `${JSON.stringify(b.spec, null, 2)}\n` : b.html;
      if (out) { await writeFile(path(out), text); console.log(`✓ build #${b.build} → ${out}`); } else process.stdout.write(text);
      break;
    }
    case 'build-restore':
      need(2, 'build-restore <id> <n>');
      report(args[0], await restoreBuild(store, args[0], Number(args[1])));
      break;
    case 'layout': {
      if (args[0]) {
        const r = await setDefaultLayout(store, args[0] === 'reset' ? null : JSON.parse(args[0]));
        if (!r.ok) throw new Error(r.errors.join('\n'));
      }
      const { stored, resolved } = await layoutSettings(store);
      console.log(`stored:   ${JSON.stringify(stored)}\nresolved: ${JSON.stringify(resolved)}`);
      break;
    }
    case 'skills':
      for (const s of await store.listSkills()) console.log(`${s.id}	v${s.version}	${s.lessons} lessons	${s.title}`);
      break;
    case 'skill-get': {
      need(1, 'skill-get <id>');
      const skill = await store.getSkill(args[0]);
      if (!skill) throw new Error(`skill "${args[0]}" not found`);
      console.log(JSON.stringify(skill.skill, null, 2));
      break;
    }
    case 'skill-import':
      if (store.driver === 'file') throw new Error('PAGE_STORE=file already reads skills/: set PAGE_STORE=sqlite|postgres first');
      await importSkills(store, args.length ? args : undefined, log);
      break;
    case 'skill-export': {
      const dir = flag('--dir');
      await exportSkills(store, args.length ? args : undefined, dir ? path(dir) : undefined, log);
      break;
    }
    case 'skill-rm':
      need(1, 'skill-rm <id>');
      console.log((await store.removeSkill(args[0])) ? `✓ deleted skill ${args[0]}` : `• skill ${args[0]} not found`);
      break;
    case 'dump': {
      const out = path(flag('--out') ?? 'mock-kit.sql');
      const opts = { assets: !bool('--no-assets'), skills: !bool('--no-skills'), pages: args.length ? args : undefined, source: describeStore() };
      const file = createWriteStream(out);
      let bytes = 0;
      for await (const chunk of dumpSql(store, opts)) {
        bytes += Buffer.byteLength(chunk);
        if (!file.write(chunk)) await once(file, 'drain');
      }
      file.end();
      await once(file, 'finish');
      console.log(`✓ ${out.replace(ROOT, '.')} (${(bytes / 1024 / 1024).toFixed(1)} MiB) — import: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f ${out.replace(ROOT, '.')}`);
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
