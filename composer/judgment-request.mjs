// THE AUTHORIZATION ENVELOPE: proving a judgement request is legitimate.

import { attest, verifyAttestation } from "./sign.mjs";
import { verifyClaim, verifyWitness, CLAIM, WITNESS } from "./presence.mjs";
import { verifyMembership, MEMBERSHIP } from "./enroll.mjs";

export const REQUEST = "anecdote.judgment-request/v1";

// ---- lodge: build + sign the envelope, as the asker -----------------------------------------------------

// Assemble the unsigned envelope.
export function buildRequest({ constitution_a, constitution_b, subject = "", guidance = "", context = null, proofs = [] } = {}) {
  if (!constitution_a || typeof constitution_a !== "string") throw new Error("judgment-request: names constitution_a");
  if (!constitution_b || typeof constitution_b !== "string") throw new Error("judgment-request: names constitution_b");
  if (!Array.isArray(proofs)) throw new Error("judgment-request: proofs is an array of attestations");
  return { schema: REQUEST, request: { constitution_a, constitution_b, subject, guidance, context }, proofs };
}

// Build + sign in one step, as the asker. The signature is the "who is asking"; the proofs are the "why they may."
export async function lodge(fields, identity) {
  return attest(buildRequest(fields), identity);
}

// ---- establish: verify the envelope + bind each proof to the asker -------------------------------------

// Read one proof into a fact, or explain why not.
async function readProof(proof, asker, { friends = [], now } = {}) {
  if (!proof || typeof proof !== "object") return { fact: null, reason: "not an attestation" };
  if (proof.schema === WITNESS) {
    const v = await verifyWitness(proof, { friends });
    if (!v.ok) return { fact: null, reason: "witness did not verify: " + v.errors.join("; ") };
    if (v.claimant !== asker) return { fact: null, reason: `presence places ${v.claimant}, not the asker`, unbound: true };
    return { fact: { kind: "presence", constituency: v.constituency, witnessed: true, copresent: v.copresent, fresh: v.fresh, witnessTrusted: v.witnessTrusted } };
  }
  if (proof.schema === CLAIM) {
    const v = await verifyClaim(proof);
    if (!v.ok) return { fact: null, reason: "claim did not verify: " + v.errors.join("; ") };
    if (v.by !== asker) return { fact: null, reason: `presence places ${v.by}, not the asker`, unbound: true };
    return { fact: { kind: "presence", constituency: v.constituency, witnessed: false } };
  }
  if (proof.schema === MEMBERSHIP) {
    const v = await verifyMembership(proof, { now });
    if (!v.ok) return { fact: null, reason: "membership did not verify: " + (v.errors || []).join("; ") };
    if (v.member !== asker) return { fact: null, reason: `membership belongs to ${v.member}, not the asker`, unbound: true };
    return { fact: { kind: "membership", atlas: v.atlas, constituency: v.constituency, fresh: v.fresh } };
  }
  return { fact: null, reason: "unknown proof kind" };
}

// Verify the envelope and establish the asker's standing. Returns { ok, asker, facts, unbound, invalid, errors }.
export async function establish(envelope, { friends = [], now } = {}) {
  if (!envelope || envelope.schema !== REQUEST) return { ok: false, asker: null, facts: [], unbound: [], invalid: [], errors: ["not a judgment request"] };
  const v = await verifyAttestation(envelope, {});
  if (!v.ok) return { ok: false, asker: v.by, facts: [], unbound: [], invalid: [], errors: ["envelope signature: " + v.errors.join("; ")] };
  const asker = v.by;
  const facts = [], unbound = [], invalid = [];
  for (const proof of envelope.proofs || []) {
    const r = await readProof(proof, asker, { friends, now });
    if (r.fact) facts.push(r.fact);
    else if (r.unbound) unbound.push({ reason: r.reason });
    else invalid.push({ reason: r.reason });
  }
  return { ok: true, asker, facts, unbound, invalid, errors: [] };
}

// ---- policy: does the established standing authorize this request? --------------------------------------

// The lowest bar: a valid signature and nothing more (any signer may ask). Explicit, so "open" is a choice.
export const REQUIRE_SIGNED = () => ({ ok: true, reasons: [] });

// A requirement over facts: the asker must have proven presence in a constituency and/or fresh membership.
export function requires({ presence = null, membership = null, witnessed = false } = {}) {
  return (_request, facts) => {
    const reasons = [];
    if (presence) {
      const p = facts.find((f) => f.kind === "presence" && f.constituency === presence);
      if (!p) reasons.push(`must prove presence in ${presence}`);
      else if (witnessed && !p.witnessed) reasons.push(`presence in ${presence} must be witnessed (a second body)`);
    }
    if (membership) {
      const m = facts.find((f) => f.kind === "membership" && f.atlas === membership.atlas && f.constituency === membership.constituency);
      if (!m) reasons.push(`must prove membership in ${membership.atlas}/${membership.constituency}`);
      else if (!m.fresh) reasons.push(`membership in ${membership.atlas}/${membership.constituency} must be fresh`);
    }
    return { ok: reasons.length === 0, reasons };
  };
}

// The per-parent allowlist: `allowlist` maps a board key.
export function allowlistPolicy(allowlist = {}, { keyOf = (r) => r.constitution_b } = {}) {
  return (request, facts, asker) => {
    const key = keyOf(request);
    const spec = allowlist[key];
    if (!spec) return { ok: false, reasons: [`board ${key} is not on the allowlist — no authorization policy`] };
    return requires(spec)(request, facts, asker);
  };
}

// THE CHECK. Establish the asker's standing, then apply the policy.
export async function verifyRequest(envelope, { policy = REQUIRE_SIGNED, friends = [], now } = {}) {
  const e = await establish(envelope, { friends, now });
  if (!e.ok) return { ok: false, asker: e.asker, authorized: false, facts: [], reasons: e.errors, request: null, errors: e.errors };
  const p = policy(envelope.request, e.facts, e.asker);
  return { ok: true, asker: e.asker, authorized: p.ok, facts: e.facts, reasons: p.reasons || [], request: envelope.request, errors: [] };
}
