// THE FRESHNESS LEASE: a positive, dated, signed "I still hold / still vouch this, checked as of `at`" receipt.

import { attest, verifyAttestation } from "./sign.mjs";

export const LEASE_SCHEMA = "anecdote.lease/v1";

// Assemble the unsigned lease. `subject` (the content-id vouched) and `at` (the checked-as-of stamp) are required.
export function buildLease({ subject, at, window, note } = {}) {
  if (!subject || typeof subject !== "string") throw new Error("lease: subject (a content-id) required");
  if (!at) throw new Error("lease: at (the checked-as-of stamp) required");
  if (window !== undefined && !(Number.isFinite(window) && window > 0)) throw new Error("lease: window must be a positive number of ms");
  const l = { schema: LEASE_SCHEMA, subject, at };
  if (window !== undefined) l.window = window;
  if (note) l.note = note;
  return l;
}

// Sign as the keeper — the re-signature you must repeat to keep the subject fresh.
export async function signLease(lease, identity, opts = {}) {
  if (lease.schema !== LEASE_SCHEMA) throw new Error("lease: not a lease");
  return attest(lease, identity, opts);
}

export function isLease(l) {
  return !!l && l.schema === LEASE_SCHEMA && typeof l.subject === "string" && !!l.at && !!l.sig;
}

// Verify-from-anyone: shape + the embedded-key attestation.
export async function verifyLease(signed, opts = {}) {
  if (!isLease(signed)) return { ok: false, by: null, errors: ["not a lease"] };
  const v = await verifyAttestation(signed, opts);
  return { ok: v.ok, by: v.by, errors: v.errors };
}

// The whole point: is this lease VERIFIED and STILL FRESH at `now`?
export async function leaseFresh(signed, { now, window, ...opts } = {}) {
  const v = await verifyLease(signed, opts);
  if (!v.ok) return { ok: false, by: v.by, fresh: false, ageMs: null, windowed: false, errors: v.errors };
  if (!now) throw new Error("lease: leaseFresh needs `now`");
  const w = window ?? signed.window ?? Infinity;
  const ageMs = Date.parse(now) - Date.parse(signed.at);
  return { ok: true, by: v.by, fresh: ageMs <= w, ageMs, windowed: Number.isFinite(w), errors: [] };
}

// Newest same-source word wins (quell.supersededBy's doctrine, un-inverted for a positive claim).
export function supersedes(a, b) {
  if (!a || !b || a.subject !== b.subject) return false;
  if (!a.sig || !b.sig || a.sig.by !== b.sig.by) return false;
  return Date.parse(a.at) > Date.parse(b.at);
}

// The freshest lease a keeper signed for a subject, from a bag of leases.
export function freshest(leases = [], { subject, by } = {}) {
  let best = null;
  for (const l of leases) {
    if (!isLease(l)) continue;
    if (subject && l.subject !== subject) continue;
    if (by && (!l.sig || l.sig.by !== by)) continue;
    if (!best || Date.parse(l.at) > Date.parse(best.at)) best = l;
  }
  return best;
}
