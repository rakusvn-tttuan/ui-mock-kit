import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';

// Svelte SSR leaves <!--[--> hydration markers in the HTML. Static (non-hydrated) document
// pages never hydrate, so the markers are dead weight (~18% of a report page): strip them.
const stripStaticMarkers = {
  name: 'strip-static-hydration-markers',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const root = fileURLToPath(dir);
      for (const file of await readdir(root, { recursive: true })) {
        if (!file.endsWith('.html')) continue;
        const html = await readFile(join(root, file), 'utf8');
        if (!html.includes('<astro-island')) await writeFile(join(root, file), html.replace(/<!--[\s\S]*?-->/g, ''));
      }
    },
  },
};

export default defineConfig({
  integrations: [svelte(), stripStaticMarkers],
  build: { inlineStylesheets: 'always' },
});
