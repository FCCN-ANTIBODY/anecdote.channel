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

/** `at` is a spot. Past 100 meters it is `near`, with no more digits than the fix can hold. */
export function gpsLines({ lat, lon, acc }, by) {
  const near = acc > 100, d = near ? Math.max(0, 5 - Math.floor(Math.log10(acc))) : 6;
  return [line("gps", near ? "near" : "at", lat.toFixed(d), lon.toFixed(d)),
    acc > 0 ? line("gps", "within", Math.ceil(acc), "meters") : "gps.within.unstated", ...(by ? [line("gps", "by", by)] : [])];
}
export function gpsOf(lines) {
  const all = lines.map(parts).filter((x) => x[0] === "gps"), p = all.find((x) => x[1] === "at" || x[1] === "near");
  return p && { lat: Number(p[2]), lon: Number(p[3]), acc: Number(all.find((x) => x[1] === "within")?.[2]) || undefined };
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
