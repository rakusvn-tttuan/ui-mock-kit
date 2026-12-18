// Compact, token-cheap description of the catalog for Claude:
//   DataTable{source, title?, cols:{key, label, format?:text|money|date|badge}[]} — Table of ...
// Generated from the Zod schemas, so it can never drift from validation.
import { z } from 'zod';
import { blocks, formField, type BlockName } from './blocks.ts';

type JsonSchema = {
  type?: string | string[]; enum?: unknown[]; const?: unknown; anyOf?: JsonSchema[]; oneOf?: JsonSchema[]; items?: JsonSchema; description?: string;
  properties?: Record<string, JsonSchema>; required?: string[];
};

export const PAGE_SIGNATURE = [
  'Page{title, summary?, eyebrow?, meta?:{label, value}[], toc?, data?:{<name>: "file.json" (tasks/mock) | row[]}, persist?:string[], sourceParams?:{<source>: {<param>: string|number|boolean}}, layout?:Layout, body:Block[]}',
  '  Layout = {main?:tabs|grid|single, cardsOpen?:first|all|none, dense?:boolean, toc?:boolean, theme?:boolean, header?:boolean, width?:normal|wide|full, stateBar?:boolean} → artifact frame (sticky nav, Mục lục,',
  '    expand/collapse all, theme toggle); tabs = one top-level Section with id per tab. Images: src = file name uploaded for the page.',
  '  persist = data sources whose rows added via Form / DataTable actions are saved to Postgres (falls back to memory without DATABASE_URL; a backend refusal {error} is shown, row not kept).',
  '  sourceParams = extra query params sent with every read of a persisted source (GET /api/rows?task&source&<param>=…); refresh (seconds) on Flow / DataTable / DataChart / StatCards re-reads it.',
  `  Field (Form, DataTable actions) = ${sig(z.toJSONSchema(formField, { io: 'input' }) as JsonSchema)}; multiselect sends its picks joined with ", " `
    + '(prefill splits on ","); optionsFrom = distinct values of that source column, after options; value {key} = column of the clicked row.',
  '  Any block may add hidden:true → kept in the spec, left out of the built / published page (drafts, internal notes).',
  '  Block = {c:<Name>, ...props}. Text supports `code`, **bold**, [label](#anchor | ?q | /path | ./rel | page:<id>#anchor | https://…), [[badge|tone]], \\n.',
  '  toc (page or block) → side table of contents; groups split when block type changes.',
  '  Tone = danger|warn|success|info|neutral (must→danger, should→warn, imo→neutral). Format = text|money|date|badge|code (code = monospace block, whitespace kept, JSON pretty-printed).',
].join('\n');

export function signature(name: BlockName): string {
  const json = z.toJSONSchema(blocks[name].props, { io: 'input' }) as JsonSchema;
  return `${name}${sig(json)} — ${blocks[name].doc}`;
}

export function catalogText(): string {
  return [PAGE_SIGNATURE, ...Object.keys(blocks).filter((n) => n !== 'Widget').map((n) => signature(n as BlockName))].join('\n');
}

function sig(s: JsonSchema): string {
  if (Array.isArray(s.type)) return s.type.map((type) => sig({ type })).join('|');
  // A type-like description (e.g. "Block[]", "string|string[]") is a hand-written alias.
  if (s.description && (/^[\w|[\]]+$/.test(s.description) || /^\[.*\](\[\])?$/.test(s.description))) return s.description;
  if (s.enum) return s.enum.join('|');
  if (s.const !== undefined) return String(s.const);
  if (s.anyOf) return s.anyOf.map(sig).join('|');
  if (s.oneOf) return s.oneOf.map(sig).join(' | ');
  if (s.type === 'array') {
    const item = s.items ? sig(s.items) : 'any';
    return item.includes(' | ') || (item.includes('|') && !/^[{(]/.test(item)) ? `(${item})[]` : `${item}[]`;
  }
  if (s.type === 'object' && s.properties) {
    const fields = Object.entries(s.properties).map(([k, v]) => {
      const opt = s.required?.includes(k) ? '' : '?';
      // a plain string prints bare, unless its description is a type-like alias (e.g. "blue|green|hex")
      const alias = !!v.description && /^[\w|]+$/.test(v.description) && v.description.includes('|');
      const type = v.type === 'string' && !v.enum && v.const === undefined && !alias ? '' : `:${sig(v)}`;
      return `${k}${opt}${type}`;
    });
    return `{${fields.join(', ')}}`;
  }
  return s.type === 'integer' ? 'number' : (s.type ?? 'any');
}
