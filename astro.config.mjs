import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import svelte from '@astrojs/svelte';
import { purgePage } from './src/lib/purge-css.ts';

// Static (non-hydrated) document pages: strip Svelte's <!--[--> hydration markers (~18% of a report page)
// and drop the inlined CSS of components the page does not use (src/lib/purge-css.ts).
// MOCKKIT_NO_PURGE=1 keeps the full CSS (to compare a page with and without the purge).
const stripStaticMarkers = {
  name: 'strip-static-hydration-markers',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const root = fileURLToPath(dir);
      for (const file of await readdir(root, { recursive: true })) {
        if (!file.endsWith('.html')) continue;
        const html = await readFile(join(root, file), 'utf8');
        if (html.includes('<astro-island')) continue;
        const stripped = html.replace(/<!--[\s\S]*?-->/g, '');
        if (process.env.MOCKKIT_NO_PURGE) { await writeFile(join(root, file), stripped); continue; }
        await writeFile(join(root, file), purgePage(stripped));
      }
    },
  },
};

export default defineConfig({
  integrations: [svelte(), stripStaticMarkers],
  build: { inlineStylesheets: 'always' },
});
