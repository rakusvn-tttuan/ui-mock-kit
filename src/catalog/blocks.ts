// The catalog: the ONLY vocabulary Claude may use in a page spec.
// Pure Zod — importable from Astro, Svelte and the MCP server (Node) alike.
// Adding a block = add an entry here + a component in src/blocks + a line in src/renderer/registry.ts.
import { z } from 'zod';

const format = z.enum(['text', 'money', 'date', 'badge']);
const col = z.object({ key: z.string(), label: z.string(), format: format.optional() });

export const blocks = {
  Grid: {
    doc: 'Layout row/columns containing other blocks',
    props: z.object({
      cols: z.number().int().min(1).max(4).optional(),
      children: z.array(z.unknown()).min(1).describe('Block[]'),
    }),
  },
  StatCards: {
    doc: 'KPI cards; value is static, or computed live from a source (count | sum of field)',
    props: z.object({
      items: z.array(z.object({
        label: z.string(),
        value: z.union([z.string(), z.number()]).optional(),
        source: z.string().optional(),
        agg: z.enum(['count', 'sum']).optional(),
        field: z.string().optional(),
        format: format.optional(),
      })).min(1).max(6),
    }),
  },
  FilterBar: {
    doc: 'Search box + select filters bound to a source (options derived from data)',
    props: z.object({
      source: z.string(),
      search: z.string().optional().describe('placeholder; omit to hide search'),
      filters: z.array(z.object({ field: z.string(), label: z.string() })).optional(),
    }),
  },
  DataTable: {
    doc: 'Table of a source rows (filtered); click a row to select it',
    props: z.object({ source: z.string(), title: z.string().optional(), cols: z.array(col).min(1) }),
  },
  DetailPanel: {
    doc: 'Shows fields of the selected row of a source',
    props: z.object({ source: z.string(), title: z.string().optional(), fields: z.array(col).min(1) }),
  },
  Form: {
    doc: 'Form; on submit adds a row to `source` (if given) and shows a toast',
    props: z.object({
      title: z.string().optional(),
      source: z.string().optional(),
      submit: z.string(),
      fields: z.array(z.object({
        name: z.string(),
        label: z.string(),
        type: z.enum(['text', 'email', 'number', 'date', 'select', 'textarea']).optional(),
        options: z.array(z.string()).optional(),
      })).min(1),
    }),
  },
  Callout: {
    doc: 'Highlighted message',
    props: z.object({ tone: z.enum(['info', 'success', 'warn', 'danger']).optional(), text: z.string() }),
  },
} as const;

export type BlockName = keyof typeof blocks;
export type PropsOf<N extends BlockName> = z.infer<(typeof blocks)[N]['props']>;
export type Col = z.infer<typeof col>;

export const blockNames = Object.keys(blocks) as BlockName[];
