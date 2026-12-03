// Per-page CSS purge for static pages (astro.config.mjs). Every page inlines the CSS of every component, so
// rules scoped to a component that is not on the page are dead: a selector is dropped when it names a
// scoped token (Svelte ".s-<hash>", Astro "[data-astro-cid-<hash>]") absent from the page's HTML, or an
// artifact-frame class (".al-…") on a page without the frame. Plain classes are never judged, so classes
// that scripts add at runtime (locked, done, al-tabbed…) keep their rules.

export function scopedTokens(html: string): Set<string> {
  const found = new Set<string>();
  for (const m of html.matchAll(/\bs-[0-9a-z]+\b/g)) found.add(m[0]);
  for (const m of html.matchAll(/data-astro-cid-[0-9a-z]+/g)) found.add(m[0]);
  if (html.includes('al-main')) found.add('al-frame');
  return found;
}

/** Index of the brace closing the block opened at `open`, skipping quoted strings. */
function closing(css: string, open: number): number {
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    const ch = css[i];
    if (ch === '"' || ch === "'") { i = css.indexOf(ch, i + 1); if (i < 0) return css.length - 1; continue; }
    if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return i;
  }
  return css.length - 1;
}

/** Split a selector list on top-level commas (not inside :is(…) / :not(…)). */
function selectors(prelude: string): string[] {
  const out: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < prelude.length; i++) {
    if (prelude[i] === '(') depth++;
    else if (prelude[i] === ')') depth--;
    else if (prelude[i] === ',' && depth === 0) { out.push(prelude.slice(start, i)); start = i + 1; }
  }
  out.push(prelude.slice(start));
  return out;
}

function alive(selector: string, found: Set<string>): boolean {
  // Tokens inside :not(…) don't decide a match.
  const outer = selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '');
  for (const m of outer.matchAll(/\.(s-[0-9a-z]+)(?![\w-])/g)) if (!found.has(m[1])) return false;
  for (const m of outer.matchAll(/\[(data-astro-cid-[0-9a-z]+)\]/g)) if (!found.has(m[1])) return false;
  if (/\.al-[\w-]/.test(outer) && !found.has('al-frame')) return false;
  return true;
}

const GROUPS = /^@(media|supports|container|layer)\b/;

export function purgeCss(css: string, found: Set<string>): string {
  let out = '';
  let i = 0;
  while (i < css.length) {
    const open = css.indexOf('{', i);
    const semi = css.indexOf(';', i);
    if (open < 0) { out += css.slice(i); break; }
    if (semi >= 0 && semi < open) { out += css.slice(i, semi + 1); i = semi + 1; continue; } // @import / @layer a,b;
    const close = closing(css, open);
    const prelude = css.slice(i, open).trim();
    const inner = css.slice(open + 1, close);
    if (GROUPS.test(prelude)) {
      const kept = purgeCss(inner, found);
      if (kept.trim()) out += `${prelude}{${kept}}`;
    } else if (prelude.startsWith('@')) {
      out += `${prelude}{${inner}}`;
    } else {
      const kept = selectors(prelude).filter((s) => alive(s, found));
      if (kept.length) out += `${kept.map((s) => s.trim()).join(',')}{${inner}}`;
    }
    i = close + 1;
  }
  return out;
}

/** Purge every inline <style> of a static page against the page's own markup. */
export function purgePage(html: string): string {
  const body = html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, '');
  const found = scopedTokens(body);
  return html.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/g,(_, a: string, css: string, b: string) => a + purgeCss(css, found) + b);
}
