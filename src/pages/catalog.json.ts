// Static JSON twin of the playground: page signature + every block (signature, example) + templates.
// For scripts and agents that have no MCP: one fetch replaces reading the catalog source.
import { loadGallery } from '../renderer/gallery.ts';

export function GET() {
  const { page, groups, templates } = loadGallery(import.meta.env.BASE_URL);
  const blocks = groups.flatMap((g) =>
    g.entries.map((e) => ({ name: e.name, group: g.label, signature: e.signature, js: e.js, example: e.example.node, data: e.example.data })));
  return new Response(JSON.stringify({ page, blocks, templates }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
