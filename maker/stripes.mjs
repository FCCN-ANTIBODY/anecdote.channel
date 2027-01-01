// Striped barcodes: Code 128, and EAN-13 with UPC-A inside it. Each checks its own sum, and two lines across must agree.
const C128 = ("212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232")
  .split(" ").map((s) => [...s].map(Number));
const EAN = ["3211", "2221", "2122", "1411", "1132", "1231", "1114", "1312", "1213", "3112"].map((s) => [...s].map(Number));
const FIRST = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** The nearest pattern to N runs from I, or -1 when none is near. */
function near(runs, i, table, n, units) {
  let sum = 0, best = -1, off = .28 * n;
  for (let k = 0; k < n; k++) sum += runs[i + k];
  if (!sum) return -1;
  table.forEach((p, v) => {
    let d = 0;
    for (let k = 0; k < n && d < off; k++) d += Math.abs(runs[i + k] * units / sum - p[k]);
    if (d < off) { off = d; best = v; }
  });
  return best;
}

/** What the values say. A, B and C are three alphabets the code switches between. */
function words(start, got) {
  let set = "ABC"[start - 103], out = "", shift = null;
  for (const v of got) {
    const s = shift ?? set;
    shift = null;
    if (s === "C") { if (v < 100) out += String(v).padStart(2, "0"); else if (v === 100) set = "B"; else if (v === 101) set = "A"; continue; }
    if (v < 64) out += String.fromCharCode(v + 32);
    else if (v < 96) out += String.fromCharCode(s === "B" ? v + 32 : v - 64);
    else if (v === 98) shift = s === "A" ? "B" : "A";
    else if (v === 99) set = "C";
    else if (v === 100 && s === "A") set = "B";
    else if (v === 101 && s === "B") set = "A";
  }
  return /[^\x20-\x7e]/.test(out) || !out.trim() ? null : out;
}

function code128(runs, i) {
  const start = near(runs, i, C128, 6, 11);
  if (start < 103) return null;
  const got = [];
  for (let at = i + 6; at + 7 <= runs.length; at += 6) {
    if (got.length > 3 && near(runs, at, [[2, 3, 3, 1, 1, 1, 2]], 7, 13) === 0) {
      const check = got.pop(), text = got.reduce((s, v, k) => s + v * (k + 1), start) % 103 === check && words(start, got);
      return text ? { format: "code_128", text } : null;
    }
    const v = near(runs, at, C128, 6, 11);
    if (v < 0 || v > 102 || got.length > 80) return null;
    got.push(v);
  }
  return null;
}

function ean13(runs, i) {
  if (i + 59 > runs.length || near(runs, i, [[1, 1, 1]], 3, 3)) return null;
  let digits = "", sides = "";
  const both = [...EAN, ...EAN.map((p) => [...p].reverse())];
  for (let k = 0; k < 6; k++) { const v = near(runs, i + 3 + k * 4, both, 4, 7); if (v < 0) return null; digits += v % 10; sides += v < 10 ? "L" : "G"; }
  if (near(runs, i + 27, [[1, 1, 1, 1, 1]], 5, 5)) return null;
  for (let k = 0; k < 6; k++) { const v = near(runs, i + 32 + k * 4, EAN, 4, 7); if (v < 0) return null; digits += v; }
  const first = FIRST.indexOf(sides), all = first + digits;
  if (first < 0 || [...all].reduce((s, d, k) => s + d * (k % 2 ? 3 : 1), 0) % 10) return null;
  return { format: "ean_13", text: all };
}

/** Where a line of greys is dark, as the lengths of its runs, from the first dark one. */
function runsOf(grey) {
  const n = grey.length, r = Math.max(12, n >> 5), sum = new Float64Array(n + 1), out = [];
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + grey[i];
  let was = false, len = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - r), b = Math.min(n, i + r + 1), dark = grey[i] < (sum[b] - sum[a]) / (b - a) - 2;
    if (dark === was) len++; else { if (out.length || was) out.push(len); was = dark; len = 1; }
  }
  return out.length || was ? [...out, len] : out;
}

export function readStripes({ data, width, height }) {
  const seen = new Map(), step = Math.max(2, Math.round(Math.min(width, height) / 400));
  const across = (n, at) => {
    const grey = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = at(i) * 4; grey[i] = data[p] * .3 + data[p + 1] * .59 + data[p + 2] * .11; }
    for (const line of [runsOf(grey), runsOf(grey.reverse())]) for (let i = 0; i + 30 < line.length; i += 2) {
      const hit = code128(line, i) ?? ean13(line, i);
      if (hit) { const k = `${hit.format} ${hit.text}`; seen.set(k, { ...hit, n: (seen.get(k)?.n ?? 0) + 1 }); }
    }
  };
  for (let y = step; y < height; y += step) across(width, (x) => y * width + x);
  for (let x = step; x < width; x += step) across(height, (y) => y * width + x);
  return [...seen.values()].filter((h) => h.n > 1).sort((a, b) => b.n - a.n).map(({ format, text }) => ({ format, text }));
}
