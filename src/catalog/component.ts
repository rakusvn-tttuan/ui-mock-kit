// Project components (issue #23, tier 2): a named piece of spec built from catalog blocks, defined as data
// (no code), stored per project and expanded into catalog blocks before validation / build — so rendering,
// `hidden` and the page builder see plain blocks only.
//
//   { "name": "cq.Decision", "doc": "…", "props": { "q": {"type":"string"}, "status": {"type":"enum","values":["done","wait"]} },
//     "body": [{ "c": "Card", "title": "{{q}}", "children": [{ "c": "Prose", "text": "{{a}}" }] }],
//     "example": { "q": "…", "status": "done" } }
//
// Template language inside `body` (pure data, evaluated here, never executed):
//   "{{x}}"            whole string → the value itself (number, array, object…); missing optional → key dropped
//   "… {{x.y}} …"      inside text → the value as text (arrays joined with ", ")
//   {"$each": "items", "as": "it", "do": X}     in an array: X once per item (it, $index, $number in scope). An array X is
//                                                spread (several elements per item); "item": true keeps it as ONE element —
//                                                a Table row: {"$each": "errors", "as": "e", "item": true, "do": ["{{e.code}}", "{{e.when}}"]}
//   {"$if": "x", "eq"?: v, "then": X, "else"?: Y} X when x is set (non-empty) / equals v, otherwise Y (or nothing)
//   {"$map": "status", "cases": {"done": "success"}, "default"?: "neutral"}   value lookup
//   {"$join": X, "sep"?: "\n"}                   X (an array, e.g. with $each) as one string — Mermaid code, lists in text
//   {"$slot": true}    in an array: the instance's children (definition with "slot": true, or "optional" = may be left out)
import { z } from 'zod';

/** Project key: lowercase, used as the component name prefix (`cq.Decision`). "_" = shared (templates only). */
export const PROJECT = /^[a-z][a-z0-9-]{0,31}$/;
export const SHARED_PROJECT = '_';
/** `<project>.<PascalName>`. */
export const COMPONENT_NAME = /^([a-z][a-z0-9-]{0,31})\.([A-Z][A-Za-z0-9]{0,47})$/;

export type PropDef = {
  type: 'string' | 'number' | 'boolean' | 'enum' | 'array' | 'object';
  doc?: string;
  optional?: boolean;
  default?: unknown;
  /** enum */
  values?: string[];
  /** array: item type */
  items?: PropDef;
  /** object: fields */
  props?: Record<string, PropDef>;
};

const PROP_KEY = /^[a-z][A-Za-z0-9]{0,31}$/;
const RESERVED = new Set(['c', 'hidden', 'skin', 'children']);

export const propDefSchema: z.ZodType<PropDef> = z.lazy(() => z.object({
  type: z.enum(['string', 'number', 'boolean', 'enum', 'array', 'object']),
  doc: z.string().optional(),
  optional: z.boolean().optional(),
  default: z.unknown().optional(),
  values: z.array(z.string()).min(1).optional(),
  items: propDefSchema.optional(),
  props: z.record(z.string().regex(PROP_KEY), propDefSchema).optional(),
}).strict());

export const componentSchema = z.object({
  name: z.string().regex(COMPONENT_NAME, 'must be <project>.<PascalName>, e.g. cq.Decision'),
  doc: z.string().min(1),
  props: z.record(z.string().regex(PROP_KEY, 'prop names: camelCase letters / digits'), propDefSchema),
  /** The instance may carry children (Block[]), placed where the body has {"$slot": true}; "optional" = may omit them. */
  slot: z.union([z.boolean(), z.literal('optional')]).optional(),
  body: z.array(z.unknown()).min(1).max(50),
  /** Props of a sample instance: expanded and validated on save, shown by get_component. */
  example: z.record(z.string(), z.unknown()),
}).strict();

export type ComponentDef = z.infer<typeof componentSchema>;
export type Components = Record<string, ComponentDef>;

export const projectOf = (name: string): string | undefined => COMPONENT_NAME.exec(name)?.[1];
export const isComponentName = (c: unknown): c is string => typeof c === 'string' && COMPONENT_NAME.test(c);

/** Definition-level errors zod cannot express (enum needs values, prop names reserved…), path-style. */
export function definitionErrors(def: ComponentDef, project?: string): string[] {
  const errors: string[] = [];
  if (project && projectOf(def.name) !== project) errors.push(`name: must start with "${project}." (the project it is saved in)`);
  const walk = (props: Record<string, PropDef>, base: string) => {
    for (const [key, p] of Object.entries(props)) {
      const at = `${base}.${key}`;
      if (base === 'props' && RESERVED.has(key)) errors.push(`${at}: "${key}" is reserved (c, hidden, skin, children)`);
      if (p.type === 'enum' && !p.values) errors.push(`${at}.values: enum needs values`);
      if (p.type === 'array' && !p.items) errors.push(`${at}.items: array needs an item type`);
      if (p.type === 'object' && !p.props) errors.push(`${at}.props: object needs props`);
      if (p.items) walk({ item: p.items }, `${at}`);
      if (p.props) walk(p.props, `${at}.props`);
      if (p.default !== undefined && p.type !== 'object' && p.type !== 'array' && !propZod({ ...p, default: undefined }).safeParse(p.default).success) {
        errors.push(`${at}.default: does not match type ${p.type}`);
      }
    }
  };
  walk(def.props, 'props');
  return errors;
}

/** Zod validator of one prop. */
export function propZod(p: PropDef): z.ZodType {
  let t: z.ZodType;
  switch (p.type) {
    case 'string': t = z.string(); break;
    case 'number': t = z.number(); break;
    case 'boolean': t = z.boolean(); break;
    case 'enum': t = z.enum((p.values ?? ['']) as [string, ...string[]]); break;
    case 'array': t = z.array(p.items ? propZod(p.items) : z.unknown()); break;
    case 'object': t = z.object(Object.fromEntries(Object.entries(p.props ?? {}).map(([k, v]) => [k, propZod(v)]))).strict(); break;
  }
  if (p.doc) t = t.describe(p.doc);
  if (p.default !== undefined) return t.default(p.default as never);
  return p.optional ? t.optional() : t;
}

/** Validator of an instance's props (`c`, `hidden`, `skin` excluded). */
export function instanceZod(def: ComponentDef) {
  const shape: Record<string, z.ZodType> = Object.fromEntries(Object.entries(def.props).map(([k, p]) => [k, propZod(p)]));
  if (def.slot) {
    const kids = z.array(z.unknown()).min(1).describe('Block[]');
    shape.children = def.slot === 'optional' ? kids.optional() : kids;
  }
  return z.object(shape).strict();
}

// ── template evaluation ───────────────────────────────────────────────────

type Scope = Record<string, unknown>;
const WHOLE = /^\{\{\s*([\w$]+(?:\.[\w$]+)*)\s*\}\}$/;
const PART = /\{\{\s*([\w$]+(?:\.[\w$]+)*)\s*\}\}/g;

function lookup(scope: Scope, path: string): unknown {
  let v: unknown = scope;
  for (const key of path.split('.')) {
    if (v === null || typeof v !== 'object') return undefined;
    v = (v as Scope)[key];
  }
  return v;
}

const asText = (v: unknown): string => (v === undefined || v === null ? '' : Array.isArray(v) ? v.map(asText).join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v));
const isSet = (v: unknown) => !(v === undefined || v === null || v === false || v === '' || (Array.isArray(v) && v.length === 0));
const isObj = (v: unknown): v is Scope => !!v && typeof v === 'object' && !Array.isArray(v);

/** Evaluates a template value; undefined = drop it. Throws on malformed directives (definition bugs). */
export function renderTemplate(tpl: unknown, scope: Scope): unknown {
  if (typeof tpl === 'string') {
    const whole = WHOLE.exec(tpl);
    if (whole) return lookup(scope, whole[1]);
    return tpl.includes('{{') ? tpl.replace(PART, (_, path: string) => asText(lookup(scope, path))) : tpl;
  }
  if (Array.isArray(tpl)) return tpl.flatMap((el) => renderItem(el, scope));
  if (isObj(tpl)) {
    if ('$each' in tpl) return renderItem(tpl, scope);
    if ('$if' in tpl) return renderIf(tpl, scope);
    if ('$map' in tpl) {
      const v = lookup(scope, String(tpl.$map));
      const cases = isObj(tpl.cases) ? tpl.cases : {};
      const hit = v !== undefined && Object.hasOwn(cases, String(v)) ? cases[String(v)] : tpl.default;
      return hit === undefined ? undefined : renderTemplate(hit, scope);
    }
    if ('$join' in tpl) {
      const r = renderTemplate(tpl.$join, scope);
      return (Array.isArray(r) ? r : [r]).filter((v) => v !== undefined).map(asText).join(typeof tpl.sep === 'string' ? tpl.sep : '');
    }
    if ('$slot' in tpl) throw new Error('{"$slot": true} must be an element of an array (e.g. children)');
    const out: Scope = {};
    for (const [k, v] of Object.entries(tpl)) {
      const r = renderTemplate(v, scope);
      if (r !== undefined) out[k] = r;
    }
    return out;
  }
  return tpl;
}

function ifBranch(tpl: Scope, scope: Scope): unknown {
  const v = lookup(scope, String(tpl.$if));
  return ('eq' in tpl ? v === tpl.eq : isSet(v)) ? tpl.then : tpl.else;
}

function renderIf(tpl: Scope, scope: Scope): unknown {
  const branch = ifBranch(tpl, scope);
  return branch === undefined ? undefined : renderTemplate(branch, scope);
}

/** One array element → zero or more elements. */
function renderItem(el: unknown, scope: Scope): unknown[] {
  if (isObj(el) && '$each' in el) {
    const list = lookup(scope, String(el.$each));
    if (list === undefined) return [];
    if (!Array.isArray(list)) throw new Error(`$each "${String(el.$each)}" is not an array`);
    const as = typeof el.as === 'string' ? el.as : 'item';
    return list.flatMap((item, i) => {
      const r = renderTemplate(el.do, { ...scope, [as]: item, $index: i, $number: i + 1 });
      return r === undefined ? [] : Array.isArray(el.do) && el.item !== true ? (r as unknown[]) : [r];
    });
  }
  if (isObj(el) && '$slot' in el) return Array.isArray(scope.children) ? scope.children : [];
  if (isObj(el) && '$if' in el) {
    const branch = ifBranch(el, scope);
    const r = branch === undefined ? undefined : renderTemplate(branch, scope);
    return r === undefined ? [] : Array.isArray(branch) ? (r as unknown[]) : [r];
  }
  const r = renderTemplate(el, scope);
  return r === undefined ? [] : [r];
}

export type Expanded = { ok: true; nodes: Record<string, unknown>[] } | { ok: false; errors: string[] };

/**
 * One instance → the blocks of its body (one level: nested component instances in the result are expanded by
 * the caller). Instance props are validated first; errors are relative to the instance ("q: Required").
 * `hidden` / `skin` on the instance are carried to every top-level block of the result.
 */
export function expandInstance(node: Record<string, unknown>, def: ComponentDef): Expanded {
  const { c: _, hidden, skin, ...props } = node;
  const parsed = instanceZod(def).safeParse(props);
  if (!parsed.success) {
    return { ok: false, errors: parsed.error.issues.map((i) => `${i.path.reduce<string>((p, k) => (typeof k === 'number' ? `${p}[${k}]` : `${p}.${String(k)}`), '').replace(/^\./, '') || '(props)'}: ${i.message}`) };
  }
  let out: unknown;
  try {
    out = renderTemplate(def.body, parsed.data as Scope);
  } catch (e) {
    return { ok: false, errors: [`${def.name} body: ${(e as Error).message}`] };
  }
  const nodes = (out as unknown[]).filter(isObj).map((n) => ({
    ...n,
    ...(hidden !== undefined ? { hidden } : {}),
    ...(skin !== undefined && n.skin === undefined ? { skin } : {}),
  }));
  if (!nodes.length) return { ok: false, errors: [`${def.name}: body expanded to no block`] };
  return { ok: true, nodes };
}

/** Compact signature for list_catalog: `cq.Decision{q, a?, status:done|wait} — doc`. */
export function componentSignature(def: ComponentDef): string {
  const sig = (p: PropDef): string => {
    if (p.type === 'enum') return (p.values ?? []).join('|');
    if (p.type === 'array') return `${p.items ? sig(p.items) : 'any'}[]`;
    if (p.type === 'object') return `{${fields(p.props ?? {})}}`;
    return p.type;
  };
  const fields = (props: Record<string, PropDef>) => Object.entries(props)
    .map(([k, p]) => `${k}${p.optional || p.default !== undefined ? '?' : ''}${p.type === 'string' ? '' : `:${sig(p)}`}`).join(', ');
  const all = fields(def.props) + (def.slot ? `${Object.keys(def.props).length ? ', ' : ''}children${def.slot === 'optional' ? '?' : ''}:Block[]` : '');
  return `${def.name}{${all}} — ${def.doc}`;
}
