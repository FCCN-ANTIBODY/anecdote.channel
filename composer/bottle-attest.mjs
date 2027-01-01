// a bottle's API is SELF-GUARDING.
import { attest, verifyAttestation } from "./sign.mjs";
import { parseBottleUrl } from "./bottle-uri.mjs";

export const BOTTLE_ATTEST = "anecdote.bottle/v1";

// The domain anchor: "<label>.<storage>" (the bottle host without the apex — the apex is the platform's).
export function bottleHost(target) {
  const p = typeof target === "string" ? parseBottleUrl(target) : target;
  if (!p || !p.label || !p.storage) throw new Error("bottle-attest: target is not a bottle");
  return p.label + "." + p.storage;
}

// Mint the bottle's self-attestation: the platform identity signs "this API runs for <host>, since <since>".
export async function mintBottleAttestation(target, identity, opts = {}) {
  const host = bottleHost(target);
  const since = opts.now || new Date().toISOString();
  const body = { schema: BOTTLE_ATTEST, bottle: host, since };
  if (opts.kind) body.kind = String(opts.kind);
  return attest(body, identity, opts);
}

// Verify a bottle's self-attestation against the domain it is ACTUALLY running on and the pinned platform key.
export async function verifyBottleAttestation(signed, { host, platformKey = null, opts = {} } = {}) {
  if (!signed || signed.schema !== BOTTLE_ATTEST) return { ok: false, reason: "not a bottle attestation" };
  const v = await verifyAttestation(signed, opts);
  if (!v.ok) return { ok: false, reason: "bad signature" };
  if (platformKey && v.by !== platformKey) return { ok: false, reason: "not the platform key" };
  if (signed.bottle !== host) return { ok: false, reason: `domain anchor mismatch: signed for ${signed.bottle}, running on ${host}` };
  return { ok: true, by: v.by, host: signed.bottle, since: signed.since, kind: signed.kind || null };
}
