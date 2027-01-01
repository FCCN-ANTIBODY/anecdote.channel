// THE SELF-CONSTITUENCY ASSERTION, client side (docs/presence.md, atlas.anecdote.channel/notes/boundary-canon.md).

import { verifyAttestation } from "./sign.mjs";
import { verifyBoundary, contains } from "./bisect.mjs";

export const DUMP = "anecdote.atlas-dump/v1";

// Verify one atlas dump end to end: the LEDGER signature.
export async function verifyDump(dump, { roots = [] } = {}) {
  if (!dump || dump.schema !== DUMP) return { ok: false, errors: ["not an atlas dump"] };
  const led = await verifyAttestation(dump, {});
  if (!led.ok) return { ok: false, errors: ["dump ledger signature: " + led.errors.join("; ")] };
  const members = [], proposals = [], dropped = [];
  for (const m of dump.members || []) {
    const v = await verifyBoundary(m.artifact, {});
    if (!v.ok) { dropped.push({ id: m.id, errors: v.errors }); continue; }
    members.push({ id: v.id, constituency: v.constituency, artifact: m.artifact, tellSigner: v.by, anchored: m.anchored ?? null });
  }
  for (const p of dump.proposals || []) {
    const v = await verifyBoundary(p.artifact, {});
    if (!v.ok) { dropped.push({ id: p.id, errors: v.errors }); continue; }
    proposals.push({ id: v.id, constituency: v.constituency, artifact: p.artifact, by: v.by, proposes: p.artifact.proposes || null });
  }
  return { ok: true, atlas: dump.atlas, by: led.by, atlasTrusted: roots.includes(led.by), at: dump.at, members, proposals, dropped, errors: [] };
}

// Hold several dumps as one working picture (the bundle).
export async function holdDumps(dumps, { roots = [] } = {}) {
  const boundaries = new Map(), proposals = new Map(), atlases = [];
  for (const dump of dumps || []) {
    const v = await verifyDump(dump, { roots });
    if (!v.ok) { atlases.push({ atlas: dump && dump.atlas, ok: false, errors: v.errors }); continue; }
    atlases.push({ atlas: v.atlas, by: v.by, trusted: v.atlasTrusted, ok: true, members: v.members.length, dropped: v.dropped.length });
    for (const m of v.members) {
      const e = boundaries.get(m.id) || { id: m.id, artifact: m.artifact, constituency: m.constituency, tellSigner: m.tellSigner, anchored: m.anchored, atlases: new Set(), trustedCarrier: false };
      e.atlases.add(v.atlas); if (v.atlasTrusted) e.trustedCarrier = true;
      boundaries.set(m.id, e);
    }
    for (const p of v.proposals) {
      const e = proposals.get(p.id) || { id: p.id, artifact: p.artifact, constituency: p.constituency, by: p.by, proposes: p.proposes, atlases: new Set(), trustedCarrier: false };
      e.atlases.add(v.atlas); if (v.atlasTrusted) e.trustedCarrier = true;
      proposals.set(p.id, e);
    }
  }
  const listOut = (m) => ({ ...m, atlases: [...m.atlases] });
  return { atlases, boundaries: [...boundaries.values()].map(listOut), proposals: [...proposals.values()].map(listOut) };
}

// THE ASSERTION. Bisect `point` ([lon, lat]) against every held claim AND every held proposal.
export function whereAmI(point, held) {
  const inside = (x) => contains(x.artifact, point);
  const placements = (held.boundaries || []).filter(inside).map((b) => ({
    constituency: b.constituency, boundary: b.id, atlases: b.atlases, tellSigner: b.tellSigner,
    trustedCarrier: b.trustedCarrier, anchored: b.anchored,
    bisect: { method: "bisect", boundary: b.id },        // graduation-ready: presence.makeClaim eats this
  })).sort((a, b) => (a.constituency < b.constituency ? -1 : a.constituency > b.constituency ? 1 : a.boundary < b.boundary ? -1 : 1));
  const proposalPlacements = (held.proposals || []).filter(inside).map((p) => ({
    constituency: p.constituency, boundary: p.id, proposes: p.proposes, atlases: p.atlases, trustedCarrier: p.trustedCarrier,
  })).sort((a, b) => (a.boundary < b.boundary ? -1 : 1));

  // Ambiguity, computed from artifacts (never sliver geometry).
  const ref = new Map();  // referent -> { claimIn, proposalIn }
  for (const b of held.boundaries || []) { const e = ref.get(b.constituency) || {}; if (inside(b)) e.claimIn = true; else if (e.claimIn === undefined) e.claimIn = false; ref.set(b.constituency, e); }
  for (const p of held.proposals || []) { const r = (p.proposes && p.proposes.for) || p.constituency; const e = ref.get(r) || {}; if (inside(p)) e.proposalIn = true; else if (e.proposalIn === undefined) e.proposalIn = false; ref.set(r, e); }
  const contested = [...ref].filter(([, e]) => e.claimIn !== undefined && e.proposalIn !== undefined && e.claimIn !== e.proposalIn).map(([r]) => r).sort();

  return {
    placements, proposalPlacements,
    ambiguity: { containing: placements.length, proposalsContaining: proposalPlacements.length, contested },
  };
}

// thin transport (browser/network): fetch a bundle of dumps. Pure core above takes objects; this only gathers bytes.
export async function fetchDumps(urls, { fetch: f = globalThis.fetch } = {}) {
  const out = [];
  for (const url of urls || []) { try { const r = await f(url); if (r && r.ok) out.push(await r.json()); } catch { /* a dead mirror holds nothing; another source may carry it */ } }
  return out;
}

// ---- probe-line capability ------------------------------------------------------------------------------
export function constituencyOps() {
  return {
    "constituency.where": async (input, api) => {
      const held = await holdDumps((input && input.dumps) || [], { roots: (input && input.roots) || [] });
      api.emit(whereAmI((input && input.point) || [0, 0], held));
    },
  };
}
