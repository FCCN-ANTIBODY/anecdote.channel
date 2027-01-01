// The colours that stand out, by name, most of it first. Greys, and the browns of ground and dry grass, are only said when nothing else is.
import { line } from "../xray.mjs";
import { pixels } from "../lens.mjs";

export function name(r, g, b) {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), c = hi - lo;
  if (hi < 45) return "black";
  if (c < 28 || c / hi < .18) return hi > 205 ? "white" : "gray";
  const h = (hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4) * 60;
  if (h >= 12 && h < 65 && c / hi < .72) return "brown";
  return h < 12 || h >= 345 ? "red" : h < 42 ? "orange" : h < 68 ? "yellow" : h < 165 ? "green" : h < 200 ? "teal" : h < 255 ? "blue" : h < 290 ? "purple" : "pink";
}

export function colors({ data }) {
  const n = {}, all = data.length / 4;
  for (let i = 0; i < data.length; i += 4) { const k = name(data[i], data[i + 1], data[i + 2]); n[k] = (n[k] ?? 0) + 1; }
  const most = Object.entries(n).sort((a, b) => b[1] - a[1]), plain = ["black", "white", "gray", "brown"];
  const loud = most.filter(([k, v]) => !plain.includes(k) && v / all > .015).slice(0, 3);
  return (loud.length ? loud : most.slice(0, 1)).map(([k]) => line("color", k));
}

export const color = { name: "color", v: 1, of: "image", read: ({ img }) => colors(pixels(img, 0, 0, img.naturalWidth, img.naturalHeight, 160 / Math.max(img.naturalWidth, img.naturalHeight))) };
