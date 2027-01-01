// the first real backend behind the vault store (vault-store.mjs): the OPFS CONVEYOR.

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]*$/; // member ids are hashes/slugs; never a path
const SUFFIX = ".shard";

function fileNameFor(id, prefix) {
  if (typeof id !== "string" || id.length === 0 || id.length > 200 || !SAFE_ID.test(id))
    throw new Error("opfs-backend: unsafe member id (must be a slug/hash, never a path)");
  return prefix + id + SUFFIX;
}
const isNotFound = (e) => e && (e.name === "NotFoundError" || /not.?found/i.test(e.message || ""));

// Build a backend over an OPFS directory handle.
export function opfsBackend({ dir, prefix = "m-" } = {}) {
  if (!dir || typeof dir.getFileHandle !== "function")
    throw new Error("opfs-backend: needs an OPFS directory handle (navigator.storage.getDirectory())");

  // stage a completed shard (write-once). Returns bytes written.
  async function putMember(id, bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const fh = await dir.getFileHandle(fileNameFor(id, prefix), { create: true });
    const w = await fh.createWritable();
    await w.write(u);
    await w.close();
    return u.length;
  }

  // the store's backend contract: raw bytes [start, start+len) within one member. len omitted → to end.
  async function readMember(id, start = 0, len) {
    const fh = await dir.getFileHandle(fileNameFor(id, prefix)); // throws NotFound when absent
    const file = await fh.getFile();
    const end = len == null ? file.size : start + len;
    const blob = file.slice(start, end);
    return new Uint8Array(await blob.arrayBuffer());
  }

  // free a shard (after it promotes to the durable vault). true if it was there, false if already gone.
  async function deleteMember(id) {
    try { await dir.removeEntry(fileNameFor(id, prefix)); return true; }
    catch (e) { if (isNotFound(e)) return false; throw e; }
  }

  async function has(id) {
    try { await dir.getFileHandle(fileNameFor(id, prefix)); return true; }
    catch (e) { if (isNotFound(e)) return false; throw e; }
  }

  // the shard ids currently staged (our-prefixed files only).
  async function list() {
    const ids = [];
    for await (const [name] of dir.entries())
      if (name.startsWith(prefix) && name.endsWith(SUFFIX)) ids.push(name.slice(prefix.length, -SUFFIX.length));
    return ids;
  }

  // total bytes the conveyor is holding right now.
  async function bytesStaged() {
    let total = 0;
    for await (const [name, handle] of dir.entries())
      if (name.startsWith(prefix) && name.endsWith(SUFFIX)) total += (await handle.getFile()).size;
    return total;
  }

  return { readMember, putMember, deleteMember, has, list, bytesStaged };
}

// ---- thin browser seam (not unit-tested in Node — no navigator.storage; verified in Chromium) ----

const SLUG = /^[a-z0-9][a-z0-9-]*$/;

// Open (or create) a dedicated OPFS subdir for a vault namespace and return a backend over it.
export async function openOpfsVault(name, { root, prefix } = {}) {
  if (!SLUG.test(String(name))) throw new Error("opfs-backend: vault namespace must be a slug");
  const base = root || (await navigator.storage.getDirectory());
  const dir = await base.getDirectoryHandle(name, { create: true });
  return opfsBackend({ dir, prefix });
}

// Quota headroom for the conveyor origin — the input to the admissibility budget and the working-set measure.
export async function quota() {
  const est = (await navigator.storage.estimate()) || {};
  return { usage: est.usage || 0, quota: est.quota || 0, free: Math.max(0, (est.quota || 0) - (est.usage || 0)) };
}

export default opfsBackend;
