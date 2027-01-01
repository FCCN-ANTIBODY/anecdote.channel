// the WITNESS primitive for presence-as-constituency (docs/presence.md).

import { attest, verifyAttestation } from "./sign.mjs";

export const CLAIM = "anecdote.presence/v1";
export const WITNESS = "anecdote.witness/v1";

const iso = (t) => t || new Date().toISOString();
const rand = () => { const u = new Uint8Array(12); crypto.getRandomValues(u); return [...u].map((b) => b.toString(16).padStart(2, "0")).join(""); };

// A presence claim: "my bisect places me in `constituency`, now."
export async function makeClaim({ constituency, bisect, at, nonce } = {}, identity) {
  if (!constituency || typeof constituency !== "string") throw new Error("presence: a claim names a constituency");
  return attest({
    schema: CLAIM,
    constituency,
    bisect: { method: (bisect && bisect.method) || "asserted", boundary: (bisect && bisect.boundary) || null },
    at: iso(at),
    nonce: nonce || rand(),
  }, identity);
}

export async function verifyClaim(claim) {
  if (!claim || claim.schema !== CLAIM) return { ok: false, by: null, constituency: null, at: null, errors: ["not a presence claim"] };
  const v = await verifyAttestation(claim, {});
  if (!v.ok) return { ok: false, by: v.by, constituency: null, at: null, errors: v.errors };
  if (typeof claim.constituency !== "string" || !claim.constituency) return { ok: false, by: v.by, constituency: null, at: null, errors: ["claim names no constituency"] };
  return { ok: true, by: v.by, constituency: claim.constituency, at: claim.at, errors: [] };
}

// Countersign a presented claim.
export async function witnessClaim(claim, { bisect, at } = {}, witnessIdentity) {
  const v = await verifyClaim(claim);
  if (!v.ok) throw new Error("presence: refusing to witness an invalid claim: " + v.errors.join("; "));
  return attest({
    schema: WITNESS,
    claim,                                             // verbatim — the witness signs exactly what was shown
    witnessBisect: { method: (bisect && bisect.method) || "asserted", boundary: (bisect && bisect.boundary) || null,
                     constituency: (bisect && bisect.constituency) || null },
    at: iso(at),
  }, witnessIdentity);
}

// Verify a witness record end to end: the witness's signature, then the embedded claim's.
export async function verifyWitness(record, { friends = [], windowMs = 10 * 60 * 1000 } = {}) {
  if (!record || record.schema !== WITNESS) return { ok: false, errors: ["not a witness record"] };
  const w = await verifyAttestation(record, {});
  if (!w.ok) return { ok: false, errors: ["witness signature: " + w.errors.join("; ")] };
  const c = await verifyClaim(record.claim);
  if (!c.ok) return { ok: false, errors: ["embedded claim: " + c.errors.join("; ")] };
  if (w.by === c.by) return { ok: false, errors: ["self-witnessed — a witness is a second body"] };
  const dt = Math.abs(new Date(record.at) - new Date(record.claim.at));
  return {
    ok: true,
    witness: w.by, witnessTrusted: friends.includes(w.by),
    claimant: c.by, constituency: c.constituency,
    copresent: record.witnessBisect?.constituency === c.constituency,
    fresh: Number.isFinite(dt) && dt <= windowMs,
    errors: [],
  };
}

// One record, two proofs — the both-directions reading.
export async function presenceEvidence(record, opts = {}) {
  const v = await verifyWitness(record, opts);
  if (!v.ok) return { ok: false, evidence: [], errors: v.errors };
  return {
    ok: true, errors: [],
    evidence: [
      { who: v.claimant, role: "claimant", constituency: v.constituency, at: record.claim.at,
        basis: "claimed + countersigned by a co-present body", copresent: v.copresent, fresh: v.fresh },
      { who: v.witness, role: "witness", constituency: record.witnessBisect?.constituency || null, at: record.at,
        basis: "witnessed — signed a claim only scannable within camera range", copresent: v.copresent, fresh: v.fresh },
    ],
  };
}

// ---- probe-line capabilities ---------------------------------------------------------------------------
export function presenceOps({ identity } = {}) {
  return {
    "presence.claim": async (input, api) => { api.emit({ claim: await makeClaim(input || {}, identity) }); },
    "presence.witness": async (input, api) => {
      const record = await witnessClaim((input || {}).claim, (input || {}).observer || {}, identity);
      api.emit({ record, evidence: (await presenceEvidence(record)).evidence });
    },
  };
}
