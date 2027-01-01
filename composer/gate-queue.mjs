// the ATLAS-OPERATOR half of the gate: the pending queue, DECAY (the traffic-jam bound), and the tunable knobs.

import { admit, itemId, GATE_RESOLUTION } from "./gate.mjs";

export const DEFAULT_KNOBS = { quorum: 2, recencyWindowMs: 4 * 60 * 60 * 1000, decayWindowMs: 7 * 24 * 60 * 60 * 1000 };

// ---- queue maintenance (pure) --------------------------------------------------------------------------

// Add an item to the pending queue.
export async function enqueue(queue = [], item, { at } = {}) {
  const id = await itemId(item);
  if (queue.some((e) => e.id === id)) return queue;
  return [...queue, { id, item, resolutions: [], firstSeen: at || new Date().toISOString() }];
}

// Attach incoming resolutions to their entries, one per resolver.
export function ingest(queue = [], resolutions = []) {
  const byId = new Map(queue.map((e) => [e.id, { ...e, resolutions: e.resolutions.slice() }]));
  for (const r of resolutions) {
    if (!r || r.schema !== GATE_RESOLUTION) continue;
    const e = byId.get(r.item);
    if (!e) continue;                                          // no such pending item
    const by = r.sig?.by || null;
    const keep = e.resolutions.filter((x) => (x.sig?.by || null) !== by);
    keep.push(r);
    e.resolutions = keep;
  }
  return [...byId.values()];
}

// ---- the tick — the Atlas's periodic gate pass ---------------------------------------------------------

// Sort every entry into admitted / expired / pending, using gate.admit for the quorum fold.
export async function tick(queue = [], { now, ...knobs } = {}) {
  const k = { ...DEFAULT_KNOBS, ...knobs };
  if (now == null) throw new Error("gate-queue: tick needs `now`");
  const pending = [], admitted = [], expired = [];
  for (const e of queue) {
    const tally = await admit(e.item, e.resolutions, { now, ...k });
    if (tally.admitted) { admitted.push({ item: e.item, id: e.id, ...tally }); continue; }
    const age = Date.parse(now) - Date.parse(e.firstSeen);
    if (k.decayWindowMs != null && Number.isFinite(age) && age > k.decayWindowMs) { expired.push({ item: e.item, id: e.id, ageMs: age }); continue; }
    pending.push(e);
  }
  return { pending, admitted, expired };
}
