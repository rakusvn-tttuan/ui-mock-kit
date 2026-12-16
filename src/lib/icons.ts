// Flat duotone icons (24×24, currentColor: a 40 % back layer + a solid / stroked front layer) for Section headings,
// tab buttons and the table of contents, plus the colour of a Section (palette token or hex). Pure strings: used by
// Svelte blocks ({@html}) and by the Astro artifact frame (set:html) alike. The names are the catalog's SECTION_ICONS
// (src/catalog/blocks.ts), kept in step by src/renderer/icons.test.ts.

const b = (d: string) => `<path opacity=".4" d="${d}"/>`;
const f = (d: string, evenodd = false) => `<path${evenodd ? ' fill-rule="evenodd"' : ''} d="${d}"/>`;
const s = (d: string, back = false) =>
  `<path${back ? ' opacity=".4"' : ''} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const c = (cx: number, cy: number, r: number, back = false) => `<circle${back ? ' opacity=".4"' : ''} cx="${cx}" cy="${cy}" r="${r}"/>`;
const ring = (cx: number, cy: number, r: number) => `<circle fill="none" stroke="currentColor" stroke-width="2" cx="${cx}" cy="${cy}" r="${r}"/>`;
const panel = b('M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z');

export const ICONS: Record<string, string> = {
  brain: b('M11 4.6C10.4 3.9 9.5 3.5 8.5 3.5 6.8 3.5 5.5 4.8 5.5 6.5 4.3 7.1 3.5 8.3 3.5 9.7c0 .8.3 1.6.7 2.2-.4.6-.7 1.3-.7 2.1 0 1.9 1.4 3.4 3.2 3.6.5 1.7 2 2.9 3.8 2.9h.5z')
    + f('M13 4.6c.6-.7 1.5-1.1 2.5-1.1 1.7 0 3 1.3 3 3 1.2.6 2 1.8 2 3.2 0 .8-.3 1.6-.7 2.2.4.6.7 1.3.7 2.1 0 1.9-1.4 3.4-3.2 3.6-.5 1.7-2 2.9-3.8 2.9H13z')
    + s('M8 9.5c1 0 1.8.6 2 1.5M7.5 14.5c1.2-.2 2.2.3 2.7 1.2', true),
  robot: b('M11 2.5h2v3.5h-2zM2.5 10.5h1.5v5H2.5zM20 10.5h1.5v5H20z')
    + f('M7 6h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zm3.5 5.5a1.5 1.5 0 1 0-3 0 1.5 1.5 0 0 0 3 0zm6 0a1.5 1.5 0 1 0-3 0 1.5 1.5 0 0 0 3 0zM9 15v1.5h6V15z', true),
  tasks: b('M6 3h12a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z') + s('M7.5 8.5 9 10l3-3M7.5 15 9 16.5l3-3M14.5 9h2.5M14.5 15.5h2.5'),
  share: s('M8.6 10.7l6.8-3.9M8.6 13.3l6.8 3.9', true) + c(18, 5.5, 3) + c(6, 12, 3) + c(18, 18.5, 3),
  chart: panel + f('M7 12h2.5v5H7zM10.75 7h2.5v10h-2.5zM14.5 10h2.5v7h-2.5z'),
  book: b('M12 6.5c2-1.6 4.8-2.3 8.5-2V18c-3.7-.3-6.5.4-8.5 2z') + f('M12 6.5C10 4.9 7.2 4.2 3.5 4.5V18c3.7-.3 6.5.4 8.5 2z'),
  activity: panel + s('M5.5 12h3l2-5 3.5 10 2-5h2.5'),
  history: c(12, 12, 9, true) + s('M12 7v5l3.5 2'),
  home: b('M5 10.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-8.5L12 4.5z') + s('M3 11.5l9-8 9 8') + f('M10 14h4v6.5h-4z'),
  settings: s('M4 7h16M4 12h16M4 17h16', true) + c(9, 7, 2.6) + c(15, 12, 2.6) + c(7.5, 17, 2.6),
  database: b('M4 6c0 1.7 3.6 3 8 3s8-1.3 8-3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3z') + '<ellipse cx="12" cy="6" rx="8" ry="3"/>' + s('M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'),
  users: c(16.5, 8, 3, true) + b('M13 19.5c.4-2.8 2-4.8 4-4.8s3.9 2 4.5 4.8z') + c(9, 8, 3.5) + f('M2.5 20c.4-3.6 3-6 6.5-6s6.1 2.4 6.5 6z'),
  bell: b('M12 3a6 6 0 0 0-6 6v3.5L4.5 16h15L18 12.5V9a6 6 0 0 0-6-6z') + s('M4.5 16h15') + f('M9.8 18h4.4a2.2 2.2 0 0 1-4.4 0z'),
  search: c(10.5, 10.5, 6.5, true) + ring(10.5, 10.5, 6.5) + s('M15.5 15.5 20 20'),
  code: panel + s('M9.5 9 6.5 12l3 3M14.5 9l3 3-3 3'),
  file: b('M6 2.5h8l4.5 4.5v13a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 20V4A1.5 1.5 0 0 1 6 2.5z') + f('M14 2.5V7h4.5z') + s('M8 12.5h8M8 16h5'),
  calendar: b('M4 8h16v11.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19.5z') + f('M5.5 4.5h13A1.5 1.5 0 0 1 20 6v3H4V6a1.5 1.5 0 0 1 1.5-1.5zM7 12h3v3H7z') + s('M8 3v3M16 3v3'),
  shield: b('M12 2.5l7.5 3v6c0 4.6-3.2 8.3-7.5 10-4.3-1.7-7.5-5.4-7.5-10v-6z') + s('M8.5 12l2.5 2.5 4.5-5'),
  cloud: c(16, 7.5, 3.5, true) + f('M7 19a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.6A3.7 3.7 0 0 1 17.5 19z'),
  bolt: c(12, 12, 9.5, true) + f('M13 3.5 6 13.5h5.5l-1 7 7-10H12z'),
  folder: b('M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2h8.5A1.5 1.5 0 0 1 21 8.5V18a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z') + f('M3 10h18v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z'),
  star: c(12, 12, 9.5, true) + f('M12 5.5l2 4.1 4.5.6-3.3 3.1.8 4.4-4-2.2-4 2.2.8-4.4-3.3-3.1 4.5-.6z'),
  flag: s('M6 3v18') + f('M7 4h11l-2.5 4.5L18 13H7z') + b('M7 13h11l-1 2H7z'),
  link: s('M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', true) + s('M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'),
  chat: b('M6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5v-9A2.5 2.5 0 0 1 6.5 3z') + c(8.5, 9.5, 1.4) + c(12, 9.5, 1.4) + c(15.5, 9.5, 1.4),
  key: s('M11.5 12.5 20 4M16.5 7.5 19 10', true) + f('M8 10.5a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z', true),
  globe: c(12, 12, 9, true) + s('M3.5 12h17M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9s1-6.5 3.5-9z'),
  layers: b('M3 14.5l9 5 9-5-3.2-1.8L12 16l-5.8-3.3z') + f('M12 3l9 5-9 5-9-5z'),
  list: s('M9.5 6.5h10.5M9.5 12h10.5M9.5 17.5h10.5', true) + c(5, 6.5, 1.8) + c(5, 12, 1.8) + c(5, 17.5, 1.8),
  server: b('M4 13.5h16v5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z') + f('M5.5 4h13A1.5 1.5 0 0 1 20 5.5v5H4v-5A1.5 1.5 0 0 1 5.5 4z') + c(7.5, 17, 1.1),
  eye: b('M2.5 12C5 7.5 8.3 5.5 12 5.5s7 2 9.5 6.5c-2.5 4.5-5.8 6.5-9.5 6.5S5 16.5 2.5 12z') + c(12, 12, 3.2),
  tag: b('M3 4.5V11l9.5 9.5a1.5 1.5 0 0 0 2.1 0l5.9-5.9a1.5 1.5 0 0 0 0-2.1L11 3H4.5A1.5 1.5 0 0 0 3 4.5z') + c(7.5, 7.5, 1.8),
};

/** Synonyms accepted in specs (memory-hub tab words). */
export const ICON_ALIASES: Record<string, string> = {
  memory: 'brain', agent: 'robot', checklist: 'tasks', analytics: 'chart', reference: 'book', log: 'activity',
};

/** Inline SVG of an icon ('' for an unknown name); decorative: aria-hidden, the text next to it names the thing. */
export function iconSvg(name?: string): string {
  const body = name ? ICONS[ICON_ALIASES[name] ?? name] : undefined;
  return body ? `<svg class="mk-ico" viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor" aria-hidden="true" focusable="false">${body}</svg>` : '';
}

/** Palette colour names → token (tokens.css --c-pal-<name>, light and dark values). */
export const PALETTE = ['blue', 'green', 'amber', 'violet', 'teal', 'rose', 'slate', 'orange', 'indigo', 'cyan', 'pink', 'red'] as const;

/** CSS value of a Section colour: a palette name → its token, a #rgb / #rrggbb hex as is, anything else undefined. */
export function colorValue(color?: string): string | undefined {
  if (!color) return undefined;
  if ((PALETTE as readonly string[]).includes(color)) return `var(--c-pal-${color})`;
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : undefined;
}
