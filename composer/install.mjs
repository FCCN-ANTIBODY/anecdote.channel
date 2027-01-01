// the storage-engine INSTALL manifest.
import { attest, verifyAttestation } from "./sign.mjs";
import { defaultHash } from "./anecdote.mjs";
import { PLATFORM_KEY } from "./platform-key.mjs";

export const INSTALL = "anecdote.install/v1";
export const BLOB = "anecdote.blob/v1";

const enc = new TextEncoder();
const b64 = (u8) => (typeof Buffer !== "undefined" ? Buffer.from(u8).toString("base64") : btoa(String.fromCharCode(...u8)));
const unb64 = (s) => (typeof Buffer !== "undefined" ? new Uint8Array(Buffer.from(s, "base64")) : Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));

// Mint a signed install manifest: for each file, sign a { name, hash } attestation with the platform identity.
export async function mintInstall(files, entry, identity, opts = {}) {
  if (!files || typeof files !== "object" || !Object.prototype.hasOwnProperty.call(files, entry)) {
    throw new Error("install: entry must be one of the files");
  }
  const blobs = [];
  for (const [name, content] of Object.entries(files)) {
    const bytes = typeof content === "string" ? enc.encode(content) : content;
    const hash = await defaultHash(bytes);
    const attestation = await attest({ schema: BLOB, name, hash }, identity, opts);
    blobs.push({ name, bytes: b64(bytes), attestation });
  }
  return { schema: INSTALL, entry, blobs };
}

// Verify an install manifest against the pinned platform key.
export async function verifyInstall(manifest, { platformKey = PLATFORM_KEY, opts = {} } = {}) {
  if (!manifest || manifest.schema !== INSTALL || !Array.isArray(manifest.blobs)) return { ok: false, reason: "not an install manifest" };
  const files = {};
  for (const blob of manifest.blobs) {
    const att = blob && blob.attestation;
    if (!att || att.schema !== BLOB) return { ok: false, reason: "blob not attested: " + (blob && blob.name) };
    const v = await verifyAttestation(att, opts);
    if (!v.ok) return { ok: false, reason: "bad blob signature: " + blob.name };
    if (platformKey && v.by !== platformKey) return { ok: false, reason: "blob not signed by the platform key: " + blob.name };
    if (att.name !== blob.name) return { ok: false, reason: "blob name mismatch: " + blob.name };
    let bytes;
    try { bytes = unb64(blob.bytes); } catch { return { ok: false, reason: "blob bytes not base64: " + blob.name }; }
    if ((await defaultHash(bytes)) !== att.hash) return { ok: false, reason: "blob bytes do not match the signed hash: " + blob.name };
    files[blob.name] = bytes;
  }
  if (!Object.prototype.hasOwnProperty.call(files, manifest.entry)) return { ok: false, reason: "entry not among the verified blobs: " + manifest.entry };
  return { ok: true, entry: manifest.entry, files };
}
