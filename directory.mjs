// the shape of the directory anecdote.channel publishes.

export const APEX = "anecdote.channel";

// --- pure core (importable by the tests; no network, no fs) -------------------------------

// One hostname per line, optional flags, optional `= label`. Blank lines and `#` comments ignored.
export function parseSites(text) {
  const out = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line || line.startsWith("@")) continue;          // `@directive` lines are not sites
    const [lhs, ...labelParts] = line.split("=");
    const label = labelParts.join("=").trim();
    const parts = lhs.trim().split(/\s+/);
    const host = parts.shift();
    if (!host.includes(".")) throw new Error(`sites.txt: expected a hostname, got "${host}"`);
    const repo = (parts.find((p) => p.startsWith("repo:")) || "").slice(5);
    const to = (parts.find((p) => p.startsWith("to:")) || "").slice(3);
    // Names this entry USED to answer at.
    const was = parts.filter((p) => p.startsWith("was:")).map((p) => p.slice(4).toLowerCase());
    const flags = parts.filter((p) => !/^(repo|to):/.test(p));
    out.push({
      host: host.toLowerCase(),
      draft: flags.includes("draft"),       // held back entirely
      system: flags.includes("system"),     // validated, never published — infrastructure, not a destination
      label: label || "",
      repo,
      to,                                   // a SHELL: we assert the name, it points somewhere we do not run
      was,                                  // former hosts; a consumer can say "renamed to X", not "dead"
    });
  }
  return out;
}

// One hostname per line; comments/blanks ignored; lowercased and de-duplicated.
export function parseSan(text) {
  const out = new Set();
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim().toLowerCase();
    if (line) out.add(line);
  }
  return [...out];
}

// A TLS wildcard matches EXACTLY ONE label: *.a.b covers x.a.b but never x.y.a.b.
export function wildcardFor(host) {
  const parent = host.split(".").slice(1).join(".");
  return parent ? `*.${parent}` : null;
}

export function coveredBy(host, san) {
  const h = host.toLowerCase();
  if (san.includes(h)) return true;
  const w = wildcardFor(h);
  return w ? san.includes(w) : false;
}

// Every ancestor of a host up to (and including) the apex — the levels the directory can have.
export function ancestorsOf(host, apex = APEX) {
  const out = [];
  let cur = host;
  while (cur && cur !== apex && cur.endsWith(`.${apex}`)) {
    cur = cur.split(".").slice(1).join(".");
    out.push(cur);
  }
  return out;
}

// Build the tree beneath `root` from a flat host list.
export function treeUnder(root, sites) {
  const served = new Map(sites.filter((s) => s.host).map((s) => [s.host, s]));
  const suffix = `.${root}`;
  const children = new Map();
  for (const s of sites) {
    if (!s.host || s.host === root || !s.host.endsWith(suffix)) continue;
    const rest = s.host.slice(0, -suffix.length);          // labels below root
    const label = rest.split(".").pop();                   // the ONE hop down
    const childHost = `${label}${suffix}`;
    if (!children.has(childHost)) children.set(childHost, []);
    children.get(childHost).push(s);
  }
  return [...children.keys()].sort().map((host) => ({
    host,
    site: served.get(host) || null,        // null => a grouping level nobody serves (yet)
    children: treeUnder(host, sites),
  }));
}

// THREE KINDS OF ENTRY, and the difference is who runs the thing at the end of the name.

// HOW A LISTING IS LAID OUT. A place heading sits flush left.
export const ROLE_ORDER = ["journal", "tell", "atlas", "antidote"];

// A host under a place carries at most two meaningful labels: <moniker>.<category>.<place>…
export function categoryOf(site, placeHost = "") {
  const roles = site?.roles || [];
  for (const r of ROLE_ORDER) if (roles.includes(r)) return r;
  const host = site?.host || "";
  if (placeHost && host.endsWith(`.${placeHost}`)) {
    const below = host.slice(0, -(placeHost.length + 1)).split(".");
    return below[below.length - 1];          // the label sitting on the place
  }
  return site?.leaf || "";
}

// The name a thing goes by inside its category — the label furthest from the place.
export function monikerOf(site, placeHost = "") {
  const host = site?.host || "";
  if (placeHost && host.endsWith(`.${placeHost}`)) {
    return host.slice(0, -(placeHost.length + 1)).split(".")[0];
  }
  return site?.leaf || "";
}

export function rowsUnder(placeNode) {
  const entries = [];
  for (const child of placeNode.children) entries.push(...flatten(child));
  const byCategory = new Map();
  for (const e of entries) {
    const c = categoryOf(e.site, placeNode.host);
    if (!byCategory.has(c)) byCategory.set(c, []);
    byCategory.get(c).push(e);
  }
  return [...byCategory.entries()]
    .sort((a, b) => {
      // Declared roles first, in their own order; everything uncategorised after, alphabetically.
      const ra = ROLE_ORDER.indexOf(a[0]), rb = ROLE_ORDER.indexOf(b[0]);
      if (ra !== -1 || rb !== -1) return (ra === -1 ? 99 : ra) - (rb === -1 ? 99 : rb);
      return a[0].localeCompare(b[0]);
    })
    .map(([category, es]) => ({ category, entries: es }));
}

function flatten(node) {
  const out = node.site ? [node] : [];
  for (const c of node.children) out.push(...flatten(c));
  return out;
}

// A place label as a person writes it: `fort-collins` is a DNS label, "Fort Collins" is a place.
export function placeName(host) {
  return host.split(".")[0].split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

// `@place <host>` — a place RESERVED before anything is in it.
export function parsePlaces(text) {
  const out = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = /^@place\s+(\S+)$/.exec(line);
    if (m) out.push(m[1].toLowerCase());
  }
  return out;
}

// `@root <host>` — which level the APEX lists.
export function parseRoot(text, apex = APEX) {
  for (const raw of text.split("\n")) {
    const line = raw.replace(/#.*$/, "").trim();
    const m = /^@root\s+(\S+)$/.exec(line);
    if (m) return m[1].toLowerCase();
  }
  return apex;
}

// Per-owner credential lookup. One secret PER OWNER, named by convention.
export function tokenEnvFor(owner) {
  return "SITES_TOKEN_" + owner.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
}

// A site's claim about where it belongs, compared with where we list it.
export function claimStatus(claim, host) {
  if (!claim) return "unclaimed";
  const c = claim.replace(/^https?:\/\//, "").replace(/\/+$/, "").toLowerCase();
  return c === host.toLowerCase() ? "agrees" : "elsewhere";
}

// WHICH PARTS OF AN ENTRY EXIST.
export function entryParts(e) {
  const linked = Boolean(e && e.linked);
  return {
    link: linked,
    soon: !linked,
    also: Boolean(e && e.also),
    out: Boolean(e && e.leaves),
  };
}

// WHAT `was:` MUST NEVER BE ALLOWED TO SAY.
export function aliasConflicts(entries) {
  const problems = [];
  const current = new Set(entries.map((e) => e.host));
  const claimedBy = new Map();

  for (const e of entries) {
    for (const old of e.was || []) {
      // 1. The same former name claimed by two entries.
      if (claimedBy.has(old) && claimedBy.get(old) !== e.host) {
        problems.push(`${old} is listed as a former name of BOTH ${claimedBy.get(old)} and ${e.host}`);
      }
      claimedBy.set(old, e.host);

      // 2. A former name that someone is using NOW.
      if (current.has(old)) {
        problems.push(`${old} is a former name of ${e.host} AND a current host — a vacated name must never be reused`);
      }

      // 3. Naming yourself. Harmless but meaningless, and it makes --moves report a rename that never happened.
      if (old === e.host) problems.push(`${e.host} lists itself as a former name`);
    }
  }
  return problems;
}
