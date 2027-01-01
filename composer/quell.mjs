// the QUELL: a signed "this poll is done (here)" that travels the same mesh as the ballots it retires.

import { attest, verifyAttestation, canonicalize } from "./sign.mjs";
import { defaultHash } from "./anecdote.mjs";

export const QUELL_SCHEMA = "anecdote.quell/v1";

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

export function buildQuell({ pile, poll, ts, reason, host } = {}) {
  if (!pile || !SLUG.test(pile)) throw new Error("quell: pile slug required");
  if (!poll || !SLUG.test(poll)) throw new Error("quell: poll slug required");
  if (!ts) throw new Error("quell: ts required");
  const q = { schema: QUELL_SCHEMA, pile, poll, ts, reason: reason || "ended" };
  if (host) q.host = host;
  return q;
}

export async function signQuell(quell, identity, opts = {}) {
  if (quell.schema !== QUELL_SCHEMA) throw new Error("quell: not a quell");
  return attest(quell, identity, opts);
}

export function isQuell(q) {
  return !!q && q.schema === QUELL_SCHEMA && typeof q.pile === "string" && typeof q.poll === "string" &&
    !!q.ts && !!q.sig;
}

export async function verifyQuell(signed, opts = {}) {
  if (!isQuell(signed)) return { ok: false, by: null, errors: ["not a quell"] };
  const v = await verifyAttestation(signed, opts);
  return { ok: v.ok, by: v.by, errors: v.errors };
}

export async function quellId(signed) {
  return defaultHash(new TextEncoder().encode(canonicalize(signed)));
}

// Does this quell target that ballot/poll? Pure shape match — authority is the caller's call.
export function quells(quell, target) {
  return !!target && quell.pile === target.pile && quell.poll === target.poll;
}

// Terminal iff it claims the question itself (no host) AND the signature is the poll's own author.
export function isAuthorQuell(quell, authorKid) {
  return !quell.host && !!authorKid && !!quell.sig && quell.sig.by === authorKid;
}

// Freshness arbitration for a HOST quell.
export function supersededBy(quell, listing) {
  if (!quell.host || !listing || listing.host !== quell.host) return false;
  return Date.parse(listing.ts) > Date.parse(quell.ts);
}

// The client's one question: is this poll still live FOR ME?
export function stillLive({ authorKid, quells: qs = [], listings = [] } = {}) {
  for (const q of qs) if (isAuthorQuell(q, authorKid)) return false;
  if (!listings.length) return true; // nobody lists it, nobody ended it — carry on
  return listings.some((l) => !qs.some((q) => q.host === l.host && !supersededBy(q, l)));
}
