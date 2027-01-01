// THE FOUNDATIONAL / ON-DEMAND DISCIPLINE (anecdote#91 items 4–6).

import { hydrateFile } from "./materialize.mjs";

export const FOUNDATIONAL_SCHEMA = "atlas.foundational/v1";
export const FOUNDATIONAL_PATH = "foundational.json";

// The marker (item 4): parse an Atlas's own manifest.
export function readFoundational(text) {
  try {
    const m = JSON.parse(text);
    if (m?.schema !== FOUNDATIONAL_SCHEMA || !Array.isArray(m.files)) return [];
    return m.files.filter((f) => typeof f === "string" && f.length);
  } catch { return []; }
}

// The eager class (item 5): sync every foundational path against the current listing.
export async function syncFoundational(materialized, { label, foundational = [], listing = [],
  url, credential, treeOid, inflate, fetch, hydrate = hydrateFile } = {}) {
  const byPath = new Map(listing.map((f) => [f.path, f]));
  const hydrated = [], gaps = [];
  for (const path of foundational) {
    const current = byPath.get(path);
    if (!current) { gaps.push({ path, why: "named foundational by the Atlas, but not in its listing" }); continue; }
    let r = null;
    try { r = await hydrate(materialized, { url, credential, label, path, treeOid, current, inflate, fetch }); }
    catch (e) { gaps.push({ path, why: "fetch failed: " + e.message }); continue; }
    if (!r) { gaps.push({ path, why: "not served (fetch returned nothing)" }); continue; }
    hydrated.push({ path, oid: r.oid, fromCache: !!r.fromCache });
  }
  return { hydrated, gaps, complete: gaps.length === 0 };
}

// The lazy class (item 5): one path, first time something asks.
export async function hydrateOnDemand(materialized, opts = {}) {
  const { hydrate = hydrateFile, ...rest } = opts;
  try {
    const r = await hydrate(materialized, rest);
    if (r) return { held: true, ...r };
  } catch { /* graceful: offline is a normal state, not an error */ }
  return { held: false, path: opts.path, why: "not fetched yet — resolved next time there's connectivity and something asks" };
}

// The #90 wiring (item 6): for listing rows, what the device actually holds RIGHT NOW.
export async function heldStatus(materialized, label, rows = []) {
  const out = [];
  for (const row of rows) {
    const cached = await materialized.get(label, row.path);
    out.push({ ...row, held: cached ? (cached.oid === row.oid ? "held" : "stale") : "reachable" });
  }
  return out;
}
