// The catalog from a terminal, for people and for agents without the MCP server:
//   npm run kit -- catalog              every block, one line each (same text as MCP list_catalog)
//   npm run kit -- block Table          signature + example of one block   (--schema adds the JSON schema)
//   npm run kit -- templates            starter specs
//   npm run kit -- new <id> [template]  create tasks/<id>.json from a template (default: first one)
//   npm run kit -- check <file.json>    validate a spec file, path-style errors
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { blockNames, catalogText, describeBlock, isBlock } from '../mcp/describe.ts';
import { ROOT, TASKS, checkTask, writeTask } from '../mcp/repo.ts';

const [cmd, ...args] = process.argv.slice(2);
const TEMPLATES = join(ROOT, 'templates');
const templates = async () => (await readdir(TEMPLATES)).map((f) => f.replace(/\.json$/, ''));

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

switch (cmd) {
  case 'catalog':
    console.log(catalogText());
    break;
  case 'block': {
    const name = args.find((a) => !a.startsWith('--')) ?? '';
    if (!isBlock(name)) fail(`Unknown block "${name}". Blocks: ${blockNames.join(', ')}`);
    console.log(describeBlock(name, args.includes('--schema')));
    break;
  }
  case 'templates':
    console.log((await templates()).join('\n'));
    break;
  case 'new': {
    const [id, template = (await templates())[0]] = args;
    if (!id) fail('Usage: kit new <id> [template]');
    if (existsSync(join(TASKS, `${id}.json`))) fail(`tasks/${id}.json already exists`);
    if (!(await templates()).includes(template)) fail(`Unknown template "${template}". Templates: ${(await templates()).join(', ')}`);
    await writeTask(id, JSON.parse(await readFile(join(TEMPLATES, `${template}.json`), 'utf8')));
    console.log(`Created tasks/${id}.json from templates/${template}.json`);
    break;
  }
  case 'check': {
    const [file] = args;
    if (!file) fail('Usage: kit check <file.json>');
    const result = checkTask(JSON.parse(await readFile(file, 'utf8')));
    if (!result.ok) fail(result.errors.join('\n'));
    console.log('✓ valid');
    break;
  }
  default:
    fail('Usage: kit catalog | block <Name> [--schema] | templates | new <id> [template] | check <file.json>');
}
