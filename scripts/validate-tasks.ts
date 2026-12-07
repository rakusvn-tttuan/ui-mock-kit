// Validate every task page and every skill (manifest + lesson pages) in the page store against the catalog
// (same rules as the MCP server, the HTTP API and the build).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { openStore } from '../db/index.ts';
import { checkTask, ROOT } from '../mcp/repo.ts';
import { checkSkillDoc } from '../mcp/skills.ts';
import { contextOf, exportProject, importProject, listProjects } from '../mcp/projects.ts';

let failed = 0;
let skills = 0;
let projects = 0;
const store = await openStore();
const driver = store.driver; // no connection details (paths, hosts) in CI logs
try {
  for (const { id } of await store.list()) {
    const spec = (await store.get(id))!.spec;
    const result = checkTask(spec, id, await contextOf(store, spec));
    if (!result.ok) {
      failed++;
      console.error(`✗ tasks/${id} (${store.driver})\n  ${result.errors.join('\n  ')}`);
    }
  }
  for (const { id } of await store.listSkills()) {
    skills++;
    const files = new Set((await store.skillFiles(id)).map((f) => f.file));
    const result = checkSkillDoc(id, (await store.getSkill(id))!.skill, (f) => files.has(f) || existsSync(join(ROOT, 'public', 'skills', id, f)));
    if (!result.ok) {
      failed++;
      console.error(`✗ skills/${id} (${store.driver})\n  ${result.errors.join('\n  ')}`);
    }
  }
  // Project templates / components / themes: the same checks as import_project, without writing.
  for (const { project } of await listProjects(store)) {
    projects++;
    const result = await importProject(store, project, await exportProject(store, project), { dryRun: true });
    if (!result.ok) {
      failed++;
      console.error(`✗ projects/${project} (${store.driver})\n  ${result.errors.join('\n  ')}`);
    }
  }
} finally {
  await store.close();
}
console.log(failed ? `${failed} invalid task(s) / skill(s) / project(s)` : `✓ all tasks, ${skills} skills and ${projects} projects (${driver} store) valid`);
process.exit(failed ? 1 : 0);
