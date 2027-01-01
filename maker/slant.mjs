// Copied from estray lib/slant.mjs at 24cfb47; only its imports differ.
// Reads a code photographed at a slant. vendor/qr-decode.mjs takes the fourth corner to be where a flat-on view would put
// it. This one looks for it, by how well the code's fixed marks line up.
import { ALIGN } from '../composer/qr-encode.mjs';
import { _lens, decodeImage, decodeMatrix } from '../composer/qr-decode.mjs';

const { toGray, binarize, findFinders, quadToQuad, apply } = _lens;

/** The marks every code of this size has, away from its corners: [column, row, dark]. */
function marks(dim) {
  const out = [], at = ALIGN[(dim - 17) / 4] ?? [];
  for (let i = 8; i < dim - 8; i++) out.push([i, 6, i % 2 ? 0 : 1], [6, i, i % 2 ? 0 : 1]);
  for (const x of at) for (const y of at) {
    if ((x < 9 && y < 9) || (x < 9 && y > dim - 9) || (x > dim - 9 && y < 9)) continue;
    for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) out.push([x + u, y + v, Math.max(Math.abs(u), Math.abs(v)) === 1 ? 0 : 1]);
  }
  return out;
}

/** The three corner squares, as [top left, top right, bottom left], likeliest first. */
function corners(found) {
  const f = found.slice(0, 8), out = [];
  for (const a of f) for (const b of f) for (const c of f) {
    const [x1, y1, x2, y2] = [b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y], l1 = Math.hypot(x1, y1), l2 = Math.hypot(x2, y2);
    if (!(x1 * y2 - y1 * x2 > 0)) continue;
    const off = Math.abs(x1 * x2 + y1 * y2) / (l1 * l2) + Math.abs(l1 - l2) / Math.max(l1, l2) + Math.abs(Math.log(b.m / a.m)) + Math.abs(Math.log(c.m / a.m)) - (a.hits + b.hits + c.hits) / (6 * f[0].hits);
    if (Math.min(l1, l2) > 10 * a.m) out.push({ off, t: [a, b, c] });
  }
  return out.sort((a, b) => a.off - b.off).slice(0, 2).map((o) => o.t);
}

/** `most` is the largest code worth looking for, in squares a side. Grass and gravel look like huge ones, and take the longest. */
export function readCode({ data, width, height }, most = 177) {
  const flat = decodeImage({ data, width, height });
  if (flat) return flat;
  const gray = toGray(data, width, height);
  for (const frac of [0.85, 1.0, 0.72]) {
    const bin = binarize(gray, width, height, frac);
    const dark = (T, u, v) => { const [x, y] = apply(T, u + 0.5, v + 0.5), i = x | 0, j = y | 0; return i >= 0 && j >= 0 && i < width && j < height ? bin[j * width + i] : 0; };
    for (const [a, b, c] of corners(findFinders(bin, width, height))) {
      const m = (a.m + b.m + c.m) / 3, est = (Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(c.x - a.x, c.y - a.y)) / (2 * m) + 7;
      const mid = Math.round((est - 17) / 4) * 4 + 17, tries = [];
      for (const dim of [mid, mid - 4, mid + 4, mid - 8, mid + 8]) {
        if (dim < 25 || dim > most) continue;
        const known = marks(dim), far = dim - 6.5, k = (dim - 10) / (dim - 7);
        const [ux, uy, vx, vy] = [b.x - a.x, b.y - a.y, c.x - a.x, c.y - a.y];
        const look = (p, q) => {
          const T = quadToQuad([[3.5, 3.5], [dim - 3.5, 3.5], [far, far], [3.5, dim - 3.5]],
            [[a.x, a.y], [b.x, b.y], [a.x + ux * (k + p) + vx * (k + q), a.y + uy * (k + p) + vy * (k + q)], [c.x, c.y]]);
          let hit = 0;
          for (const [x, y, on] of known) if (dark(T, x, y) === on) hit++;
          return { T, p, q, dim, score: hit / known.length };
        };
        const step = 0.6 / dim, reach = Math.ceil(0.14 / step);
        let best = [];
        for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
          const r = look(i * step, j * step);
          if (best.length < 6 || r.score > best[5].score) best = [...best, r].sort((x, y) => y.score - x.score).slice(0, 6);
        }
        for (const r of best.slice(0, 3)) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) tries.push(look(r.p + i * step / 4, r.q + j * step / 4));
      }
      for (const { T, dim } of tries.sort((x, y) => y.score - x.score).slice(0, 12)) {
        const r = decodeMatrix(Array.from({ length: dim }, (_, v) => Array.from({ length: dim }, (_, u) => dark(T, u, v))));
        if (r) return { ...r, dim };
      }
    }
  }
  return null;
}
