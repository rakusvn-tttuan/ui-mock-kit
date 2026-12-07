// Project theme (issue #23): design tokens per project, as data. Only the token names below are accepted and
// every value must match a strict pattern (colors, lengths, font stacks), so a theme can restyle pages but never
// inject CSS or markup. A theme has one or more skins (e.g. "doc" for documentation pages, "game" for game UI
// mocks); a page picks one with `"skin"`, a block can switch with `"skin"` too. Each skin has light / dark colors.
import { z } from 'zod';

const COLOR = /^(#[0-9a-fA-F]{3,8}|(rgb|rgba|hsl|hsla|oklch)\([0-9.,%\s/+-]{1,60}\)|transparent)$/;
const LENGTH = /^(0|\d{1,3}(\.\d{1,3})?(px|rem|em))$/;
const FONT = /^[A-Za-z0-9 ,"'_-]{1,200}$/;
const SHADOW = /^(none|(-?\d{1,3}(px)?\s+){2,3}(-?\d{1,3}px\s+)?(#[0-9a-fA-F]{3,8}|rgb\([0-9.\s/%]{1,40}\)))$/;

const color = z.string().regex(COLOR, 'color: #hex, rgb()/hsl()/oklch() or transparent');
const length = z.string().regex(LENGTH, 'length: 0 or a number with px / rem / em');
const font = z.string().regex(FONT, 'font stack: names, quotes and commas only');

/** Token key → CSS variable of src/tokens/tokens.css. */
export const COLOR_TOKENS = {
  bg: '--c-bg', surface: '--c-surface', surface2: '--c-surface-2', border: '--c-border',
  text: '--c-text', textMuted: '--c-text-muted', primary: '--c-primary', primaryText: '--c-primary-text', codeBg: '--c-code-bg',
  danger: '--c-danger', dangerBg: '--c-danger-bg', warn: '--c-warn', warnBg: '--c-warn-bg',
  success: '--c-success', successBg: '--c-success-bg', info: '--c-info', infoBg: '--c-info-bg',
  neutral: '--c-neutral', neutralBg: '--c-neutral-bg',
} as const;
export const SHAPE_TOKENS = {
  font: '--font', fontMono: '--font-mono',
  fsSm: '--fs-sm', fsMd: '--fs-md', fsLg: '--fs-lg', fsXl: '--fs-xl', fs2xl: '--fs-2xl',
  s1: '--s-1', s2: '--s-2', s3: '--s-3', s4: '--s-4', s5: '--s-5', s6: '--s-6',
  radius: '--radius', radiusSm: '--radius-sm', shadow: '--shadow',
} as const;

const colors = z.object(Object.fromEntries(Object.keys(COLOR_TOKENS).map((k) => [k, color.optional()]))).strict();
const shape = z.object({
  font: font.optional(), fontMono: font.optional(),
  ...Object.fromEntries(['fsSm', 'fsMd', 'fsLg', 'fsXl', 'fs2xl', 's1', 's2', 's3', 's4', 's5', 's6', 'radius', 'radiusSm'].map((k) => [k, length.optional()])),
  shadow: z.string().regex(SHADOW, 'shadow: "x y [blur] [spread] <#hex|rgb()>" or none').optional(),
}).strict();

/** Spacing presets, applied unless the skin sets s1…s6 itself. */
export const DENSITY = {
  compact: { s1: '3px', s2: '6px', s3: '9px', s4: '12px', s5: '18px', s6: '28px' },
  normal: {},
  roomy: { s1: '5px', s2: '10px', s3: '15px', s4: '20px', s5: '30px', s6: '52px' },
} as const;

export const skinSchema = z.object({
  doc: z.string().optional(),
  density: z.enum(['compact', 'normal', 'roomy']).optional(),
  tokens: shape.optional().describe('font, font sizes, spacing, radius, shadow (both color modes)'),
  light: colors.optional(),
  dark: colors.optional(),
}).strict();

export const SKIN = /^[a-z][a-z0-9-]{0,31}$/;

export const themeSchema = z.object({
  /** Skin of pages that do not pick one. */
  default: z.string().regex(SKIN).optional(),
  skins: z.record(z.string().regex(SKIN, 'skin names: lowercase letters, digits, -'), skinSchema)
    .refine((s) => Object.keys(s).length > 0 && Object.keys(s).length <= 8, 'one to eight skins'),
}).strict();

export type Skin = z.infer<typeof skinSchema>;
export type Theme = z.infer<typeof themeSchema>;

export function themeErrors(theme: Theme): string[] {
  return theme.default && !theme.skins[theme.default] ? [`default: unknown skin "${theme.default}" (skins: ${Object.keys(theme.skins).join(', ')})`] : [];
}

/** Skin a page renders with: page.skin, else theme.default, else the only skin. */
export function pageSkin(theme: Theme | undefined, skin: string | undefined): string | undefined {
  if (!theme) return undefined;
  if (skin) return skin;
  if (theme.default) return theme.default;
  const names = Object.keys(theme.skins);
  return names.length === 1 ? names[0] : undefined;
}

const decls = (map: Record<string, string>, values: Record<string, string | undefined> | undefined) =>
  Object.entries(values ?? {}).filter(([k, v]) => v !== undefined && k in map).map(([k, v]) => `${map[k as keyof typeof map]}:${v}`).join(';');

/**
 * The theme as CSS: one rule set per skin, on `[data-skin="<name>"]` (the page's <html> gets data-skin, a
 * block with `skin` is wrapped in an element carrying it). Light colors apply in light mode only, dark colors in
 * dark mode only (system preference, or the artifact frame's data-theme toggle), so a skin with light colors
 * only still falls back to the kit's dark palette. Specificity beats src/tokens/tokens.css whatever the order.
 */
export function themeCss(theme: Theme): string {
  // A block wrapped in another skin re-reads the inherited font / color values.
  const out: string[] = ['[data-skin]:not(:root){font-family:var(--font);font-size:var(--fs-md);color:var(--c-text);background:var(--c-bg);border-radius:var(--radius);min-width:0}'];
  for (const [name, skin] of Object.entries(theme.skins)) {
    const s = `[data-skin="${name}"]`;
    const any = (mode: string) => `:root${mode}${s},:root${mode} ${s}`;
    const shapeDecls = decls(SHAPE_TOKENS, { ...DENSITY[skin.density ?? 'normal'], ...skin.tokens } as Record<string, string>);
    if (shapeDecls) out.push(`:root${s},${s}{${shapeDecls}}`);
    const light = decls(COLOR_TOKENS, skin.light);
    if (light) {
      out.push(`@media not (prefers-color-scheme: dark){${any(':not([data-theme="dark"])')}{${light}}}`);
      out.push(`${any('[data-theme="light"]')}{${light}}`);
    }
    const dark = decls(COLOR_TOKENS, skin.dark);
    if (dark) {
      out.push(`@media (prefers-color-scheme: dark){${any(':not([data-theme="light"])')}{${dark}}}`);
      out.push(`${any('[data-theme="dark"]')}{${dark}}`);
    }
  }
  return out.join('\n');
}
