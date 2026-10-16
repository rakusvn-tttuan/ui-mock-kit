// Minimal JSON Patch (RFC 6902 subset: add | replace | remove).
// Lets Claude edit a page by sending a few ops instead of the whole spec.

export type PatchOp = { op: 'add' | 'replace' | 'remove'; path: string; value?: unknown };

type Container = Record<string, unknown> | unknown[];

export function applyPatch<T>(doc: T, ops: PatchOp[]): T {
  const out = structuredClone(doc);
  for (const { op, path, value } of ops) {
    const keys = path.split('/').slice(1).map((k) => k.replace(/~1/g, '/').replace(/~0/g, '~'));
    const last = keys.pop();
    if (last === undefined) throw new Error(`${path}: cannot target the root`);

    const parent = keys.reduce<unknown>((node, k) => {
      const next = (node as Record<string, unknown>)?.[k];
      if (next === undefined) throw new Error(`${path}: "${k}" not found`);
      return next;
    }, out) as Container;

    if (Array.isArray(parent)) {
      const i = last === '-' ? parent.length : Number(last);
      const max = op === 'add' ? parent.length : parent.length - 1;
      if (!Number.isInteger(i) || i < 0 || i > max) throw new Error(`${path}: index out of range`);
      if (op === 'add') parent.splice(i, 0, value);
      else if (op === 'replace') parent[i] = value;
      else parent.splice(i, 1);
    } else {
      if (op !== 'add' && !(last in parent)) throw new Error(`${path}: "${last}" not found`);
      if (op === 'remove') delete parent[last];
      else parent[last] = value;
    }
  }
  return out;
}
