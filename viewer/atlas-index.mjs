// the aggregate index docs/atlas-index.md names and #90 tracks.

import { parseCommit, filesAt } from "../git-enough/read.mjs";

const dec = new TextDecoder();
const LISTING_PREFIX = "listing/";

// One atlas.snapshot entry's contribution: every listing/*.json file at its tip, decoded into a row.
function rowsFromSnapshot(entry) {
  const r = entry.repo;
  const tip = r.readRef(r.head());
  if (!tip) return [];
  const commitObj = r.objects.get(tip);
  const signer = commitObj && commitObj.type === "commit" ? parseCommit(commitObj.content).author : null;

  return filesAt(r.objects, tip)
    .filter((f) => f.path.startsWith(LISTING_PREFIX))
    .map((f) => {
      const blob = r.objects.get(f.oid);
      let item = {};
      try { item = blob ? JSON.parse(dec.decode(blob.content)) : {}; } catch { item = {}; }
      return {
        oid: f.oid,
        title: item.title ?? f.path.slice(LISTING_PREFIX.length),
        kind: item.kind ?? "unknown",
        source: entry.source || null,
        signer,
        tip,
      };
    });
}

// Fold every atlas.snapshot entry into one feed, deduped by oid.
export function mergeAtlasIndex(registry) {
  const byOid = new Map();
  for (const entry of registry.list()) {
    if (entry.kind !== "atlas.snapshot") continue;
    for (const row of rowsFromSnapshot(entry)) {
      const existing = byOid.get(row.oid);
      if (!existing) {
        byOid.set(row.oid, { oid: row.oid, title: row.title, kind: row.kind, signer: row.signer, tip: row.tip,
                              sources: row.source ? [row.source] : [] });
        continue;
      }
      if (row.source && !existing.sources.includes(row.source)) existing.sources.push(row.source);
    }
  }
  const rows = [...byOid.values()].sort((a, b) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0));
  const byKind = {};
  for (const row of rows) byKind[row.kind] = (byKind[row.kind] || 0) + 1;
  return { rows, total: rows.length, byKind };
}
