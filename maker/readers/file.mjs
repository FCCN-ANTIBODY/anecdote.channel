import { line } from "../xray.mjs";

const TYPES = [["jpeg", [0xff, 0xd8, 0xff]], ["png", [0x89, 0x50, 0x4e, 0x47]], ["gif", [0x47, 0x49, 0x46, 0x38]], ["tiff", [0x49, 0x49, 42, 0]], ["tiff", [0x4d, 0x4d, 0, 42]]];

export function format(b) {
  const hit = TYPES.find(([, sig]) => sig.every((x, i) => b[i] === x));
  if (hit) return hit[0];
  const at = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  if (at(0, 4) === "RIFF" && at(8, 4) === "WEBP") return "webp";
  if (at(4, 4) === "ftyp") return /avi[fs]/.test(at(8, 24)) ? "avif" : /hei|hev|mif1|msf1/.test(at(8, 24)) ? "heic" : null;
  return null;
}

export const file = { name: "file", v: 1, of: "file", read: ({ bytes }) => (format(bytes) ? ["kind.photo", line("format", format(bytes))] : ["kind.unknown"]) };
