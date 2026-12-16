// Artifact frame settings: how a page is laid out (tabs / grid / single column, card defaults, nav tools).
// Mirrors the artifact-layout conventions (~/.claude/skills/artifact-layout). Resolution, lowest first:
// LAYOUT_DEFAULTS < stored setting "layout" (db / mock-kit.settings.json) < page.layout.
// A page opts into the artifact frame by having a `layout` key (`"layout": {}` = all defaults).
import { z } from 'zod';
import type { Node } from './page.ts';

export const layoutSchema = z.object({
  main: z.enum(['tabs', 'grid', 'single']).optional().describe('tabs = one top-level Section per tab; grid = top-level blocks in a responsive grid'),
  gridMinCol: z.number().int().min(200).max(800).optional().describe('grid: min column width (px)'),
  cardsOpen: z.enum(['first', 'all', 'none']).optional().describe('Cards without explicit open: first of each tab, all, none'),
  dense: z.boolean().optional().describe('Cards without explicit dense get tighter padding'),
  toc: z.boolean().optional().describe('"Mục lục" popover in the nav'),
  tocDepth: z.number().int().min(1).max(3).optional(),
  expandAll: z.boolean().optional().describe('"Mở hết / Đóng hết" buttons'),
  theme: z.boolean().optional().describe('theme toggle: system → light → dark'),
  labels: z.boolean().optional().describe('nav buttons show their text label next to the icon (default: icon only, label as tooltip)'),
  scrollTop: z.boolean().optional(),
  scrollTopAt: z.number().int().min(0).optional().describe('px scrolled before the scroll-to-top button shows'),
  header: z.boolean().optional().describe('page header (eyebrow, title, summary, meta) above the nav; false = the nav is the top of the page, the title stays in the browser tab'),
  stateBar: z.boolean().optional().describe('reviewer toolbar above data pages (preview ready / loading / empty / error, where added rows are stored); false for live dashboards'),
  width: z.enum(['normal', 'wide', 'full']).optional().describe('content width: normal 1120px, wide 1440px, full = the whole window'),
}).strict();

export type LayoutInput = z.infer<typeof layoutSchema>;
export type Layout = Required<LayoutInput>;

export const LAYOUT_DEFAULTS: Layout = {
  main: 'tabs', gridMinCol: 360, cardsOpen: 'first', dense: false,
  toc: true, tocDepth: 2, expandAll: true, theme: true, labels: false, scrollTop: true, scrollTopAt: 480,
  header: true, width: 'normal', stateBar: true,
};

/** Later layers win; undefined values never override. */
export function resolveLayout(...layers: (LayoutInput | undefined | null)[]): Layout {
  const out: Record<string, unknown> = { ...LAYOUT_DEFAULTS };
  for (const layer of layers) for (const [k, v] of Object.entries(layer ?? {})) if (v !== undefined) out[k] = v;
  return out as Layout;
}

/** Errors (path-style) a layout imposes on the body: in tabs mode every top-level Section is a tab, needs an id and cannot collapse. */
export function layoutErrors(layout: LayoutInput, body: Node[]): string[] {
  if ((layout.main ?? LAYOUT_DEFAULTS.main) !== 'tabs') return [];
  const sections = body.map((n, i) => [n, i] as const).filter(([n]) => n.c === 'Section');
  if (sections.length === 0) return ['layout.main: tabs needs top-level Section blocks (one per tab) — or use "single"'];
  return sections.flatMap(([n, i]) => [
    ...(typeof n.id === 'string' && n.id ? [] : [`body[${i}].id: a tab Section needs an id`]),
    ...(n.open === undefined ? [] : [`body[${i}].open: a tab Section cannot collapse — drop open, or use main: single | grid`]),
  ]);
}

export type Tab = { id: string; label: string; icon?: string; color?: string };

/** Top-level Sections in tabs mode: the tab bar entries (icon / color only when the Section sets them). */
export function tabsOf(layout: Layout, body: Node[]): Tab[] {
  if (layout.main !== 'tabs') return [];
  return body.filter((n) => n.c === 'Section' && typeof n.id === 'string')
    .map((n) => ({
      id: n.id as string, label: String(n.toc ?? n.title),
      ...(typeof n.icon === 'string' && { icon: n.icon }), ...(typeof n.color === 'string' && { color: n.color }),
    }));
}

/** Returns a copy of the body where Cards without an explicit `open` follow layout.cardsOpen (and `dense`, layout.dense). */
export function applyCardDefaults(body: Node[], layout: Layout): Node[] {
  const mode = layout.cardsOpen;
  // "first" = first Card of each tab (top-level Section), or of the page when not tabbed.
  const walk = (nodes: Node[], seen: { first: boolean }): Node[] => nodes.map((n) => {
    const scope = layout.main === 'tabs' && n.c === 'Section' ? { first: false } : seen;
    let out: Node = n;
    if (n.c === 'Card' && n.open === undefined) {
      const open = mode === 'all' || (mode === 'first' && !scope.first);
      scope.first = true;
      out = { ...n, open };
    } else if (n.c === 'Card') scope.first = true;
    if (n.c === 'Card' && layout.dense && n.dense === undefined) out = { ...out, dense: true };
    return Array.isArray(out.children) ? { ...out, children: walk(out.children, scope) } : out;
  });
  return walk(body, { first: false });
}
