// Helpers to rebuild an existing HTML page with the kit without feeding it raw to Claude:
//  - outline(): strips styles/scripts/base64 → compact markup an agent can read cheaply
//  - extractAssets(): pulls data: URI images out as files, in document order
// Both name images identically (img-01.png, …) so the outline and the files line up.

const DATA_URI = /src="data:(image\/[\w.+-]+);base64,([^"]+)"/g;

export type Asset = { name: string; mime: string; bytes: Buffer };

const extOf = (mime: string) => ({ 'image/jpeg': 'jpg', 'image/svg+xml': 'svg' })[mime] ?? mime.split('/')[1];
const nameOf = (i: number, mime: string) => `img-${String(i + 1).padStart(2, '0')}.${extOf(mime)}`;

export function extractAssets(html: string): Asset[] {
  return [...html.matchAll(DATA_URI)].map((m, i) => ({ name: nameOf(i, m[1]), mime: m[1], bytes: Buffer.from(m[2], 'base64') }));
}

export function outline(html: string): string {
  let i = 0;
  return html
    .replace(DATA_URI, (_, mime: string) => `src="${nameOf(i++, mime)}"`)
    .replace(/<(style|script|head)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<(link|meta)\b[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\s(aria-[\w-]+|type|data-zoom|style)(="[^"]*")?/g, '')
    .replace(/\n\s*/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
