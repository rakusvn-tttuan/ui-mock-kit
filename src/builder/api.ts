// Page builder ↔ mock-kit HTTP API (mcp/http.ts, `npm run api`). URL and token live in localStorage;
// the API must list the site's origin in MOCKKIT_API_CORS (default: the dev site and the local preview).
export type ApiConfig = { base: string; token: string };

const KEY = 'mk-builder-api';
// Dev server (astro dev, :4321): the API runs beside it on :8790. Served site (container, npm run serve): the
// site forwards /api and /mcp to the API, so the page's own origin is the API.
export const DEFAULT_API: ApiConfig = {
  base: typeof location === 'undefined' || location.port === '4321' ? 'http://127.0.0.1:8790' : location.origin,
  token: '',
};

export function loadApi(): ApiConfig {
  try { return { ...DEFAULT_API, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULT_API; }
}

export function saveApi(config: ApiConfig): void {
  localStorage.setItem(KEY, JSON.stringify(config));
}

export class ApiError extends Error {
  status: number;
  errors: string[];
  version?: number;
  constructor(status: number, message: string, errors: string[] = [], version?: number) {
    super(message);
    this.status = status;
    this.errors = errors;
    this.version = version;
  }
}

export async function call<T = unknown>(config: ApiConfig, method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${config.base.replace(/\/+$/, '')}${path}`, {
      method,
      headers: { ...(config.token ? { authorization: `Bearer ${config.token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, `Không gọi được API ${config.base} (chưa chạy \`npm run api\`, hoặc origin này chưa có trong MOCKKIT_API_CORS)`);
  }
  const data = (await r.json().catch(() => ({}))) as { error?: string; errors?: string[]; version?: number };
  if (!r.ok) throw new ApiError(r.status, data.error ?? `HTTP ${r.status}`, data.errors ?? [], data.version);
  return data as T;
}

export type PageMeta = { id: string; title: string; version: number; updatedAt: string };
export type SkillMeta = PageMeta & { lessons: number };
export type SkillManifest = { title: string; tracks: { title: string; lessons: { id: string; title: string }[] }[] };

/** Text answer (built HTML) of an authorized GET. */
export async function callText(config: ApiConfig, path: string): Promise<string> {
  let r: Response;
  try {
    r = await fetch(`${config.base.replace(/\/+$/, '')}${path}`, { headers: config.token ? { authorization: `Bearer ${config.token}` } : {} });
  } catch {
    throw new ApiError(0, `Không gọi được API ${config.base}`);
  }
  if (!r.ok) {
    const data = (await r.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(r.status, data.error ?? `HTTP ${r.status}`);
  }
  return r.text();
}

/**
 * Open built HTML in a new tab without the API's preview route (that one is localhost-only): a blob URL with a
 * <base> pointing at the page's images on this site (<site>/tasks/<id>/), where the full build serves them.
 */
export function openHtml(html: string, assetsBase: string, win?: Window | null): void {
  const tag = `<base href="${assetsBase.replace(/"/g, '%22')}">`;
  const withBase = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => `${m}${tag}`) : `${tag}${html}`;
  const url = URL.createObjectURL(new Blob([withBase], { type: 'text/html' }));
  // A tab opened before an await (popup blockers allow window.open only right after the click).
  if (win && !win.closed) win.location.href = url; else window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
