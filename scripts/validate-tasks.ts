// Validate every task page and every skill (manifest + lesson pages) in the page store against the catalog
// (same rules as the MCP server, the HTTP API and the build).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describeStore, openStore } from '../db/index.ts';
import { checkTask, ROOT } from '../mcp/repo.ts';
import { checkSkillDoc } from '../mcp/skills.ts';

let failed = 0;
let skills = 0;
const store = await openStore();
try {
  for (const { id } of await store.list()) {
    const result = checkTask((await store.get(id))!.spec, id);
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
} finally {
  await store.close();
}
console.log(failed ? `${failed} invalid task(s) / skill(s)` : `✓ all tasks and ${skills} skills (${describeStore()}) valid`);
process.exit(failed ? 1 : 0);
