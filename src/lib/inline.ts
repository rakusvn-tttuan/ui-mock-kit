// Tiny, safe inline markup for spec text: `code`, **bold**, [label](#anchor | /site/path/ | https://…), "\n" → line break.
// Everything is HTML-escaped first, so spec text can never inject markup.

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const rich = (s: string) =>
  s
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\[([^\]]+)\]\((#[\w-]+|\/(?!\/)[\w\-./#]*|https?:\/\/[^\s)]+)\)/g, '<a href="$2">$1</a>')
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
