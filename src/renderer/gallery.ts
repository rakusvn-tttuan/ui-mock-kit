// Build-time data of the catalog playground (/catalog/) and of /catalog.json: every block with its
// compact signature, example and the controls generated from its schema.
import { z } from 'zod';
import { PAGE_SIGNATURE, blockGroups, blocks, examples, signature, type BlockName, type Example } from '../catalog/index.ts';
import { loadPages } from './load.ts';

type JsonSchema = {
  type?: string | string[]; enum?: unknown[]; items?: JsonSchema; description?: string;
  properties?: Record<string, JsonSchema>; required?: string[];
};

/** How one prop is edited: a checkbox, a select, an input, a set of checkboxes, or raw JSON for nested values. */
export type Control = {
  key: string;
  kind: 'boolean' | 'enum' | 'flags' | 'string' | 'number' | 'json';
  required: boolean;
  options?: string[];
  hint?: string;
};

export type GalleryEntry = {
  name: BlockName;
  doc: string;
  signature: string;
  /** always = the block needs JS; props = only with some props (Table tools); never = static HTML. */
  js: 'always' | 'props' | 'never';
  controls: Control[];
  example: Example;
};

export type Gallery = {
  page: string;
  groups: { label: string; entries: GalleryEntry[] }[];
  templates: { id: string; title: string; href: string }[];
};

function controlOf(key: string, s: JsonSchema, required: boolean): Control {
  const base = { key, required, hint: s.description };
  if (s.enum) return { ...base, kind: 'enum', options: s.enum.map(String) };
  if (s.type === 'array' && s.items?.enum) return { ...base, kind: 'flags', options: s.items.enum.map(String) };
  if (s.type === 'boolean') return { ...base, kind: 'boolean' };
  if (s.type === 'string') return { ...base, kind: 'string' };
  if (s.type === 'number' || s.type === 'integer') return { ...base, kind: 'number' };
  return { ...base, kind: 'json' };
}

export function entryOf(name: BlockName): GalleryEntry {
  const block = blocks[name] as { doc: string; props: z.ZodType; interactive?: unknown };
  const schema = z.toJSONSchema(block.props, { io: 'input' }) as JsonSchema;
  return {
    name,
    doc: block.doc,
    signature: signature(name),
    // Data-bound blocks live on app pages, which always hydrate.
    js: block.interactive === true || examples[name].data ? 'always' : block.interactive ? 'props' : 'never',
    controls: Object.entries(schema.properties ?? {}).map(([key, s]) => controlOf(key, s, schema.required?.includes(key) ?? false)),
    example: examples[name],
  };
}

export function loadGallery(base = '/'): Gallery {
  return {
    page: PAGE_SIGNATURE,
    groups: blockGroups.map((g) => ({ label: g.label, entries: g.blocks.map(entryOf) })),
    templates: loadPages('templates').map((t) => ({ id: t.id, title: t.page.title, href: `${base}templates/${t.id}/` })),
  };
}
