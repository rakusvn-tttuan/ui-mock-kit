// Enforces the layer architecture. This table IS the architecture — keep it in sync with CLAUDE.md.
// A layer may always import from itself; anything not listed is a violation.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';

const allowed: Record<string, string[]> = {
  tokens: [],
  lib: [],
  catalog: [],
  ui: ['lib'],
  stores: ['lib'],
  blocks: ['ui', 'stores', 'catalog', 'lib'],
  renderer: ['blocks', 'stores', 'catalog', 'lib'],
  layouts: ['tokens', 'lib'],
  pages: ['layouts', 'renderer', 'lib'],
  mcp: ['catalog'],
  edge: [],
  scripts: ['mcp'],
};

// Packages a layer must not depend on (keeps UI stateless and the catalog framework-free).
const forbidden: Record<string, string[]> = {
  ui: ['nanostores'],
  catalog: ['svelte', 'nanostores', 'astro'],
  stores: ['astro'],
};

const ROOT = resolve(import.meta.dirname, '..');
const IMPORT = /(?:from|import)\s*['"]([^'"]+)['"]/g;

const layerOf = (file: string) => {
  const [top, sub] = relative(ROOT, file).split(sep);
  return top === 'src' ? sub : top;
};

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else if (/\.(ts|svelte|astro)$/.test(name)) yield path;
  }
}

const errors: string[] = [];
for (const dir of ['src', 'mcp', 'scripts', 'edge']) {
  for (const file of walk(join(ROOT, dir))) {
    const from = layerOf(file);
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      const where = relative(ROOT, file);
      if (spec.startsWith('.')) {
        const to = layerOf(resolve(dirname(file), spec));
        if (to !== from && !allowed[from]?.includes(to)) errors.push(`${where}: ${from} → ${to} not allowed`);
      } else if (forbidden[from]?.some((p) => spec === p || spec.startsWith(`${p}/`))) {
        errors.push(`${where}: ${from} must not import "${spec}"`);
      }
    }
  }
}

console.log(errors.length ? errors.join('\n') : '✓ layer boundaries respected');
process.exit(errors.length ? 1 : 0);
