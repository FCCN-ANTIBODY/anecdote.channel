// resolve the directory anecdote.channel publishes.

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { parseSites, parseRoot, parsePlaces, parseSan, wildcardFor, coveredBy, claimStatus, aliasConflicts,
         treeUnder, rowsUnder, placeName, monikerOf, APEX, tokenEnvFor } from "../directory.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TIMEOUT = 15000;

// The site describes itself: its own <title> IS the name. Not a fallback — the source.
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—" };
function decodeEntities(t) {
  return t
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}
function titleOf(html) {
  const m = /<title[^>]*>([^<]*)<\/title>/i.exec(html || "");
  return m ? decodeEntities(m[1]).trim().replace(/\s+/g, " ").slice(0, 90) : "";
}

// Whether a target permits being framed.
function providerOf(headers) {
  const server = (headers.get("server") || "").toLowerCase();
  const timing = (headers.get("server-timing") || "").toLowerCase();
  const edge = server.includes("cloudflare") ? "cloudflare" : server.split("/")[0] || "";
  // The edge is not always the origin.
  const origin =
    headers.get("x-github-request-id") ? "github" :
    headers.get("x-vercel-id") ? "vercel" :
    headers.get("x-nf-request-id") ? "netlify" :
    timing.includes("fastly") ? "fastly" : "";
  if (origin && edge && origin !== edge) return `${edge} → ${origin}`;
  return origin || edge || "unknown";
}

// WHAT A SITE IS, read from what it says it is.
const ROLES = ["journal", "tell", "atlas", "antidote"];

// A site's own claim about where it belongs: /NAME, one line, no scheme.
async function nameOf(host) {
  try {
    const res = await fetch(`https://${host}/NAME`, {
      signal: AbortSignal.timeout(TIMEOUT),
      headers: { "user-agent": "anecdote-directory (+https://anecdote.channel)" },
    });
    if (!res.ok) return "";
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct.includes("html")) return "";
    const body = (await res.text()).trim();
    if (!body || body.startsWith("<") || body.includes("\n")) return "";   // one line, or it is not NAME
    return body.replace(/^https?:\/\//, "").replace(/\/+$/, "").toLowerCase();
  } catch { return ""; }
}

async function rolesOf(host) {
  const found = [];
  const claims = new Set();
  await Promise.all(ROLES.map(async (role) => {
    try {
      const res = await fetch(`https://${host}/${role}.yml`, {
        method: "GET",
        signal: AbortSignal.timeout(TIMEOUT),
        headers: { "user-agent": "anecdote-directory (+https://anecdote.channel)" },
      });
      if (!res.ok) return;
      // A site that answers everything with a soft 404 page would otherwise read as every role at once.
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (ct.includes("html")) return;
      const body = (await res.text()).slice(0, 4000).trimStart();
      if (body.startsWith("<")) return;
      if (!/^\s*[a-z_][a-z0-9_-]*\s*:/mi.test(body)) return;   // must look like the declaration it claims to be
      found.push(role);
      // The declaration also carries the site's own claim about WHERE IT BELONGS.
      const m = /^\s*url:\s*["']?([^"'\s#]+)/mi.exec(body);
      if (m && m[1]) claims.add(m[1].replace(/\/+$/, ""));
    } catch { /* unreachable or timed out — no claim, no role */ }
  }));
  return {
    roles: ROLES.filter((r) => found.includes(r)),   // stable order, not resolution order
    claim: [...claims][0] || "",
  };
}

function framePolicy(headers) {
  const xfo = (headers.get("x-frame-options") || "").trim().toLowerCase();
  const csp = headers.get("content-security-policy") || "";
  const fa = /frame-ancestors([^;]*)/i.exec(csp);
  if (xfo) return xfo;                                  // deny / sameorigin
  if (fa) return `frame-ancestors:${fa[1].trim()}`;
  return "unset";                                       // permitted by silence — NOT by agreement
}

// `where` is a full URL for a shell target.
async function probe(where) {
  const url = where.includes("://") ? where : `https://${where}/`;
  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT),
      headers: { "user-agent": "anecdote-directory (+https://anecdote.channel)" },
    });
    // SHIELDED: live, but behind a bot challenge, so nothing about it can be read.
    if (res.status === 403 || res.status === 503) {
      const body = (await res.text()).slice(0, 600).toLowerCase();
      const cf = (res.headers.get("server") || "").toLowerCase().includes("cloudflare");
      if (cf && /just a moment|checking your browser|cf-browser-verification|challenge/.test(body)) {
        return { served: false, shielded: true, status: res.status, provider: providerOf(res.headers) };
      }
    }
    if (!res.ok) return { served: false, status: res.status };
    return { served: true, status: res.status, title: titleOf(await res.text()),
             frames: framePolicy(res.headers), provider: providerOf(res.headers) };
  } catch (e) {
    return { served: false, status: 0, error: e.name === "TimeoutError" ? "timeout" : "unreachable" };
  }
}

// Where a shell POINTS, resolved from the repository rather than typed here.
async function resolveFromRepo(repo) {
  const [owner] = repo.split("/");
  const token = process.env[tokenEnvFor(owner)] || process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  const headers = { accept: "application/vnd.github+json", "user-agent": "anecdote-directory" };
  if (token) headers.authorization = `Bearer ${token}`;
  const get = async (path) => {
    try {
      const res = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(TIMEOUT) });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  };
  const meta = await get(`/repos/${repo}`);
  if (!meta) return { ok: false };
  if (meta.has_pages) {
    const pages = await get(`/repos/${repo}/pages`);
    if (pages?.cname) return { ok: true, url: `https://${pages.cname}/`, via: "pages cname" };
  }
  if (meta.homepage) return { ok: true, url: meta.homepage, via: "repo homepage" };
  return { ok: true, url: "", via: "repo names no homepage" };
}

async function main() {
  const check = process.argv.includes("--check");
  const cfg = readFileSync(join(ROOT, "config/sites.txt"), "utf8");
  const entries = parseSites(cfg);
  const root = parseRoot(cfg);
  const places = parsePlaces(cfg);
  const san = parseSan(readFileSync(join(ROOT, "config/san-list.txt"), "utf8"));

  // Reject a bad alias where the name is minted, not where it is read.
  const aliasProblems = aliasConflicts(entries);
  if (aliasProblems.length) {
    console.error("\nconfig/sites.txt — was: conflicts:");
    for (const p of aliasProblems) console.error(`  ${p}`);
    process.exit(1);
  }

  const sites = [];
  for (const e of entries) {
    const p = await probe(e.host);
    const decl = p.served ? await rolesOf(e.host) : { roles: [], claim: "" };
    const roles = decl.roles;
    // NAME is the address; a role file's url: is the transitional fallback for a site that has not adopted it yet.
    const named = p.served ? await nameOf(e.host) : "";
    const claim = named || decl.claim;
    // A shell is judged by its TARGET.
    let target = e.to;
    let via = e.to ? "config" : "";
    if (!target && e.repo) {
      const r = await resolveFromRepo(e.repo);
      if (r.ok && r.url) { target = r.url; via = r.via; }
      else if (r.ok) via = r.via;
    }
    const t = target ? await probe(target) : null;
    // A shell's target can declare the canonical name it is heading for.
    const tDecl = t?.served ? await rolesOf(new URL(target).hostname) : { roles: [], claim: "" };
    const site = {
      host: e.host,
      leaf: e.host.split(".")[0],           // the label at this level — a category with one thing in it
      roles,                                // what it says it is; [] is a fact, not a failure
      was: e.was,                           // former hosts, carried forward so a move is legible
      claim,                                // where it says it belongs
      claimFrom: named ? "NAME" : decl.claim ? "role url:" : "",
      claimStatus: claimStatus(claim, e.host),
      draft: e.draft,
      system: e.system,
      served: p.served,
      // THE NAME COMES FROM THE THING ITSELF.
      label: p.title || e.label || t?.title || e.host.split(".")[0],
      labelFrom: p.title ? "its own title" : e.label ? "config" : t?.title ? "target title" : "leaf",
      note: "",
    };
    if (target) {
      site.to = target;
      site.via = via;
      site.leaves = true;                     // the renderer must say so, every time
      site.targetLive = Boolean(t && (t.served || t.shielded));
      site.targetShielded = Boolean(t?.shielded);
      site.targetFrames = t?.frames || "unknown";
      site.targetProvider = t?.provider || "unknown";
      site.targetRoles = tDecl.roles;
      site.targetClaim = tDecl.claim;
      // The site claiming the very name we list it under is the handshake.
      if (tDecl.claim) {
        const claimed = tDecl.claim.replace(/^https?:\/\//, "").replace(/\/+$/, "");
        site.claimsThisName = claimed === e.host;
        if (!site.claimsThisName) site.note = `declares ${claimed} — listed at ${e.host}`;
      }
      // Link the canonical name once it answers (it redirects out).
      site.href = p.served ? `https://${e.host}/` : target;
      if (t?.shielded) site.note = "shielded — live, but a challenge blocks reading it";
      else if (!t?.served) site.note = "target not answering";
      else if (!p.served) site.note = "no canonical name yet — links out directly";
    }
    if (!p.served && !target) {
      site.note = p.error || `HTTP ${p.status}`;
    }
    sites.push(site);
  }
  sites.sort((a, b) => a.host.localeCompare(b.host));

  // Every listed host is checked for TLS coverage, draft included.
  const uncovered = sites.filter((s) => !coveredBy(s.host, san));
  // A reserved place needs its wildcard the day it is claimed.
  const uncoveredPlaces = places.filter((p) => !san.includes(`*.${p}`));

  for (const s of sites) {
    const mark = s.leaves ? (s.targetShielded ? "shd" : s.targetLive ? "out" : "—") : s.served ? "ok" : "—";
    const cl = s.claimStatus === "agrees" ? "✓claim" : s.claimStatus === "elsewhere" ? "!claim" : "";
    const tail = [s.system ? "(system)" : "", s.draft ? "(draft)" : "",
                  cl, s.via && s.via !== "config" ? `via ${s.via}` : "", s.note].filter(Boolean).join("  ");
    console.log(`  ${mark.padEnd(3)} ${s.host.padEnd(48)} ${s.label}${tail ? "   " + tail : ""}`);
  }

  if (uncoveredPlaces.length) {
    console.error(`\nReserved places with no wildcard — a name held without coverage is held in name only:`);
    for (const p of uncoveredPlaces) console.error(`  ${p}   add: *.${p}`);
    process.exit(1);
  }

  if (uncovered.length) {
    console.error(`\nNot covered by config/san-list.txt — visitors would get a TLS error:`);
    for (const s of uncovered) console.error(`  ${s.host}   add: ${wildcardFor(s.host)}`);
    process.exit(1);
  }

  if (check) { console.log("\ncheck only — nothing written"); return; }

  // No timestamp on purpose: an unchanged re-run must produce no diff, so the committing workflow stays quiet.
  const published = sites.filter((s) => !s.draft && !s.system).filter((s) => !s.leaves || s.targetLive);
  const tree = treeUnder(root, published);
  const seen = new Set(tree.map((p) => p.host));
  const empty = places.filter((h) => !seen.has(h) && h.endsWith(`.${root}`))
    .map((h) => ({ host: h, site: null, children: [] }));
  const listing = [...tree, ...empty]
    .sort((a, b) => a.host.localeCompare(b.host))
    .map((place) => ({
      host: place.host,
      name: placeName(place.host),
      rows: rowsUnder(place).map((row) => ({
        category: row.category,
        entries: row.entries.map((e) => ({
          host: e.host,
          was: e.site.was || [],
          name: e.site.label || monikerOf(e.site, place.host),
          href: e.site.leaves ? e.site.href : `https://${e.host}/`,
          linked: Boolean(e.site.served || e.site.leaves),
          leaves: Boolean(e.site.leaves),
          shielded: Boolean(e.site.targetShielded),
          dest: e.site.leaves ? "://" + new URL(e.site.href).hostname : "",
          also: (e.site.roles || []).filter((r) => r !== row.category).join(" · "),
        })),
      })),
    }));

  const payload = { apex: APEX, root, places, sites, listing };
  // One file, fetched by the page at runtime. There is no build to feed.
  writeFileSync(join(ROOT, "sites.json"), JSON.stringify(payload, null, 2) + "\n");

  // What this actually costs, every run.
  const used = san.length;
  const placeSet = new Set(places);
  let placeWildcards = 0, categoryWildcards = 0;
  for (const h of san) {
    if (!h.startsWith("*.")) continue;
    const rest = h.slice(2);
    if (placeSet.has(rest)) placeWildcards++;                       // *.<place>
    else if (placeSet.has(rest.split(".").slice(1).join("."))) categoryWildcards++;  // *.<category>.<place>
  }
  const left = 50 - used;
  console.log(`\nwrote sites.json (${sites.length} entries across ${places.length} places)`);
  console.log(`SAN: ${used}/50 — ${placeWildcards} place, ${categoryWildcards} category, ` +
              `${used - placeWildcards - categoryWildcards} structural. ${left} left.`);
  console.log(`     a place costs 1 whether it holds one site or forty. A CATEGORY costs 1 per` +
              ` place it is used in — even with one occupant, because the five-part slot is`);
  console.log(`     reserved for civic nodes and an occupant is therefore always at six. That is` +
              ` the multiplicative term: places x categories-in-use.`);
  // Say where the ceiling actually is, in the shape it will arrive in, rather than leaving it to be discovered…
  const cats = new Set();
  for (const h of san) {
    if (!h.startsWith("*.")) continue;
    const rest = h.slice(2);
    if (!placeSet.has(rest) && placeSet.has(rest.split(".").slice(1).join("."))) cats.add(rest.split(".")[0]);
  }
  const k = Math.max(1, cats.size);
  console.log(`     at ${cats.size} distinct categor${cats.size === 1 ? "y" : "ies"} in use, ` +
              `~${Math.floor(left / (1 + k))} more places fit.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((e) => { console.error(e.message); process.exit(1); });
}
