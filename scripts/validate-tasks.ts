// Validate every tasks/*.json against the catalog (same rules as the MCP server and the build).
import { checkTask, listTasks, readTask } from '../mcp/repo.ts';

let failed = 0;
for (const id of await listTasks()) {
  const result = checkTask(await readTask(id), id);
  if (!result.ok) {
    failed++;
    console.error(`✗ tasks/${id}.json\n  ${result.errors.join('\n  ')}`);
  }
}
console.log(failed ? `${failed} invalid task(s)` : '✓ all tasks valid');
process.exit(failed ? 1 : 0);
