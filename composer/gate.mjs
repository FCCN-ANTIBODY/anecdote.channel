// THE ATLAS GATE: distributed, proof-of-work admission for a PUBLIC space.

import { attest, verifyAttestation, canonicalize } from "./sign.mjs";
import { defaultHash } from "./anecdote.mjs";
import { verifyClaim, verifyWitness, CLAIM, WITNESS } from "./presence.mjs";
import { verifyMembership, MEMBERSHIP } from "./enroll.mjs";
import { intentOf, verdict as routeVerdict } from "./route.mjs";

export const GATE_ITEM = "anecdote.gate-item/v1";
export const GATE_RESOLUTION = "anecdote.gate-resolution/v1";
const te = new TextEncoder();

// ---- an item seeking entry ------------------------------------------------------------------------------

// The submitter signs what they want carried: the target Atlas, the kind, and the text the reducer reads.
export function buildItem({ target, kind = "anecdote", text, at } = {}) {
  if (!target || typeof target !== "string") throw new Error("gate: an item names its target Atlas");
  if (!text || typeof text !== "string") throw new Error("gate: an item carries the text the reducer reads");
  return { schema: GATE_ITEM, target, kind, text, at: at || new Date().toISOString() };
}
export async function lodgeItem(fields, identity) { return attest(buildItem(fields), identity); }

// A stable id over the entry-relevant facts (not the signature), so every resolver clears the same item.
export async function itemId(item) {
  return "gate-item:" + (await defaultHash(te.encode(canonicalize({ target: item.target, kind: item.kind, text: item.text }))));
}

// ---- the primitive verdict — the reducer at the threshold ----------------------------------------------

// What the reducer decides: reduce the item's text to its intent, collide it with the Atlas's excluded topics.
export function gateVerdict(item, dest, { reduce = intentOf } = {}) {
  const intent = reduce(item.text || "");
  const v = routeVerdict(intent, { kind: "atlas", excludes: dest.excludes || [] });
  return { admit: v.eligible, topic: v.topic, reason: v.reason, label: intent.label };
}

// ---- resolve one item — the gesture-signed unit of proof-of-work ---------------------------------------

// A constituent's device runs gateVerdict and signs the result, binding their CONSTITUENCY + RECENCY proof.
export async function resolveItem(item, dest, resolverIdentity, { proof, reduce = intentOf, sign = attest, at } = {}) {
  if (!item || item.schema !== GATE_ITEM) throw new Error("gate: resolve needs a gate item");
  if (!proof) throw new Error("gate: a resolution carries the resolver's constituency+recency proof");
  const v = gateVerdict(item, dest, { reduce });
  const obj = { schema: GATE_RESOLUTION, item: await itemId(item), target: item.target,
                admit: v.admit, topic: v.topic ?? null, reason: v.reason, proof, at: at || new Date().toISOString() };
  return sign(obj, resolverIdentity);
}

// ---- verify one resolution — bound, fresh, in-boundary --------------------------------------------------

// Read the resolver's proof into a standing fact, bound to the resolver.
async function readProof(proof, resolver, { friends = [], now } = {}) {
  if (!proof || typeof proof !== "object") return { fact: null, reason: "no proof" };
  if (proof.schema === WITNESS) {
    const v = await verifyWitness(proof, { friends });
    if (!v.ok) return { fact: null, reason: "witness did not verify" };
    if (v.claimant !== resolver) return { fact: null, reason: "presence is not the resolver's" };
    return { fact: { constituency: v.constituency, at: proof.claim?.at ?? null, witnessed: true } };
  }
  if (proof.schema === CLAIM) {
    const v = await verifyClaim(proof);
    if (!v.ok) return { fact: null, reason: "claim did not verify" };
    if (v.by !== resolver) return { fact: null, reason: "presence is not the resolver's" };
    return { fact: { constituency: v.constituency, at: v.at, witnessed: false } };
  }
  if (proof.schema === MEMBERSHIP) {
    const v = await verifyMembership(proof, { now });
    if (!v.ok) return { fact: null, reason: "membership did not verify" };
    if (v.member !== resolver) return { fact: null, reason: "membership is not the resolver's" };
    return { fact: { constituency: v.constituency, at: proof.at ?? null, membership: true } };
  }
  return { fact: null, reason: "unknown proof kind" };
}

// Validate a resolution end to end.
export async function verifyResolution(resolution, { atlasConstituency, recencyWindowMs, now, friends = [] } = {}) {
  if (!resolution || resolution.schema !== GATE_RESOLUTION) return { ok: false, resolver: null, admit: null, item: null, errors: ["not a gate resolution"] };
  const a = await verifyAttestation(resolution, {});
  if (!a.ok) return { ok: false, resolver: a.by, admit: null, item: resolution.item, errors: ["resolution signature: " + a.errors.join("; ")] };
  const resolver = a.by;
  const p = await readProof(resolution.proof, resolver, { friends, now });
  if (!p.fact) return { ok: false, resolver, admit: null, item: resolution.item, errors: ["proof: " + p.reason] };
  const errors = [];
  if (atlasConstituency && p.fact.constituency !== atlasConstituency) errors.push(`resolver is in ${p.fact.constituency}, not the Atlas's ${atlasConstituency}`);
  let ageMs = null;
  if (recencyWindowMs != null && now != null && p.fact.at != null) {
    ageMs = Date.parse(now) - Date.parse(p.fact.at);
    if (!(Number.isFinite(ageMs) && ageMs <= recencyWindowMs)) errors.push("resolver's presence is not recent enough for this Atlas");
  }
  return { ok: errors.length === 0, resolver, admit: resolution.admit === true, item: resolution.item, constituency: p.fact.constituency, ageMs, errors };
}

// ---- the fold — quorum of valid, distinct, in-boundary constituents ------------------------------------

// Admit an item on a QUORUM of valid resolutions that AGREE it may enter.
export async function admit(item, resolutions, { quorum = 2, ...opts } = {}) {
  const id = await itemId(item);
  const forVoters = new Set(), against = new Set(), invalid = [];
  for (const r of resolutions || []) {
    if (r?.item !== id) { invalid.push({ reason: "resolution is for a different item" }); continue; }
    const v = await verifyResolution(r, opts);
    if (!v.ok) { invalid.push({ resolver: v.resolver, reason: v.errors.join("; ") }); continue; }
    (v.admit ? forVoters : against).add(v.resolver);
  }
  return { admitted: forVoters.size >= quorum, forCount: forVoters.size, againstCount: against.size, voters: [...forVoters], invalid };
}
