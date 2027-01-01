// THE WRITE GESTURE: say a thing once, with an object attached, and strike a sheet.

import { prepare } from "../composer/route.mjs";
import { build, defaultHash } from "../composer/anecdote.mjs";
import { sign, canonicalize } from "../composer/sign.mjs";
import { packTransfer } from "../composer/transfer.mjs";

const te = new TextEncoder();
const hex = (h) => h.replace(/^sha256:/, "");

// object: { name, mediaType, bytes: Uint8Array|string, source? } | null about: { source, bytes, mediaType? } | null.
export async function strike({ text, object = null, about = null, pile, identity, nonce } = {}) {
  if (!pile || !pile.id) throw new Error("bench: name the pile this prints into");
  if (!identity) throw new Error("bench: signing happens on this device — an identity is required");
  const dest = { id: pile.id, kind: "pile", url: pile.url };
  const routed = prepare(text, dest);                                  // routed, never blocked: a pile of your own excludes nothing
  const attachments = object ? [{
    mediaType: object.mediaType || "application/octet-stream",
    bytes: object.bytes,
    source: object.source || ("attached on this device: " + (object.name || "unnamed")),
    pile: pile.id,
    include: false,                                                    // the pile holds the bytes; the anecdote carries the receipt
  }] : [];
  if (about && about.source && about.bytes != null) {
    attachments.push({ mediaType: about.mediaType || "text/plain", bytes: about.bytes, source: about.source, include: false });
  }
  const anecdote = await build(routed, attachments);
  const signed = await sign(anecdote, identity, nonce ? { nonce } : {});
  const canonical = canonicalize(signed);
  const id = await defaultHash(te.encode(canonical));

  const sheets = [{ path: "anecdotes/" + hex(id).slice(0, 16) + ".json", content: canonical + "\n" }];
  if (object) {
    const ref = anecdote.body[1];
    sheets.push({ path: "objects/" + hex(ref.hash), content: typeof object.bytes === "string" ? te.encode(object.bytes) : object.bytes });
  }
  const transfer = await packTransfer("anecdote", canonical, identity);
  return { id, label: anecdote.label, anecdote, signed, sheets, transfer };
}

// The pile's own front page: an index.md that lists what was printed, newest first.
export function frontPage(pileId, entries) {
  const lines = ["# " + pileId, "", entries.length + (entries.length === 1 ? " sheet" : " sheets") + " printed on this device.", ""];
  for (const e of entries) lines.push("- [" + (e.label || e.text || "untitled").replace(/[\[\]]/g, "") + "](" + e.path + ")" + (e.object ? " — with " + e.object : ""));
  return lines.join("\n") + "\n";
}
