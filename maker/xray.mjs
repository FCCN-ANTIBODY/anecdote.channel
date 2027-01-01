// X-ray lines, and finding them again. The line format is
// library.anecdote.channel xray/scopes.py's; the words are civic-node lab/photo's.
import { build } from "../composer/anecdote.mjs";

const part = (v) => String(v).trim().split(/\s+/).join(" ").replace(/\./g, "..");
export const line = (...ps) => ps.filter((p) => p != null && String(p).trim() !== "").map(part).join(".");
export const parts = (ln) => ln.replace(/\.\./g, "\0").split(".").map((p) => p.replace(/\0/g, "."));
const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Every word asked for is in there somewhere. The last may still be being typed. */
export function finds(asked, lines) {
  const q = words(asked), has = lines.flatMap((ln) => words(parts(ln).join(" ")));
  return q.every((w, i) => has.some((h) => (i === q.length - 1 ? h.startsWith(w) : h === w)));
}

export const linesOf = (rec) => Object.values(rec?.readers ?? {}).flatMap((r) => r.lines);

export const gpsLines = ({ lat, lon, acc }, by) => [line("gps", "at", lat.toFixed(6), lon.toFixed(6)),
  ...(acc > 0 ? [line("gps", "within", Math.ceil(acc), "meters")] : []), ...(by ? [line("gps", "by", by)] : [])];
export function gpsOf(lines) {
  const p = lines.map(parts).find((x) => x[0] === "gps" && x[1] === "at");
  return p && { lat: Number(p[2]), lon: Number(p[3]) };
}

/** A post as anecdote/v1: its words, then for each photo a receipt and what was read. The photos stay here. */
export async function envelope(post, recs) {
  const all = [...post.lines, ...recs.flatMap(linesOf)];
  const first = all.map(parts).find((p) => p[0] === "read" || p[0] === "link");
  const a = await build({ to: { id: "here", kind: "cache" }, label: "", text: post.text || first?.at(-1) || "a photo" });
  if (post.lines.length) a.body.push({ kind: "text", text: post.lines.join("\n"), label: "x-ray" });
  for (const r of recs) {
    const hash = `sha256:${r.hash}`, source = `taken by whoever made this, ${post.at}`;
    a.body.push({ kind: "ref", mediaType: r.type || "application/octet-stream", hash, source, receipt: { schema: "anecdote.receipt/v1", hash, source } });
    if (linesOf(r).length) a.body.push({ kind: "text", text: linesOf(r).join("\n"), label: "x-ray" });
  }
  return a;
}
