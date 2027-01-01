// canonical addressing for BOTTLES (isolated sub-sub-domain origins) and the storage ADAPTER inside one.

export const APEX = "anecdote.channel";
export const STORAGE = "storage"; // the capability tag; the door stays open for other tags later
export const BOTTLES = "bottles"; // the provisioned subdomain that arbitrary cubbies (and engines) live under
const SLUG = /^[a-z0-9][a-z0-9-]*$/; // DNS-label + adapter-name charset
const DNS_MAX = 63;

export function isSlug(s, max = DNS_MAX) { return typeof s === "string" && s.length > 0 && s.length <= max && SLUG.test(s); }

// THE routing primitive: recognize a storage-adapter request from a path alone.
export function storageRequest(pathname) {
  const segs = String(pathname == null ? "" : pathname).split("/").filter(Boolean);
  if (segs.length !== 2 || segs[0] !== STORAGE || !segs[1].startsWith(".")) return null;
  const adapter = segs[1].slice(1);
  return isSlug(adapter) ? { capability: STORAGE, adapter } : null;
}

// Build the bottle address. adapter omitted → the bottle root (its floor / the constant page).
export function bottleUrl({ label, storage, apex = APEX, adapter = null } = {}) {
  if (!isSlug(label)) throw new Error("bottle-uri: label (sub-sub-domain) must be a DNS-legal slug");
  if (!isSlug(storage)) throw new Error("bottle-uri: storage (subdomain) must be a slug");
  if (adapter !== null && !isSlug(adapter)) throw new Error("bottle-uri: adapter must be a slug");
  return `https://${label}.${storage}.${apex}${adapter ? "/" + STORAGE + "/." + adapter : "/"}`;
}

// The canonical ENGINE bottle for a storage adapter.
export function engineBottleUrl(adapter, { apex = APEX } = {}) {
  return isSlug(adapter) ? bottleUrl({ label: adapter, storage: BOTTLES, apex }) : null;
}

// Parse a bottle address into { label, storage, apex, adapter } — or null if it is not a bottle address.
export function parseBottleUrl(url, { apex = APEX } = {}) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== "https:") return null;
  if (u.hostname !== apex && !u.hostname.endsWith("." + apex)) return null;
  const head = u.hostname === apex ? "" : u.hostname.slice(0, -(apex.length + 1)); // "<label>.<storage>"
  const parts = head ? head.split(".") : [];
  if (parts.length !== 2) return null; // one label deep under one storage name — nothing shallower/deeper is a bottle
  const [label, storage] = parts;
  if (!isSlug(label) || !isSlug(storage)) return null;
  const facet = storageRequest(u.pathname); // /storage/.<adapter> or null
  return { label, storage, apex, adapter: facet ? facet.adapter : null };
}
