// anecdote/v1 — the payload a CONFIRMED send hands off (CONSTITUTION §"Mobile LLM" / §"Responses").

export const SCHEMA = "anecdote/v1";

// Above this many bytes, an attachment will not carry an inline copy even if you asked to include one.
export const INLINE_MAX = 64 * 1024;

// ---- the hashing seam (the only heavy primitive) -------------------------------------------------
export async function defaultHash(bytes) {
  const u8 = toBytes(bytes);
  if (globalThis.crypto && globalThis.crypto.subtle) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", u8);
    return "sha256:" + hex(new Uint8Array(digest));
  }
  const { createHash } = await import("node:crypto");
  return "sha256:" + createHash("sha256").update(u8).digest("hex");
}

// ---- parts ---------------------------------------------------------------------------------------

// The statement you typed, reduced to its label. Always body[0], always inline.
export function textPart(text, label) {
  if (typeof text !== "string" || text.trim() === "") throw new Error("anecdote: empty statement");
  return { kind: "text", text, label: label || "" };
}

// Turn raw bytes you want to attach into a REFERENCE part — a receipt, not a hosted file.
export async function reference(attachment, opts = {}) {
  const { mediaType, bytes, source, pile, include = false } = attachment;
  if (!mediaType) throw new Error("anecdote: reference needs a mediaType");
  if (bytes == null) throw new Error("anecdote: reference needs bytes to hash");
  if (!source) throw new Error("anecdote: reference needs a source (where it came from)");
  const hash = opts.hash || defaultHash;
  const inlineMax = opts.inlineMax ?? INLINE_MAX;

  const u8 = toBytes(bytes);
  const digest = await hash(u8);
  const part = { kind: "ref", mediaType, hash: digest, source };
  if (pile) part.pile = pile;
  if (include) {
    if (u8.length <= inlineMax) part.bytes = b64(u8);
    else part.dropped_inline = { reason: "over inlineMax", bytes_len: u8.length, inlineMax };
  }
  // The receipt is what gets signed: it binds the content (hash) to its origin.
  part.receipt = { schema: "anecdote.receipt/v1", hash: digest, source, ...(pile ? { pile } : {}) };
  return part;
}

// ---- build ---------------------------------------------------------------------------------------

// Assemble an anecdote/v1 from a routed statement plus optional attachments.
export async function build(routed, attachments = [], opts = {}) {
  const { to, label, text } = routed || {};
  if (!to || !to.id) throw new Error("anecdote: missing destination (route.prepare first)");
  const body = [textPart(text, label)];
  for (const a of attachments) body.push(await reference(a, opts));
  return { schema: SCHEMA, to: { id: to.id, kind: to.kind, url: to.url }, label: label || "", body };
}

// ---- validate (shape, sync) ----------------------------------------------------------------------

// Structural check only — does this look like a well-formed anecdote/v1?
export function validate(a) {
  const errors = [];
  const bad = (m) => errors.push(m);
  if (!a || typeof a !== "object") return { ok: false, errors: ["not an object"] };
  if (a.schema !== SCHEMA) bad(`schema must be "${SCHEMA}"`);
  if (!a.to || !a.to.id || !a.to.kind) bad("to.{id,kind} required");
  if (typeof a.label !== "string") bad("label must be a string");
  if (!Array.isArray(a.body) || a.body.length === 0) bad("body must be a non-empty array");
  else {
    const head = a.body[0];
    if (!head || head.kind !== "text" || typeof head.text !== "string" || head.text.trim() === "")
      bad("body[0] must be a non-empty text part (the statement)");
    a.body.slice(1).forEach((p, i) => {
      const at = `body[${i + 1}]`;
      if (!p || typeof p !== "object") return bad(`${at} not an object`);
      if (p.kind === "text") return; // additional text is allowed
      if (p.kind !== "ref") return bad(`${at} unknown kind "${p.kind}"`);
      if (!p.mediaType) bad(`${at} ref needs mediaType`);
      if (!p.hash || !/^sha256:[0-9a-f]{64}$/.test(p.hash)) bad(`${at} ref needs a sha256 hash`);
      if (!p.source) bad(`${at} ref needs a source`);
      if (!p.receipt || p.receipt.hash !== p.hash || p.receipt.source !== p.source)
        bad(`${at} receipt must cover {hash, source}`);
    });
  }
  return { ok: errors.length === 0, errors };
}

// ---- verify (hash, async) ------------------------------------------------------------------------

// For every reference that chose to INCLUDE an inline copy, recompute its hash and confirm it matches the receipt.
export async function verify(a, opts = {}) {
  const shape = validate(a);
  if (!shape.ok) return { ok: false, checked: 0, errors: shape.errors };
  const hash = opts.hash || defaultHash;
  const errors = [];
  let checked = 0;
  for (let i = 1; i < a.body.length; i++) {
    const p = a.body[i];
    if (p.kind !== "ref") continue;
    if (p.bytes == null) continue; // receipt-only; nothing to check locally
    const got = await hash(unb64(p.bytes));
    checked++;
    if (got !== p.hash) errors.push(`body[${i}] inline bytes hash ${got} ≠ receipt ${p.hash}`);
  }
  return { ok: errors.length === 0, checked, errors };
}

// ---- tiny, env-portable byte helpers (no deps) ---------------------------------------------------
function toBytes(x) {
  if (x instanceof Uint8Array) return x;
  if (typeof x === "string") return new TextEncoder().encode(x);
  if (ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
  if (x instanceof ArrayBuffer) return new Uint8Array(x);
  throw new Error("anecdote: bytes must be Uint8Array, ArrayBuffer, or string");
}
function hex(u8) { let s = ""; for (const b of u8) s += b.toString(16).padStart(2, "0"); return s; }
function b64(u8) {
  if (typeof Buffer !== "undefined") return Buffer.from(u8).toString("base64");
  let s = ""; for (const b of u8) s += String.fromCharCode(b); return btoa(s);
}
function unb64(s) {
  if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(s, "base64"));
  const bin = atob(s); const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8;
}

// The signing seam (next slice): a confirmed send signs `body[i].receipt`.
