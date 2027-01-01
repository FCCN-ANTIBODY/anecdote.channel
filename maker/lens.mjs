// A photo as this browser can draw it, and its pixels put to the readers that need a while, in a worker.
import { reading } from "./reading.mjs";

const load = (blob) => new Promise((ok) => {
  const img = new Image(), url = URL.createObjectURL(blob);
  img.onload = () => ok(img); img.onerror = () => { URL.revokeObjectURL(url); ok(null); };
  img.src = url;
});

/** A raw file opens by the largest JPEG inside it. */
export async function picture(blob, bytes) {
  const whole = await load(blob);
  if (whole) return whole;
  let best = null;
  for (let i = 0, tries = 0; tries < 8 && (i = bytes.indexOf(0xff, i)) >= 0; i++) {
    if (bytes[i + 1] !== 0xd8 || bytes[i + 2] !== 0xff) continue;
    tries++;
    const img = await load(new Blob([bytes.subarray(i)], { type: "image/jpeg" }));
    if (img && img.naturalWidth > (best?.naturalWidth ?? 0)) best = img;
  }
  return best;
}

/** Redrawn, so nothing the camera wrote goes with it. */
export function copy(img, size) {
  const k = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob(ok, "image/jpeg", .85));
}

export function pixels(img, x, y, w, h, scale, turn) {
  const W = w * scale, H = h * scale, side = Math.ceil((W + H) * Math.SQRT1_2), c = document.createElement("canvas");
  c.width = turn ? side : Math.round(W); c.height = turn ? side : Math.round(H);
  const g = c.getContext("2d", { willReadFrequently: true });
  if (turn) { g.fillStyle = "#888"; g.fillRect(0, 0, side, side); g.translate(side / 2, side / 2); g.rotate(Math.PI / 4); g.translate(-W / 2, -H / 2); }
  g.drawImage(img, x, y, w, h, 0, 0, W, H);
  const { data, width, height } = g.getImageData(0, 0, c.width, c.height);
  return { data, width, height };
}

const found = new WeakMap();
/** What the browser's own reader finds, where there is one. */
export function native(img) {
  if (!found.has(img)) found.set(img, (async () => { try { return await new BarcodeDetector().detect(img); } catch { return []; } })());
  return found.get(img);
}

const waiting = new Map();
let worker = null, count = 0;
try {
  worker = new Worker(new URL("./lens.worker.mjs", import.meta.url), { type: "module" });
  worker.onmessage = ({ data }) => { waiting.get(data.n)?.ok(data.got); waiting.delete(data.n); };
  worker.onerror = () => { worker = null; for (const w of waiting.values()) w.ok(reading(w.job)); waiting.clear(); };
} catch { /* no module workers: read it here */ }

function ask(kind, img, ...at) {
  const job = { n: ++count, kind, look: pixels(img, ...at), turned: kind === "qr" ? pixels(img, ...at, true) : null }; // an eighth round, where the decoder is weakest
  if (!worker) return new Promise((ok) => setTimeout(() => ok(reading(job))));
  return new Promise((ok) => { waiting.set(job.n, { ok, job }); worker.postMessage(job); });
}

/** The whole photo small, then larger, then in overlapping pieces, until something is read. */
export async function overall(img, kind) {
  const W = img.naturalWidth, H = img.naturalHeight, side = Math.max(W, H);
  for (const size of [1000, 2000, ...(kind === "bars" ? [4000] : [])]) {
    const got = await ask(kind, img, 0, 0, W, H, Math.min(1, size / side));
    if (got?.length) return got;
    if (side <= size) break;
  }
  if (kind === "bars") return [];
  const scale = Math.min(1, 4000 / side), tile = 1000 / scale;
  for (let y = 0; y < H; y += tile * .6) for (let x = 0; x < W; x += tile * .6) {
    const w = Math.min(tile, W - x), h = Math.min(tile, H - y);
    if (w < tile * .4 && x || h < tile * .4 && y) continue;
    const got = await ask(kind, img, x, y, w, h, scale);
    if (got) return got;
  }
  return null;
}
