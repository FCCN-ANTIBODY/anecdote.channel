// the camera-fluent brain of offline transfer (docs/offline-transfer.md).

import { reassemble, verifyLayout, verifyTransfer, transferId, chunk, BLOCK } from "./transfer.mjs";
import { ltEncode, ltDecoder } from "./fountain.mjs";
import { canonicalize } from "./sign.mjs";
import { defaultHash } from "./anecdote.mjs";

export const MAGIC = "AC1";
const td = new TextDecoder(), te = new TextEncoder();

const short = (id) => String(id).replace(/^sha256:/, "").slice(0, 16);
const b64 = (u8) => (typeof Buffer !== "undefined" ? Buffer.from(u8).toString("base64") : btoa(String.fromCharCode(...u8)));
// FNV-1a 32-bit, 8 hex chars — the droplet frame's dent-detector (integrity vs accident, not adversary).
const fnv1a = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, "0"); };

// ---- encode (render side): turn transfers into frame strings a carrier will draw ----------------------

// Frames for one (possibly chunked) transfer. `layoutShort` groups it into a set (omit for a standalone).
export async function frameTransfer(signed, capacity, { layoutShort = "-" } = {}) {
  const blocks = await chunk(signed, capacity);
  return blocks.map((bk) => [MAGIC, "b", layoutShort, bk.t, bk.i, bk.n, bk.b].join("|"));
}

// RATELESS frames for one signed transfer — the fountain as a ready tool.
export async function fountainTransfer(signed, { blockSize = 256, layoutShort = "-" } = {}) {
  const bytes = te.encode(canonicalize(signed));
  const memberId = await defaultHash(bytes);
  const enc = ltEncode(bytes, { blockSize });
  const frame = (seed) => {
    const d = enc.droplet(seed);
    const payload = b64(d.xor);
    const sum = fnv1a([memberId, d.K, d.B, d.L, d.s, payload].join("|"));
    return [MAGIC, "d", layoutShort, memberId, d.K, d.B, d.L, d.s, sum, payload].join("|");
  };
  return { frame, frames: (count, start = 0) => Array.from({ length: count }, (_, i) => frame(start + i)),
           K: enc.K, B: enc.B, L: enc.L, memberId };
}

// The layout tile — the signed set manifest, as a frame. Returns { frame, layoutShort }.
export async function frameLayout(layoutSigned) {
  const layoutShort = short(await transferId(layoutSigned));
  const payload = b64(new TextEncoder().encode(JSON.stringify(layoutSigned)));
  return { frame: [MAGIC, "L", layoutShort, payload].join("|"), layoutShort };
}

// ---- parse (scan side): one decoded string -> a structured frame, or null if not ours -----------------

export function parseFrame(str) {
  if (typeof str !== "string" || !str.startsWith(MAGIC + "|")) return null;
  const p = str.split("|");
  if (p[1] === "b" && p.length === 7) {
    const [, , layoutShort, memberId, i, n, b] = p;
    if (!/^\d+$/.test(i) || !/^\d+$/.test(n)) return null;
    return { type: "block", layoutShort: layoutShort === "-" ? null : layoutShort, block: { schema: BLOCK, t: memberId, i: +i, n: +n, b } };
  }
  if (p[1] === "d" && p.length === 10) {
    const [, , layoutShort, memberId, K, B, L, seed, sum, payload] = p;
    if (![K, B, L, seed].every((x) => /^\d+$/.test(x))) return null;
    const ls = layoutShort === "-" ? null : layoutShort;
    // a checksum failure is OURS-BUT-DENTED — reported as damage (an erasure the fountain heals), not noise
    if (fnv1a([memberId, +K, +B, +L, +seed, payload].join("|")) !== sum)
      return { type: "droplet", damaged: true, layoutShort: ls, memberId };
    let xor; try { xor = unb64(payload); } catch { return { type: "droplet", damaged: true, layoutShort: ls, memberId }; }
    if (xor.length !== +B) return { type: "droplet", damaged: true, layoutShort: ls, memberId };
    return { type: "droplet", damaged: false, layoutShort: ls, memberId, K: +K, B: +B, L: +L, seed: +seed, xor };
  }
  if (p[1] === "L" && p.length === 4) {
    const [, , layoutShort, payload] = p;
    try { return { type: "layout", layoutShort, layout: JSON.parse(td.decode(unb64(payload))) }; }
    catch { return null; }
  }
  return null;
}

// ---- the accumulator: feed decoded frames, watch the shape emerge, complete + verify ------------------

export function carrierSession({ friends = [] } = {}) {
  let layout = null, layoutShort = null, expected = null;   // expected: { count, memberIds:Set } from the layout
  const members = new Map();   // memberId -> { total, chunks: Map<i,block>, dec: ltDecoder|null, done, bytes }
  const foreign = [];          // frames that don't belong: not ours, wrong set, or not an attested member
  let damaged = 0;             // dented frames seen (checksum failed) — erasures the fountain heals around

  const memberOf = (id) => { if (!members.has(id)) members.set(id, { total: null, chunks: new Map(), dec: null, done: false, bytes: null }); return members.get(id); };
  const isForeignMember = (id) => expected && !expected.memberIds.has(id);

  function snapshot() {
    return {
      haveLayout: !!layout, layoutShort,
      expected: expected ? { count: expected.count } : null,        // the SHAPE, as soon as the layout tile lands
      present: [...members].map(([id, m]) => ({ id: short(id), mode: m.dec ? "fountain" : "blocks",
        have: m.dec ? m.dec.recovered : m.chunks.size, total: m.total, done: m.done, foreign: isForeignMember(id) })),
      foreign: foreign.slice(),
      damaged,                                                      // visible healing: how many dents were absorbed
      complete: isComplete(),
    };
  }

  function isComplete() {
    if (layout) {                                                    // a set: every attested member fully in
      if (![...expected.memberIds].every((id) => members.get(id)?.done)) return false;
      return true;
    }
    // standalone (no layout tile): complete when we have at least one member and all seen members are done
    return members.size > 0 && [...members.values()].every((m) => m.done);
  }

  async function tryFinishMember(id) {
    const m = members.get(id);
    if (m.done || m.total == null || m.chunks.size < m.total) return;
    const r = await reassemble([...m.chunks.values()]);
    if (r.ok) { m.done = true; m.bytes = r.bytes; } else if (r.corrupt) foreign.push({ reason: "corrupt member (checksum failed)", id: short(id) });
  }

  async function feed(frameStr) {
    const f = parseFrame(frameStr);
    if (!f) { foreign.push({ reason: "not a carrier frame" }); return snapshot(); }

    if (f.type === "layout") {
      if (layoutShort && f.layoutShort !== layoutShort) { foreign.push({ reason: "a different set's layout tile", id: f.layoutShort }); return snapshot(); }
      const v = await verifyLayout(f.layout, [], { friends });      // signature/shape now; members checked as they arrive
      if (!v.ok) { foreign.push({ reason: "layout tile signature invalid" }); return snapshot(); }
      layout = f.layout; layoutShort = f.layoutShort;
      expected = { count: (layout.members || []).length, memberIds: new Set((layout.members || []).map((mm) => mm.hash)) };
      // any members already collected that aren't attested are now provably interlopers
      for (const id of members.keys()) if (isForeignMember(id)) foreign.push({ reason: "interloper tile (not in the attested set)", id: short(id) });
      return snapshot();
    }

    if (f.type === "droplet") {
      if (f.damaged) { damaged++; return snapshot(); }               // a dent announced itself; catch another
      if (f.layoutShort && layoutShort && f.layoutShort !== layoutShort) { foreign.push({ reason: "droplet from a different set", id: short(f.memberId) }); return snapshot(); }
      if (isForeignMember(f.memberId)) { foreign.push({ reason: "interloper tile (not in the attested set)", id: short(f.memberId) }); return snapshot(); }
      if (!layoutShort && f.layoutShort) layoutShort = f.layoutShort;
      const m = memberOf(f.memberId);
      if (m.done) return snapshot();                                 // the loop keeps looping; we're already full
      if (!m.dec) { m.dec = ltDecoder(f.K, f.B, f.L); m.total = f.K; }
      const r = m.dec.add({ v: "lt1", K: f.K, B: f.B, L: f.L, s: f.seed, xor: f.xor });
      if (r.ignored) { foreign.push({ reason: "droplet shape mismatch for this member", id: short(f.memberId) }); return snapshot(); }
      if (r.done) {
        const bytes = m.dec.bytes();
        if (await defaultHash(bytes) === f.memberId) { m.done = true; m.bytes = bytes; }   // the same whole-payload re-check reassemble() does
        else foreign.push({ reason: "corrupt member (checksum failed)", id: short(f.memberId) });
      }
      return snapshot();
    }

    // block
    if (f.layoutShort && layoutShort && f.layoutShort !== layoutShort) { foreign.push({ reason: "brick from a different set", id: short(f.block.t) }); return snapshot(); }
    if (isForeignMember(f.block.t)) { foreign.push({ reason: "interloper tile (not in the attested set)", id: short(f.block.t) }); return snapshot(); }
    if (!layoutShort && f.layoutShort) layoutShort = f.layoutShort;  // learn the grouping key from a brick before the layout tile
    const m = memberOf(f.block.t);
    m.total = f.block.n;
    m.chunks.set(f.block.i, f.block);
    await tryFinishMember(f.block.t);
    return snapshot();
  }

  // Once complete, verify: the layout (trusted signer? interlopers?) and each member transfer.
  async function result() {
    if (!isComplete()) return { ok: false, reason: "incomplete", snapshot: snapshot() };
    const transfers = [];
    for (const id of (expected ? expected.memberIds : members.keys())) {
      const m = members.get(id);
      const signed = JSON.parse(td.decode(m.bytes));
      transfers.push({ signed, verify: await verifyTransfer(signed, { friends }) });
    }
    const layoutCheck = layout ? await verifyLayout(layout, transfers.map((t) => t.signed), { friends }) : null;
    return { ok: true, layout: layoutCheck, transfers, foreign: foreign.slice() };
  }

  return { feed, snapshot, result };
}

function unb64(s) { if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(s, "base64")); const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
