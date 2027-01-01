// where the press's neighbours live, worked out from WHERE THE PRESS IS STANDING.

export const APEX = "anecdote.channel";
export const SHELF = "library";           // the provisioned wildcard host bottles are shelved under (D18)
const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;

export const isLabel = (s) => typeof s === "string" && LABEL.test(s);

// The apex this hostname stands under.
export function apexOf(hostname) {
  const h = String(hostname || "").toLowerCase();
  if (h === APEX || h.endsWith("." + APEX)) return APEX;
  const m = /(?:^|\.)([a-z0-9-]+\.localhost)$/.exec(h);
  return m ? m[1] : null;
}

// Where the press is standing: { apex, scheme, port, standing }.
export function standing(loc = globalThis.location) {
  const apex = apexOf(loc && loc.hostname);
  if (!apex) return { apex: APEX, scheme: "https:", port: "", standing: false };
  return { apex, scheme: loc.protocol || "https:", port: loc.port || "", standing: true };
}

// An address is dot-joined labels, leftmost first — exactly the hostname with the apex taken off.
export function normalizeAddress(input, where = standing()) {
  let s = String(input == null ? "" : input).trim().toLowerCase();
  s = s.replace(/^[a-z]+:\/\//, "").replace(/[/?#].*$/, "").replace(/:\d+$/, "");
  for (const apex of [where.apex, APEX]) {
    if (s === apex) return "";
    if (s.endsWith("." + apex)) { s = s.slice(0, -(apex.length + 1)); break; }
  }
  if (s === "") return "";
  const labels = s.split(".");
  return labels.every(isLabel) ? labels.join(".") : null;
}

export function originOf(address, where = standing()) {
  const a = normalizeAddress(address, where);
  if (a === null) return null;
  const host = a ? a + "." + where.apex : where.apex;
  return where.scheme + "//" + host + (where.port ? ":" + where.port : "");
}

// A bottle on the library's shelf, by the label its holder gave it.
export const bottleAddress = (label) => (isLabel(label) ? label + "." + SHELF : null);

// What KIND of place an address names, from its shape alone.
export function kindOf(address) {
  const a = normalizeAddress(address);
  if (a === null) return null;
  if (a === "") return "apex";
  const labels = a.split(".");
  if (labels.length === 1) return "neighbour";
  if (labels.length === 2 && labels[1] === SHELF) return "bottle";
  if (labels.length === 2 && labels[1] === "tell") return "floor";
  if (labels.length === 2 && labels[1] === "you") return "mask";
  return "place";
}

// The press keeps its view in the fragment.
export function viewToHash({ address = "", path = "", pile = null } = {}) {
  const p = String(path).replace(/^\/+/, "");
  return pile ? "#~" + pile + "/" + p : "#/" + address + "/" + p;
}
export function hashToView(hash) {
  const h = String(hash || "");
  const local = /^#~([^/]+)\/?(.*)$/.exec(h);
  const m = local || /^#\/([^/]*)\/?(.*)$/.exec(h);
  if (!m) return null;
  let path;
  try { path = decodeURIComponent(m[2]); } catch { return null; }
  if (path.split("/").includes("..")) return null;            // a view never climbs out of its bottle
  if (local) return isLabel(m[1]) ? { pile: m[1], path } : null;
  const address = normalizeAddress(m[1]);
  return address === null ? null : { address, path };
}
