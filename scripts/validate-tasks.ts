// Validate every task page in the page store and every skills/*.json against the catalog
// (same rules as the MCP server and the build).
import { describeStore, openStore } from '../db/index.ts';
import { checkTask } from '../mcp/repo.ts';
import { checkSkill, listSkills, readSkill } from '../mcp/skills.ts';

let failed = 0;
const store = await openStore();
try {
  for (const { id } of await store.list()) {
    const result = checkTask((await store.get(id))!.spec, id);
    if (!result.ok) {
      failed++;
      console.error(`✗ tasks/${id} (${store.driver})\n  ${result.errors.join('\n  ')}`);
    }
  }
} finally {
  await store.close();
}
for (const id of await listSkills()) {
  const result = await checkSkill(await readSkill(id), id);
  if (!result.ok) {
    failed++;
    console.error(`✗ skills/${id}.json\n  ${result.errors.join('\n  ')}`);
  }
}
console.log(failed ? `${failed} invalid task(s) / skill(s)` : `✓ all tasks (${describeStore()}) and skills valid`);
process.exit(failed ? 1 : 0);
