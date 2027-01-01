// run a workflow step against the virtual repo (docs/actions-enough.md, phase 1).

import { virtualFs, path as vpath } from "./node-compat.mjs";

// action: async (io) => void where io = { fs, path, env, argv }. files: { "path": string|bytes } seeds the tree.
export async function runAction(action, { files = {}, env = {}, argv = [] } = {}) {
  const fs = virtualFs(files);
  const io = { fs, path: vpath, env: { ...env }, argv: [...argv] };
  await action(io);
  return { outputs: fs.snapshot(), fs };
}

// Byte-diff two path->bytes snapshots: which paths only one side has, and which differ. Empty arrays === same.
export function diffTrees(a, b) {
  const same = (x, y) => x && y && x.length === y.length && x.every((v, i) => v === y[i]);
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const onlyA = [], onlyB = [], changed = [];
  for (const k of keys) {
    if (!(k in b)) onlyA.push(k);
    else if (!(k in a)) onlyB.push(k);
    else if (!same(a[k], b[k])) changed.push(k);
  }
  return { onlyA: onlyA.sort(), onlyB: onlyB.sort(), changed: changed.sort() };
}
