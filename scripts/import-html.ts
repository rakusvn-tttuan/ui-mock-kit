// Usage: node scripts/import-html.ts <page.html> <task-id>
// Writes images to public/tasks/<id>/ and the cheap outline to tasks/_import/<id>.outline.html
// (the same thing the MCP tools inspect_html + import_assets do).
import { readFile } from 'node:fs/promises';
import { importAssets, writeOutline } from '../mcp/repo.ts';

const [file, id] = process.argv.slice(2);
if (!file || !id) {
  console.error('usage: node scripts/import-html.ts <page.html> <task-id>');
  process.exit(1);
}
const html = await readFile(file, 'utf8');
const names = await importAssets(id, html);
const out = await writeOutline(id, html);
console.log(`✓ ${names.length} image(s) → public/tasks/${id}/\n✓ outline → ${out}`);
