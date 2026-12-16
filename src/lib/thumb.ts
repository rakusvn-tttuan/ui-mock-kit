// Gallery thumbnails for the home page, from a page spec alone (no browser, no screenshots):
// the page's first image when it has one, else an SVG wireframe of its first blocks.
// Colors come from the page's CSS (classes wf-*), so the wireframe follows the theme.
type Node = { c: string; children?: unknown; [k: string]: unknown };

const asNodes = (v: unknown): Node[] =>
  Array.isArray(v) ? v.filter((n): n is Node => !!n && typeof n === 'object' && typeof (n as Node).c === 'string') : [];
const items = (n: Node) => (Array.isArray(n.items) ? (n.items as Record<string, unknown>[]) : []);

/** First screenshot of the page (Gallery / Steps items), depth first, hidden blocks skipped. */
export function firstImage(body: unknown): string | undefined {
  for (const n of asNodes(body)) {
    if (n.hidden === true) continue;
    if (n.c === 'Gallery' || n.c === 'Steps') {
      const src = items(n).find((i) => typeof i.src === 'string' && /\.(png|jpe?g|gif|webp|svg)$/i.test(i.src as string))?.src;
      if (src) return src as string;
    }
    const inner = firstImage(n.children);
    if (inner) return inner;
  }
  return undefined;
}

const W = 320;
const H = 200;
const PAD = 12;

type Ctx = { out: string[]; y: number };
const rect = (x: number, y: number, w: number, h: number, cls: string, r = 3) =>
  `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(w, 0).toFixed(1)}" height="${h.toFixed(1)}" rx="${r}" class="${cls}"/>`;
/** Text lines as bars of varying length (deterministic). */
function lines(c: Ctx, x: number, w: number, count: number, cls = 'wf-line') {
  for (let i = 0; i < count && c.y < H; i++) {
    c.out.push(rect(x, c.y, w * (i === count - 1 ? 0.6 : 0.92 - (i % 3) * 0.07), 4, cls, 2));
    c.y += 8;
  }
}

function draw(nodes: Node[], c: Ctx, x: number, w: number, depth: number) {
  for (const n of nodes) {
    if (c.y > H - 6) return;
    if (n.hidden === true) continue;
    const kids = asNodes(n.children);
    switch (n.c) {
      case 'Section': {
        c.out.push(rect(x, c.y, w * 0.45, 7, 'wf-head', 2));
        c.y += 13;
        draw(kids, c, x, w, depth + 1);
        c.y += 4;
        break;
      }
      case 'Card': case 'Ticket': case 'Part': {
        const top = c.y;
        c.y += 7;
        c.out.push(''); // placeholder: the frame goes under its content
        const at = c.out.length - 1;
        c.out.push(rect(x + 7, c.y, w * 0.35, 5, 'wf-head', 2));
        c.y += 10;
        if (kids.length) draw(kids, c, x + 7, w - 14, depth + 1);
        else lines(c, x + 7, w - 14, 2);
        c.y = Math.min(c.y + 3, H);
        c.out[at] = rect(x, top, w, c.y - top, 'wf-card', 5);
        c.y += 6;
        break;
      }
      case 'Grid': case 'Cards': case 'StatCards': case 'Facts': {
        const cols = Math.max(1, Math.min(kids.length || items(n).length || 3, 3));
        const gap = 6;
        const cw = (w - gap * (cols - 1)) / cols;
        const top = c.y;
        let bottom = top;
        if (kids.length) {
          kids.slice(0, cols).forEach((k, i) => {
            const sub: Ctx = { out: c.out, y: top };
            draw([k], sub, x + i * (cw + gap), cw, depth + 1);
            bottom = Math.max(bottom, sub.y);
          });
        } else {
          for (let i = 0; i < cols; i++) c.out.push(rect(x + i * (cw + gap), top, cw, 30, 'wf-card', 4));
          bottom = top + 36;
        }
        c.y = bottom + 2;
        break;
      }
      case 'Table': case 'DataTable': case 'Matrix': case 'Checklist': {
        const cols = Array.isArray(n.cols) ? Math.min(Math.max(n.cols.length, 2), 6) : 4;
        const rows = Array.isArray(n.rows) ? Math.min(n.rows.length, 5) : 4;
        const rh = 8;
        const cw = w / cols;
        c.out.push(rect(x, c.y, w, rh, 'wf-th', 1));
        for (let r = 1; r <= rows && c.y + (r + 1) * rh < H; r++) {
          for (let k = 0; k < cols; k++) c.out.push(rect(x + k * cw + 3, c.y + r * rh + 2, cw * 0.62, 3, 'wf-line', 1));
          c.out.push(rect(x, c.y + (r + 1) * rh - 0.5, w, 0.6, 'wf-rule', 0));
        }
        c.y += (rows + 1) * rh + 6;
        break;
      }
      case 'Code': case 'Terminal': case 'Shell': case 'Mermaid': {
        const n2 = typeof n.code === 'string' ? Math.min(Math.max(n.code.split('\n').length, 2), 6) : 4;
        const h = n2 * 7 + 8;
        c.out.push(rect(x, c.y, w, h, 'wf-code', 4));
        for (let i = 0; i < n2; i++) c.out.push(rect(x + 6 + (i % 2) * 8, c.y + 6 + i * 7, w * (0.5 - (i % 3) * 0.1), 3, 'wf-codeline', 1));
        c.y += h + 6;
        break;
      }
      case 'Callout': {
        const tone = typeof n.tone === 'string' ? n.tone : 'info';
        c.out.push(rect(x, c.y, w, 20, `wf-tone-${tone}`, 4));
        c.out.push(rect(x + 8, c.y + 8, w * 0.6, 4, 'wf-line', 2));
        c.y += 26;
        break;
      }
      case 'Gallery': case 'Steps': case 'Diagram': case 'LineChart': case 'DataChart': case 'Flow': {
        const many = Math.min(Math.max(items(n).length, 1), 3);
        const gap = 6;
        const iw = (w - gap * (many - 1)) / many;
        for (let i = 0; i < many; i++) {
          const ix = x + i * (iw + gap);
          c.out.push(rect(ix, c.y, iw, 46, 'wf-img', 4));
          c.out.push(`<path d="M${(ix + iw * 0.2).toFixed(1)} ${(c.y + 38).toFixed(1)} l${(iw * 0.2).toFixed(1)} -16 l${(iw * 0.15).toFixed(1)} 10 l${(iw * 0.15).toFixed(1)} -8 l${(iw * 0.15).toFixed(1)} 14 z" class="wf-imgmark"/>`);
        }
        c.y += 52;
        break;
      }
      case 'List': case 'Questions': {
        const count = Math.min(items(n).length || 3, 4);
        for (let i = 0; i < count && c.y < H; i++) {
          c.out.push(`<circle cx="${(x + 3).toFixed(1)}" cy="${(c.y + 2).toFixed(1)}" r="1.8" class="wf-head"/>`);
          c.out.push(rect(x + 9, c.y, (w - 9) * (0.8 - (i % 2) * 0.2), 4, 'wf-line', 2));
          c.y += 8;
        }
        c.y += 3;
        break;
      }
      case 'Form': case 'FilterBar': {
        for (let i = 0; i < 2; i++) { c.out.push(rect(x, c.y, w * 0.6, 9, 'wf-field', 3)); c.y += 13; }
        c.out.push(rect(x, c.y, 40, 10, 'wf-btn', 3));
        c.y += 16;
        break;
      }
      default: {
        if (kids.length) { draw(kids, c, x, w, depth + 1); break; }
        const text = typeof n.text === 'string' ? n.text : Array.isArray(n.text) ? n.text.join(' ') : '';
        lines(c, x, w, Math.min(Math.max(Math.ceil(text.length / 90), 2), 4));
        c.y += 4;
      }
    }
  }
}

/** SVG wireframe (320×200 viewBox) of the page: title bar, then its first blocks. */
export function wireframe(spec: { title?: unknown; body?: unknown; layout?: unknown }): string {
  const c: Ctx = { out: [], y: PAD };
  const tabs = spec.layout && typeof spec.layout === 'object' && (spec.layout as { main?: string }).main === 'tabs';
  c.out.push(rect(PAD, c.y, W * 0.55, 9, 'wf-title', 2));
  c.y += 17;
  let body = asNodes(spec.body).filter((n) => n.hidden !== true);
  if (tabs) {
    const sections = body.filter((n) => n.c === 'Section');
    sections.slice(0, 4).forEach((_, i) => c.out.push(rect(PAD + i * 56, c.y, 50, 8, i === 0 ? 'wf-tab-on' : 'wf-tab', 2)));
    c.y += 15;
    body = sections.length ? asNodes(sections[0].children) : body; // first tab only
  }
  draw(body, c, PAD, W - PAD * 2, 0);
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" class="wf" aria-hidden="true" preserveAspectRatio="xMidYMin slice">${c.out.join('')}</svg>`;
}
