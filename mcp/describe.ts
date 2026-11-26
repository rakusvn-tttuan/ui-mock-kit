// Text answers about the catalog, shared by the MCP server and the `kit` CLI (scripts/kit.ts).
// Kept terse on purpose: these strings are what Claude reads before writing a spec.
import { z } from 'zod';
import { blockNames, blocks, catalogText, examples, signature, type BlockName } from '../src/catalog/index.ts';

export { blockNames, catalogText };
export type { BlockName };

export const isBlock = (name: string): name is BlockName => (blockNames as string[]).includes(name);

/** Signature + a working example (with its data when the block is data-bound); the full JSON schema only on request. */
export function describeBlock(name: BlockName, withSchema = false): string {
  const ex = examples[name];
  return [
    signature(name),
    `example: ${JSON.stringify(ex.node)}`,
    // One row per source is enough to show the shape.
    ...(ex.data ? [`page data (first row of each source): ${JSON.stringify(Object.fromEntries(Object.entries(ex.data).map(([k, rows]) => [k, rows.slice(0, 1)])))}`] : []),
    ...(ex.with ? [`used with: ${JSON.stringify(ex.with)}`] : []),
    `preview: /catalog/#${name}`,
    ...(withSchema ? [`schema: ${JSON.stringify(z.toJSONSchema(blocks[name].props, { io: 'input' }))}`] : []),
  ].join('\n');
}
