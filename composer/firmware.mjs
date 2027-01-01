// trust-on-first-contact FIRMWARE PINNING (docs/origin.md, "lock the hatch on the way out").

import { attest, verifyAttestation } from "./sign.mjs";
import { defaultHash } from "./anecdote.mjs";

export const FIRMWARE = "anecdote.firmware/v1";

// Build the unsigned manifest from the shell files. `files` = [{ path, bytes }].
export async function buildManifest(files, { version = 1, created_at = 0, hash = defaultHash } = {}) {
  const entries = [];
  for (const f of files) entries.push({ path: f.path, hash: await hash(f.bytes) });
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { schema: FIRMWARE, version, created_at, files: entries };
}

// Sign a manifest with the firmware identity (Ed25519 over canonical JSON). Returns the manifest + sig.
export async function signManifest(manifest, identity, opts = {}) { return attest(manifest, identity, opts); }

// Verify a signed manifest's SIGNATURE + schema (not yet the files).
export async function verifyManifest(signed, opts = {}) {
  if (!signed || signed.schema !== FIRMWARE) return { ok: false, by: null, version: null, errors: ["not a firmware manifest"] };
  const v = await verifyAttestation(signed, opts);
  return { ok: v.ok, by: v.by, version: signed.version ?? null, errors: v.errors };
}

// THE TOFU DECISION. `pinnedBy` is the fingerprint recorded at first contact (null if none yet).
export async function pinDecision(signed, pinnedBy = null, currentVersion = 0, opts = {}) {
  const v = await verifyManifest(signed, opts);
  const out = { accept: false, firstContact: false, reason: "", by: v.by, version: v.version };
  if (!v.ok) { out.reason = "signature invalid: " + v.errors.join("; "); return out; }
  if (!pinnedBy) { out.accept = true; out.firstContact = true; out.reason = "first contact — pinning signer"; return out; }
  if (v.by !== pinnedBy) { out.reason = "signer ≠ pinned day-one key — refused"; return out; }
  if ((v.version ?? 0) <= (currentVersion ?? 0)) { out.reason = `not a roll-forward (v${v.version} ≤ held v${currentVersion})`; return out; }
  out.accept = true; out.reason = "same-key roll-forward"; return out;
}

// After the signature is trusted, confirm the actual files match the manifest hashes.
export async function verifyFiles(signed, fetchBytes, { hash = defaultHash } = {}) {
  const bad = [];
  for (const e of signed.files || []) {
    const bytes = await fetchBytes(e.path);
    if (bytes == null) { bad.push({ path: e.path, reason: "missing" }); continue; }
    const got = await hash(bytes);
    if (got !== e.hash) bad.push({ path: e.path, reason: `hash ${got} ≠ ${e.hash}` });
  }
  return { ok: bad.length === 0, bad };
}
