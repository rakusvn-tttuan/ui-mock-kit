// Validate every tasks/*.json and skills/*.json against the catalog (same rules as the MCP server and the build).
import { checkTask, listTasks, readTask } from '../mcp/repo.ts';
import { checkSkill, listSkills, readSkill } from '../mcp/skills.ts';

let failed = 0;
for (const id of await listTasks()) {
  const result = checkTask(await readTask(id), id);
  if (!result.ok) {
    failed++;
    console.error(`✗ tasks/${id}.json\n  ${result.errors.join('\n  ')}`);
  }
}
for (const id of await listSkills()) {
  const result = await checkSkill(await readSkill(id), id);
  if (!result.ok) {
    failed++;
    console.error(`✗ skills/${id}.json\n  ${result.errors.join('\n  ')}`);
  }
}
console.log(failed ? `${failed} invalid task(s) / skill(s)` : '✓ all tasks and skills valid');
process.exit(failed ? 1 : 0);
