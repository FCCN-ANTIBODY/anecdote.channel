// the "project" face: mint a poll's QR from an anecdote.poll/v1 object.

const te = new TextEncoder();
const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

// crypto.subtle is Elevated-only (a data: chamber's null origin has none) — same stance as git-enough SHA-1.
function subtle() {
  const s = globalThis.crypto && globalThis.crypto.subtle;
  if (!s) throw new Error("qr-mint: needs crypto.subtle (runs Elevated, never in a data: chamber)");
  return s;
}

// HMAC-SHA256(keyStr, msgStr) -> lowercase hex. keyStr is used as raw UTF-8 bytes (matches openssl -hmac).
export async function hmacHex(keyStr, msgStr) {
  const key = await subtle().importKey("raw", te.encode(keyStr), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await subtle().sign("HMAC", key, te.encode(msgStr)));
}

// The authorization token, byte-identical to tl_token.
export async function mintToken(secret, pile, poll, round) {
  const kPile = await hmacHex(secret, "qr:" + pile);
  return hmacHex(kPile, `tok:${pile}:${poll}:${round}`);
}

// RFC 3986 unreserved-only percent-encoding, matching jq @uri.
const enc = (s) => encodeURIComponent(String(s)).replace(/[!'()*]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase());

// The canonical signing preimage (tl_qr_canon): drop the provenance metadata.
export function qrCanon(pairs) {
  return pairs.filter((p) => !/^(sig|kid|post|submit|sealed)=/.test(p)).slice().sort().join("\n");
}

// Assemble the QR URL from an anecdote.poll/v1 object, byte-compatible with bin/qr.
export async function mintQR(poll, { secret, domain = "https://tell.anecdote.channel", repo, asker = "",
                                     mode = "comment", canonical = "", run, sign } = {}) {
  if (!secret) throw new Error("qr-mint: minting needs the pile's TELL_QR_SECRET (you run the Tell)");
  if (!poll || !poll.pile || !poll.poll) throw new Error("qr-mint: need a poll object with pile + poll");
  if (mode === "issue") throw new Error("qr-mint: mode=issue is retired — mint against the poll's canonical issue (comment mode); an answer with no public thread is held and carried through the mesh");
  if (mode !== "comment") throw new Error(`qr-mint: mode must be comment (got: ${mode})`);
  const round = String((poll.lifecycle && poll.lifecycle.round) ?? 1);
  const tok = await mintToken(secret, poll.pile, poll.poll, round);
  const runId = run || tok.slice(0, 12);       // default run tag: stable per (pile,poll,round), like bin/qr
  const pairs = [
    `pile=${enc(poll.pile)}`, `poll=${enc(poll.poll)}`, `round=${enc(round)}`, `tok=${tok}`,
    `type=${enc(poll.type || "open")}`, `mode=${enc(mode)}`, `run=${enc(runId)}`,
  ];
  if (canonical) pairs.push(`canonical=${enc(canonical)}`);
  if (asker) pairs.push(`asker=${enc(asker)}`);
  if (poll.text) pairs.push(`q=${enc(poll.text)}`);
  if (poll.options && poll.options.length) pairs.push(`opts=${enc(poll.options.join(","))}`);
  if (poll.guidance) pairs.push(`guidance=${enc(poll.guidance)}`);
  if (repo) pairs.push(`repo=${enc(repo)}`);
  const canon = qrCanon(pairs);                // the preimage — over the base pairs, before sig/kid
  const out = { tok, round, run: runId, canon };
  if (sign && sign.identity) {
    const { signCanon } = await import("./qr-sign.mjs");
    const s = await signCanon(canon, sign.identity, { namespace: sign.namespace });
    pairs.push(`sig=${enc(s.sig)}`, `kid=${enc(s.kid)}`);   // appended after the preimage, like bin/qr
    out.sig = s.sig; out.kid = s.kid;
  }
  out.pairs = pairs;
  out.url = `${domain}/?${pairs.join("&")}`;
  return out;
}

// Mint as a probe-line capability. Rung 1 (one confirm per mint — a QR is a shareable authorization).
export function qrMintOps({ secret, domain, repo, identity, namespace } = {}) {
  if (!secret) throw new Error("qr-mint ops: need the pile's QR secret (Elevated-held)");
  const sign = identity ? { identity, namespace } : undefined;   // sign QRs with the device key if given
  return {
    "poll.mint": async (input, api) => {
      const r = await mintQR((input && input.poll) || {}, { secret, domain, repo, sign,
        asker: input && input.asker, mode: input && input.mode, canonical: input && input.canonical, run: input && input.run });
      api.emit({ url: r.url, tok: r.tok, round: r.round, run: r.run, kid: r.kid || null });
    },
  };
}
