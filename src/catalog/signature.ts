// Compact, token-cheap description of the catalog for Claude:
//   DataTable{source, title?, cols:{key, label, format?:text|money|date|badge}[]} — Table of ...
// Generated from the Zod schemas, so it can never drift from validation.
import { z } from 'zod';
import { blocks, type BlockName } from './blocks.ts';

type JsonSchema = {
  type?: string | string[]; enum?: unknown[]; anyOf?: JsonSchema[]; items?: JsonSchema; description?: string;
  properties?: Record<string, JsonSchema>; required?: string[];
};

export const PAGE_SIGNATURE = [
  'Page{title, summary?, eyebrow?, meta?:{label, value}[], toc?, layout?:doc|tabs, data?:{<name>: "file.json" (tasks/mock) | row[]}, persist?:string[], body:Block[]}',
  '  persist = data sources whose rows added via Form are saved to Postgres (falls back to memory without DATABASE_URL).',
  '  Block = {c:<Name>, ...props}. Text supports `code`, **bold**, [label](#anchor), \\n.',
  '  toc (page or block) → side table of contents; groups split when block type changes.',
  '  layout tabs → body = Sections with id, one tab each (label = toc or title); sticky bar adds contents, open/close all Cards, theme. Use for long multi-part reports.',
  '  Tone = danger|warn|success|info|neutral (must→danger, should→warn, imo→neutral). Format = text|money|date|badge.',
].join('\n');

export function signature(name: BlockName): string {
  const json = z.toJSONSchema(blocks[name].props, { io: 'input' }) as JsonSchema;
  return `${name}${sig(json)} — ${blocks[name].doc}`;
}

export function catalogText(): string {
  return [PAGE_SIGNATURE, ...Object.keys(blocks).map((n) => signature(n as BlockName))].join('\n');
}

function sig(s: JsonSchema): string {
  if (Array.isArray(s.type)) return s.type.map((type) => sig({ type })).join('|');
  // A type-like description (e.g. "Block[]", "string|string[]") is a hand-written alias.
  if (s.description && (/^[\w|[\]]+$/.test(s.description) || /^\[.*\](\[\])?$/.test(s.description))) return s.description;
  if (s.enum) return s.enum.join('|');
  if (s.anyOf) return s.anyOf.map(sig).join('|');
  if (s.type === 'array') {
    const item = s.items ? sig(s.items) : 'any';
    return item.includes('|') && !/^[{(]/.test(item) ? `(${item})[]` : `${item}[]`;
  }
  if (s.type === 'object' && s.properties) {
    const fields = Object.entries(s.properties).map(([k, v]) => {
      const opt = s.required?.includes(k) ? '' : '?';
      const type = v.type === 'string' && !v.enum ? '' : `:${sig(v)}`;
      return `${k}${opt}${type}`;
    });
    return `{${fields.join(', ')}}`;
  }
  return s.type === 'integer' ? 'number' : (s.type ?? 'any');
}
