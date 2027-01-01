// the Castle's inbound transport (Milestone: Origin, read-side).

import { pktLine, FLUSH, parseAdvertisement } from "./send-pack.mjs";
import { readPack } from "./unpack.mjs";
import { repo as newRepo } from "./repo.mjs";
import { parseCommit, parseTree, walkTree } from "./read.mjs";

const dec = new TextDecoder();
function concat(parts) {
  let n = 0; for (const p of parts) n += p.length;
  const out = new Uint8Array(n); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
function b64(s) { return typeof Buffer !== "undefined" ? Buffer.from(s, "utf8").toString("base64") : btoa(unescape(encodeURIComponent(s))); }
function authHeaders(cred) {
  if (!cred) return {};
  return { authorization: "Basic " + b64(`${cred.username || "x-access-token"}:${cred.token || cred}`) };
}
function gitUrl(url) { return url.replace(/\/$/, "").replace(/\.git$/, "") + ".git"; }

// The upload-request: want-list (caps on the first) + flush + done.
export function buildFetchRequest({ wants, capabilities = ["ofs-delta"] }) {
  if (!wants || !wants.length) throw new Error("fetch-pack: nothing to want");
  const parts = [];
  wants.forEach((w, i) => parts.push(pktLine(`want ${w}${i === 0 ? " " + capabilities.join(" ") : ""}\n`)));
  parts.push(FLUSH);
  parts.push(pktLine("done\n"));
  return concat(parts);
}

// Everything before the raw pack is pkt-line framed acknowledgements (NAK / ACK …).
export function stripToPack(bytes) {
  let i = 0;
  while (i + 4 <= bytes.length) {
    const len = parseInt(dec.decode(bytes.subarray(i, i + 4)), 16);
    if (Number.isNaN(len)) break;      // reached the raw packfile
    if (len === 0) { i += 4; continue; } // flush
    i += len;                           // skip an ack line
  }
  return bytes.subarray(i);
}

export async function discoverFetch({ url, credential, fetch = globalThis.fetch } = {}) {
  const res = await fetch(`${gitUrl(url)}/info/refs?service=git-upload-pack`, { headers: authHeaders(credential) });
  if (!res.ok) throw new Error(`info/refs HTTP ${res.status}`);
  return parseAdvertisement(new Uint8Array(await res.arrayBuffer()));
}

// Fetch a pack for the given wants and return the parsed objects (Map oid → {type, content}).
export async function fetchPack({ url, credential, wants, capabilities, inflate, fetch = globalThis.fetch } = {}) {
  const res = await fetch(`${gitUrl(url)}/git-upload-pack`, {
    method: "POST",
    headers: { ...authHeaders(credential), "content-type": "application/x-git-upload-pack-request",
               accept: "application/x-git-upload-pack-result" },
    body: buildFetchRequest({ wants, capabilities }),
  });
  if (!res.ok) throw new Error(`git-upload-pack HTTP ${res.status}`);
  const pack = stripToPack(new Uint8Array(await res.arrayBuffer()));
  return readPack(pack, { inflate });
}

// THE CASTLE: clone a downstream's full history into a fresh offline-origin repo().
export async function clone({ url, credential, inflate, fetch = globalThis.fetch, ref } = {}) {
  const adv = await discoverFetch({ url, credential, fetch });
  const names = ref ? [ref] : Object.keys(adv.refs);
  const wants = [...new Set(names.map((n) => adv.refs[n]).filter(Boolean))];
  if (!wants.length) throw new Error("clone: the remote advertised no refs to fetch");
  const { objects } = await fetchPack({ url, credential, wants, inflate, fetch });

  const r = newRepo();
  for (const [id, o] of objects) r.objects.set(id, o);          // import their objects as ours
  for (const n of names) if (adv.refs[n]) r.updateRef(n, adv.refs[n]);   // …and their refs/tips
  const head = names.includes("refs/heads/main") ? "refs/heads/main" : (names.find((n) => n.startsWith("refs/heads/")) || names[0]);
  if (head) r.setHead(head);
  return { repo: r, refs: adv.refs, head };
}

// THE TARGETED FETCH: pull exactly the already-known objects named by `oids`, no ref history, no siblings.
export async function fetchObjects({ url, credential, oids, inflate, fetch = globalThis.fetch } = {}) {
  if (!oids || !oids.length) throw new Error("fetch-pack: nothing to want");
  const { objects } = await fetchPack({ url, credential, wants: [...new Set(oids)], inflate, fetch });
  return objects;
}

// Convenience: fetch one already-known oid.
export async function fetchObject({ url, credential, oid, inflate, fetch = globalThis.fetch } = {}) {
  const objects = await fetchObjects({ url, credential, oids: [oid], inflate, fetch });
  return objects.get(oid) || null;
}

// THE SPARSE PATH WALK: pick up an index and extract a single file out of it, fetching only the tree object at each…
export async function fetchFileAt({ url, credential, commitOid, treeOid, path, inflate, fetch = globalThis.fetch } = {}) {
  if (!treeOid) {
    if (!commitOid) throw new Error("fetch-pack: need a commitOid or a treeOid");
    const commit = await fetchObject({ url, credential, oid: commitOid, inflate, fetch });
    if (!commit || commit.type !== "commit") throw new Error(`fetch-pack: ${commitOid} is not a commit`);
    treeOid = parseCommit(commit.content).tree;
  }
  const segments = path.split("/").filter(Boolean);
  if (!segments.length) throw new Error("fetch-pack: empty path");

  for (let i = 0; i < segments.length; i++) {
    const tree = await fetchObject({ url, credential, oid: treeOid, inflate, fetch });
    if (!tree || tree.type !== "tree") throw new Error(`fetch-pack: ${treeOid} is not a tree`);
    const entry = parseTree(tree.content).find((e) => e.name === segments[i]);
    if (!entry) return null;                              // the path doesn't exist at this commit

    if (i < segments.length - 1) {
      if (entry.mode !== "40000") return null;              // a file where a directory segment was expected
      treeOid = entry.oid;
      continue;
    }
    if (entry.mode === "40000") throw new Error(`fetch-pack: ${path} is a directory, not a file`);
    const blob = await fetchObject({ url, credential, oid: entry.oid, inflate, fetch });
    return blob ? { path, oid: entry.oid, content: blob.content, size: blob.content.length } : null;
  }
  return null;
}

// THE LISTING, NO BODIES (docs/atlas-index.md tier 2): recursively fetch just the TREE objects under a root tree.
export async function fetchTree({ url, credential, treeOid, inflate, fetch = globalThis.fetch } = {}) {
  const objects = new Map();
  let frontier = [treeOid];
  while (frontier.length) {
    const unseen = [...new Set(frontier)].filter((oid) => !objects.has(oid));
    if (!unseen.length) break;
    const fetched = await fetchObjects({ url, credential, oids: unseen, inflate, fetch });
    frontier = [];
    for (const oid of unseen) {
      const tree = fetched.get(oid);
      if (!tree || tree.type !== "tree") throw new Error(`fetch-pack: ${oid} is not a tree`);
      objects.set(oid, tree);
      for (const e of parseTree(tree.content)) if (e.mode === "40000") frontier.push(e.oid);
    }
  }
  return objects;
}

// Pick up an index and pull out every file under a path prefix, many at a time: list the tree.
export async function fetchFilesUnder({ url, credential, treeOid, prefix = "", inflate, fetch = globalThis.fetch } = {}) {
  const treeObjects = await fetchTree({ url, credential, treeOid, inflate, fetch });
  const matches = [...walkTree(treeObjects, treeOid)].filter((f) => f.path.startsWith(prefix));
  if (!matches.length) return [];
  const blobs = await fetchObjects({ url, credential, oids: matches.map((f) => f.oid), inflate, fetch });
  return matches.map((f) => {
    const b = blobs.get(f.oid);
    return { path: f.path, oid: f.oid, content: b ? b.content : null, size: b ? b.content.length : f.size };
  });
}
