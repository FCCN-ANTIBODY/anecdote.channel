// signing an anecdote/v1 on-device (CONSTITUTION §"Mobile LLM").

import { validate, defaultHash } from "./anecdote.mjs";

export const SIG_ALG = "ed25519";
const ALG = { name: "Ed25519" };

// ---- identity ------------------------------------------------------------------------------------

function subtleOf(opts = {}) {
  const s = opts.subtle || (globalThis.crypto && globalThis.crypto.subtle);
  if (!s) throw new Error("sign: no WebCrypto SubtleCrypto available");
  return s;
}

// A fresh device identity. In production the private key should be non-extractable and stored as a CryptoKey…
export async function generateIdentity(opts = {}) {
  const subtle = subtleOf(opts);
  const pair = await subtle.generateKey(ALG, true, ["sign", "verify"]);
  const raw = new Uint8Array(await subtle.exportKey("raw", pair.publicKey));
  return { privateKey: pair.privateKey, publicKey: pair.publicKey, raw, fingerprint: await fingerprint(raw) };
}

// Content-address a public key: "key:sha256:<hex>".
export async function fingerprint(rawPub) {
  return "key:" + (await defaultHash(rawPub));
}

export function exportPublic(identity) { return b64(identity.raw); }

export async function importPublic(b64str, opts = {}) {
  const subtle = subtleOf(opts);
  return subtle.importKey("raw", unb64(b64str), ALG, true, ["verify"]);
}

// ---- canonical bytes (deterministic; sign and verify MUST agree) ---------------------------------

// Canonical JSON: object keys sorted recursively, undefined dropped, no insignificant whitespace.
export function canonicalize(v) {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return "[" + v.map(canonicalize).join(",") + "]";
  const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();
  return "{" + keys.map((k) => JSON.stringify(k) + ":" + canonicalize(v[k])).join(",") + "}";
}

// What actually gets signed: the anecdote with agent/nonce folded in and any prior `sig` removed.
function payload(anecdote, { agent, nonce } = {}) {
  const p = { ...anecdote };
  delete p.sig;
  if (agent !== undefined) p.agent = agent;
  if (nonce !== undefined) p.nonce = nonce;
  return p;
}

// ---- attest / verify (generic: sign ANY object) --------------------------------------------------
export async function attest(obj, identity, opts = {}) {
  const subtle = subtleOf(opts);
  const rest = { ...obj }; delete rest.sig;
  const bytes = new TextEncoder().encode(canonicalize(rest));
  const signature = new Uint8Array(await subtle.sign(ALG, identity.privateKey, bytes));
  return { ...rest, sig: { alg: SIG_ALG, by: identity.fingerprint, key: exportPublic(identity), signature: b64(signature) } };
}

// Verify any attested object: recompute canonical bytes.
export async function verifyAttestation(obj, opts = {}) {
  const errors = [];
  if (!obj || !obj.sig) return { ok: false, by: null, alg: null, errors: ["no sig"] };
  const { sig } = obj;
  if (sig.alg !== SIG_ALG) return { ok: false, by: sig.by || null, alg: sig.alg, errors: [`unsupported alg ${sig.alg}`] };
  const subtle = subtleOf(opts);
  const rest = { ...obj }; delete rest.sig;
  const bytes = new TextEncoder().encode(canonicalize(rest));
  let ok = false;
  try {
    const key = await importPublic(sig.key, opts);
    ok = await subtle.verify(ALG, key, unb64(sig.signature), bytes);
  } catch (e) { errors.push("verify threw: " + e.message); }
  if (!ok) errors.push("signature does not verify");
  const expect = await fingerprint(unb64(sig.key));
  if (expect !== sig.by) errors.push(`key fingerprint ${expect} ≠ sig.by ${sig.by}`);
  return { ok: ok && errors.length === 0, by: sig.by || null, alg: sig.alg, errors };
}

// ---- sign / verify an anecdote -------------------------------------------------------------------

// Sign a (valid) anecdote/v1 with a constituent identity.
export async function sign(anecdote, identity, opts = {}) {
  const shape = validate(anecdote);
  if (!shape.ok) throw new Error("sign: invalid anecdote — " + shape.errors.join("; "));
  return attest(payload(anecdote, opts), identity, opts);
}

// Verify a signed anecdote: the generic attestation check PLUS the anecdote shape check.
export async function verifySignature(signed, opts = {}) {
  const base = await verifyAttestation(signed, opts);
  const shape = validate(signed);
  const errors = [...base.errors, ...(shape.ok ? [] : shape.errors)];
  return { ok: base.ok && shape.ok, by: base.by, alg: base.alg, errors };
}

// ---- env-portable base64 (no deps) --------------------------------------------------------------
function b64(u8) {
  if (typeof Buffer !== "undefined") return Buffer.from(u8).toString("base64");
  let s = ""; for (const x of u8) s += String.fromCharCode(x); return btoa(s);
}
function unb64(s) {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(s, "base64"));
  const bin = atob(s); const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8;
}
