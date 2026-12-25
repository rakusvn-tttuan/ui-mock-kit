// Project widgets (tier 3, board MK-WIDGETS): a project component that carries its own HTML / JS, stored per project
// like components (kind "widget") and added through MCP / API — no kit code change. It runs in an iframe sandboxed
// WITHOUT allow-same-origin (opaque origin: no cookie, token, DOM or storage of the page) under a CSP built from the
// capabilities it declares, and talks to the page only through a small postMessage contract (see WIDGET_BRIDGE):
//
//   host → widget   mk:init {props, theme}        mk:rows {source, rows}          mk:location {lat, lng, accuracy} | {error}
//   widget → host   mk:select {source, index}     mk:add {source, row} (write)    mk:locate (geolocation)
//                   mk:open {url} (popups)        mk:resize {height}
//                   mk:fullscreen {on}
//
// A page uses it like a component: `{"c": "travel.LiveMap", "stops": "stops"}` on a page with `"project": "travel"`.
// Validation expands the instance into the internal catalog block `Widget` (never written by hand). A widget that
// asks for network, location, writes or popups must be approved by a person (page CLI `widget-approve`) before
// pages show it; saving it again drops the approval.
import { z } from 'zod';
import { COMPONENT_NAME, instanceZod, propDefSchema, type ComponentDef } from './component.ts';

/** Max size of a widget's html (inline JS / CSS included). */
export const WIDGET_MAX_HTML = 512 * 1024;

/** One CSP source: https origin (optionally *.wildcard host, port, path prefix). */
export const NET_SOURCE = /^https:\/\/(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d{2,5})?(\/[\w.~%/-]*)?$/;

const PROP_KEY = /^[a-z][A-Za-z0-9]{0,31}$/;

export const capabilitiesSchema = z.object({
  /** Origins the widget may load scripts / styles / images / fonts from and connect to (CSP). Default: none. */
  net: z.array(z.string().regex(NET_SOURCE, 'https origin, e.g. https://unpkg.com or https://*.tile.openstreetmap.org')).max(20).optional(),
  /** mk:locate → the page asks the browser for the viewer's position and answers mk:location. */
  geolocation: z.boolean().optional(),
  /** Props (holding a source name) whose source the widget may add rows to with mk:add. */
  write: z.array(z.string().regex(PROP_KEY)).optional(),
  /** mk:open → the page opens an http(s) URL in a new tab. */
  popups: z.boolean().optional(),
}).strict();

export const widgetSchema = z.object({
  name: z.string().regex(COMPONENT_NAME, 'must be <project>.<PascalName>, e.g. travel.LiveMap'),
  doc: z.string().min(1),
  props: z.record(z.string().regex(PROP_KEY, 'prop names: camelCase letters / digits'), propDefSchema),
  /** Props whose value names a page data source: the page sends that source's rows (mk:rows). */
  sources: z.array(z.string().regex(PROP_KEY)).optional(),
  capabilities: capabilitiesSchema.optional(),
  /** Body of the widget document (markup, <style>, <script>); the page adds <head>, the CSP and the `mk` bridge. */
  html: z.string().min(1).max(WIDGET_MAX_HTML, `html: at most ${WIDGET_MAX_HTML / 1024} KB`),
  /** Frame height in px (the widget may change it with mk:resize). */
  height: z.number().int().min(80).max(2000).optional(),
  /** Props of a sample instance, validated on save (sources may name anything). */
  example: z.record(z.string(), z.unknown()),
  /** Set by a person (page CLI widget-approve), never by save_widget. */
  approved: z.object({ by: z.string().min(1), at: z.string() }).strict().optional(),
}).strict();

export type WidgetDef = z.infer<typeof widgetSchema>;
export type Widgets = Record<string, WidgetDef>;
export type Capabilities = z.infer<typeof capabilitiesSchema>;

/** Capabilities that reach outside the frame, or page data (a frame can always navigate itself to any URL — CSP has
 *  no working navigate-to — so a widget that sees rows could carry them out): any of them needs a person's approval. */
export function needsApproval(def: Pick<WidgetDef, 'capabilities' | 'sources'>): boolean {
  const c = def.capabilities ?? {};
  return !!(c.net?.length || c.geolocation || c.write?.length || c.popups || def.sources?.length);
}

export const isApproved = (def: WidgetDef) => !needsApproval(def) || !!def.approved;

/** Definition checks Zod can't express. */
export function widgetErrors(def: WidgetDef, project?: string): string[] {
  const errors: string[] = [];
  const prefix = COMPONENT_NAME.exec(def.name)?.[1];
  if (project && prefix !== project) errors.push(`name: "${def.name}" must start with "${project}."`);
  const stringProp = (k: string) => def.props[k]?.type === 'string';
  def.sources?.forEach((k, i) => stringProp(k) || errors.push(`sources[${i}]: "${k}" must be a string prop (it holds a source name)`));
  def.capabilities?.write?.forEach((k, i) => def.sources?.includes(k) || errors.push(`capabilities.write[${i}]: "${k}" must be listed in sources`));
  if (/<\/?(html|head|body)\b|<!doctype/i.test(def.html)) errors.push('html: only the body content (markup, <style>, <script>); the page adds the document shell');
  return errors;
}

/** Instance props validator (same rules as components). */
export const widgetInstanceZod = (def: WidgetDef) => instanceZod({ ...def, body: [{}] } as unknown as ComponentDef);

export const cspOf = (caps: Capabilities = {}): string => {
  const net = (caps.net ?? []).join(' ');
  const n = net ? ` ${net}` : '';
  return [
    "default-src 'none'",
    `script-src 'unsafe-inline'${n}`,
    `style-src 'unsafe-inline'${n}`,
    `img-src data: blob:${n}`,
    `font-src data:${n}`,
    `connect-src${n || " 'none'"}`,
    `media-src${n || " 'none'"}`,
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
};

/** Props of the internal `Widget` block an instance expands to. */
export type WidgetBlock = {
  name: string;
  html: string;
  csp: string;
  height: number;
  props: Record<string, unknown>;
  /** source names the page sends (values of the `sources` props). */
  bind: string[];
  /** source names the widget may add rows to. */
  write: string[];
  geolocation: boolean;
  popups: boolean;
};

export type WidgetExpansion = { ok: true; node: Record<string, unknown> } | { ok: false; errors: string[] };

/** Instance → `Widget` block (or a warning Callout while the widget waits for approval). */
export function expandWidget(node: Record<string, unknown>, def: WidgetDef): WidgetExpansion {
  const { c: _, hidden, skin, ...props } = node;
  const parsed = widgetInstanceZod(def).safeParse(props);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.map(String).join('.') || '(props)'}: ${i.message}`) };
  }
  const extra = { ...(hidden !== undefined ? { hidden } : {}), ...(skin !== undefined ? { skin } : {}) };
  if (!isApproved(def)) {
    return { ok: true, node: { c: 'Callout', tone: 'warn', title: `${def.name}: chờ duyệt`, text: 'Widget này xin quyền mạng / vị trí / ghi dữ liệu / mở link và chưa được người duyệt (npm run page -- widget-approve).', ...extra } };
  }
  const values = parsed.data as Record<string, unknown>;
  const sourceOf = (k: string) => (typeof values[k] === 'string' && values[k] ? [values[k] as string] : []);
  const caps = def.capabilities ?? {};
  const block: WidgetBlock = {
    name: def.name,
    html: def.html,
    csp: cspOf(caps),
    height: def.height ?? 420,
    props: values,
    bind: [...new Set((def.sources ?? []).flatMap(sourceOf))],
    write: [...new Set((caps.write ?? []).flatMap(sourceOf))],
    geolocation: !!caps.geolocation,
    popups: !!caps.popups,
  };
  return { ok: true, node: { c: 'Widget', ...block, ...extra } };
}

/** Compact signature for list_catalog: `travel.LiveMap{stops, day?} — doc [widget: net, geolocation]`. */
export function widgetSignature(def: WidgetDef): string {
  const fields = Object.entries(def.props).map(([k, p]) => `${k}${p.optional || p.default !== undefined ? '?' : ''}${p.type === 'string' ? '' : `:${p.type === 'enum' ? (p.values ?? []).join('|') : p.type}`}`);
  const c = def.capabilities ?? {};
  const caps = [c.net?.length ? 'net' : '', c.geolocation ? 'geolocation' : '', c.write?.length ? `write ${c.write.join('|')}` : '', c.popups ? 'popups' : ''].filter(Boolean);
  const state = isApproved(def) ? '' : ', CHỜ DUYỆT';
  return `${def.name}{${fields.join(', ')}} — ${def.doc} [widget${caps.length ? `: ${caps.join(', ')}` : ''}${state}]`;
}

/**
 * Script put in front of the widget's html: `window.mk` = the widget side of the contract.
 *   mk.props, mk.theme, mk.rows[source]; mk.on('init' | 'rows' | 'location', fn) — a late 'init' / 'rows' handler gets
 *   what already arrived;
 *   mk.select(source, index), mk.add(source, row), mk.locate(), mk.open(url), mk.resize(height), mk.fullscreen(on)
 */
export const WIDGET_BRIDGE = `(()=>{const h={},send=(m)=>parent.postMessage(m,'*');
const mk=window.mk={props:{},theme:{},rows:{},
on(t,f){(h[t]??=[]).push(f);if(t==='init'&&mk.ready)f(mk.props);if(t==='rows')for(const[source,rows]of Object.entries(mk.rows))f({source,rows});return mk},
select:(source,index)=>send({mk:'select',source,index}),add:(source,row)=>send({mk:'add',source,row}),
locate:()=>send({mk:'locate'}),open:(url)=>send({mk:'open',url}),resize:(height)=>send({mk:'resize',height}),fullscreen:(on)=>send({mk:'fullscreen',on:!!on})};
const fire=(t,a)=>(h[t]||[]).forEach((f)=>{try{f(a)}catch(e){console.error(e)}});
addEventListener('message',(e)=>{if(e.source!==parent)return;const m=e.data||{};
if(m.mk==='init'){mk.props=m.props||{};mk.theme=m.theme||{};for(const[k,v]of Object.entries(mk.theme.vars||{}))document.documentElement.style.setProperty(k,v);mk.ready=true;fire('init',mk.props)}
else if(m.mk==='rows'){mk.rows[m.source]=m.rows;fire('rows',{source:m.source,rows:m.rows})}
else if(m.mk==='location')fire('location',m)});
send({mk:'hello'})})();`;

/** Full document of the iframe (srcdoc). */
export function widgetDocument(w: Pick<WidgetBlock, 'html' | 'csp'>): string {
  const csp = w.csp.replace(/"/g, '&quot;');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
    + `<meta http-equiv="Content-Security-Policy" content="${csp}">`
    + `<style>html,body{margin:0;background:var(--c-bg,transparent);color:var(--c-text,inherit);font:14px/1.4 var(--font,system-ui,sans-serif)}</style>`
    + `<script>${WIDGET_BRIDGE}</script></head><body>${w.html}</body></html>`;
}
