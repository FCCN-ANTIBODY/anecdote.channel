// THE ATLAS-FRONTED POLL: a poll an Atlas re-signs to FRONT.

import { attest, verifyAttestation, canonicalize } from "./sign.mjs";
import { defaultHash } from "./anecdote.mjs";
import { buildBallot, signBallot } from "./ballot.mjs";

export const ATLASPOLL_SCHEMA = "anecdote.atlaspoll/v1";
const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const AGE_RECIPIENT = /^age1[0-9a-z]+$/; // an age X25519 PUBLIC recipient — a target, never a key that opens

// Assemble the unsigned fronted poll. pile/poll/fronts required; everything else rides if present.
export function buildAtlasPoll({ pile, poll, instigator, age_recipient, license, fronts, scope, stores_public = true } = {}) {
  if (!pile || !SLUG.test(pile)) throw new Error("atlaspoll: pile slug required");
  if (!poll || !SLUG.test(poll)) throw new Error("atlaspoll: poll slug required");
  if (!fronts) throw new Error("atlaspoll: fronts (the fronting Atlas id) required");
  if (age_recipient && !AGE_RECIPIENT.test(age_recipient))
    throw new Error("atlaspoll: age_recipient must be an age1... public recipient");
  const p = { schema: ATLASPOLL_SCHEMA, pile, poll, fronts, stores_public: !!stores_public };
  if (instigator) p.instigator = instigator;
  if (age_recipient) p.age_recipient = age_recipient;
  if (license) p.license = license;
  if (scope) p.scope = scope;
  return p;
}

// Sign as the FRONTING Atlas — the re-signature that makes it a fronted poll.
export async function signAtlasPoll(fronted, identity, opts = {}) {
  if (fronted.schema !== ATLASPOLL_SCHEMA) throw new Error("atlaspoll: not an atlaspoll");
  return attest(fronted, identity, opts);
}

export function isAtlasPoll(p) {
  return !!p && p.schema === ATLASPOLL_SCHEMA && typeof p.pile === "string" && typeof p.poll === "string" &&
    typeof p.fronts === "string" && !!p.sig;
}

// ok = the fronting signature verifies (verify-from-anyone).
export async function verifyAtlasPoll(signed, { lineage = [], ...opts } = {}) {
  if (!isAtlasPoll(signed)) return { ok: false, by: null, trusted: false, errors: ["not an atlaspoll"] };
  const v = await verifyAttestation(signed, opts);
  return { ok: v.ok, by: v.by, trusted: v.ok && !!v.by && lineage.includes(v.by), errors: v.errors };
}

export async function atlasPollId(signed) {
  return defaultHash(new TextEncoder().encode(canonicalize(signed)));
}

// Slice-3 custody accessor: the owner recipient a stand-in pile is sealed to.
export function custodyRecipient(fronted) {
  return (isAtlasPoll(fronted) && fronted.age_recipient) || null;
}

// The poll's author fingerprint — a drop door's authorKidFor, so terminal author quells resolve.
export function instigatorOf(fronted) {
  return (isAtlasPoll(fronted) && fronted.instigator) || undefined;
}

// Convenience: build+sign a network-addressed ballot ANSWERED against a fronted poll.
export async function ballotForFronted(fronted, { answer, ts, round, tok, labels } = {}, identity, opts = {}) {
  if (!isAtlasPoll(fronted)) throw new Error("atlaspoll: not an atlaspoll");
  return signBallot(buildBallot({ pile: fronted.pile, poll: fronted.poll, scope: fronted.scope, answer, ts, round, tok, labels }), identity, opts);
}
