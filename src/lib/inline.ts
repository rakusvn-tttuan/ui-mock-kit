// Tiny, safe inline markup for spec text: `code`, **bold**, [label](href), [[badge|tone]], "\n" → line break.
// href: #anchor (letters with diacritics too), ?query, /site/path/, ./relative or ../relative, https://…, or
// page:<id>#anchor = another task page of the site, written relative (../<id>/#anchor) so it works on the site
// and in an exported tasks/<id>/index.html tree alike. Everything is HTML-escaped first, so spec text can never
// inject markup; the href patterns admit no quote, space or scheme other than http(s).

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const TONES = new Set(['danger', 'warn', 'success', 'info', 'neutral']);
const PATH = String.raw`[\p{L}\p{N}_\-.~/%]*`;
const TAIL = String.raw`(?:\?[\p{L}\p{N}_\-.~%=&;]*)?(?:#[\p{L}\p{N}_\-.%]*)?`;
const HREF = new RegExp(String.raw`\[([^\]]+)\]\((`
  + String.raw`#[\p{L}\p{N}_\-.%]+`
  + String.raw`|\?[\p{L}\p{N}_\-.~%=&;]+(?:#[\p{L}\p{N}_\-.%]*)?`
  + String.raw`|\/(?!\/)${PATH}${TAIL}`
  + String.raw`|\.\.?\/${PATH}${TAIL}`
  + String.raw`|page:[A-Za-z0-9_-]{1,64}(?:#[\p{L}\p{N}_\-.%]+)?`
  + String.raw`|https?:\/\/[^\s)]+`
  + String.raw`)\)`, 'gu');

const href = (h: string) => (h.startsWith('page:') ? `../${h.slice(5).replace('#', '/#')}${h.includes('#') ? '' : '/'}` : h);

const rich = (s: string) =>
  s
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    // [[text|tone]] → badge; [[text]] → neutral badge (checked before links: "[[" never starts a link)
    .replace(/\[\[([^\]|]{1,60})(?:\|([a-z]+))?\]\]/g, (m, text: string, tone?: string) =>
      (tone && !TONES.has(tone) ? m : `<span class="mk-badge ${tone ?? 'neutral'}">${text}</span>`))
    .replace(HREF, (_, label: string, h: string) => `<a href="${href(h)}">${label}</a>`)
    .replace(/\n/g, '<br>');

export function inline(text: string): string {
  // Split out `code` spans first so their content is never treated as markup.
  return text
    .split(/(`[^`]+`)/)
    .map((part) => (/^`[^`]+`$/.test(part) ? `<code>${esc(part.slice(1, -1))}</code>` : rich(esc(part))))
    .join('');
}

/** Spec text fields accept one paragraph or several. */
export const paragraphs = (text: string | string[]) => (Array.isArray(text) ? text : [text]);
