// From estray lib/exif.mjs, and the camera's make and model added.
// When, where and on what a photo says it was taken. JPEG, HEIC and DNG.
const find = (b, from = 0) => {
  for (let i = from; i < b.length - 14; i++) {
    if (b[i] === 0x45 && b[i + 1] === 0x78 && b[i + 2] === 0x69 && b[i + 3] === 0x66 && !b[i + 4] && !b[i + 5] && tiff(b, i + 6)) return i + 6;
  }
  return -1;
};
const tiff = (b, i) => (b[i] === 0x49 && b[i + 1] === 0x49 && b[i + 2] === 42 && !b[i + 3]) || (b[i] === 0x4d && b[i + 1] === 0x4d && !b[i + 2] && b[i + 3] === 42);
const SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

export function taken(bytes) {
  const base = tiff(bytes, 0) ? 0 : find(bytes);
  if (base < 0) return {};
  const dv = new DataView(bytes.buffer, bytes.byteOffset + base, bytes.byteLength - base), le = bytes[base] === 0x49;
  const u16 = (o) => dv.getUint16(o, le), u32 = (o) => dv.getUint32(o, le);

  function ifd(at) {
    const tags = {};
    for (let i = 0, n = u16(at); i < n; i++) {
      const o = at + 2 + i * 12, type = u16(o + 2), count = u32(o + 4), size = (SIZE[type] ?? 0) * count;
      if (!size || size > 4096) continue;
      const p = size > 4 ? u32(o + 8) : o + 8;
      if (p + size > dv.byteLength) continue;
      if (type === 2) tags[u16(o)] = String.fromCharCode(...new Uint8Array(dv.buffer, dv.byteOffset + p, count)).replace(/\0.*$/s, '').trim();
      else if (type === 3) tags[u16(o)] = [u16(p)];
      else if (type === 4) tags[u16(o)] = [u32(p)];
      else if (type === 5) tags[u16(o)] = Array.from({ length: count }, (_, k) => u32(p + k * 8) / u32(p + k * 8 + 4));
    }
    return tags;
  }

  const out = {};
  try {
    const top = ifd(u32(4));
    out.make = top[0x010f]; out.model = top[0x0110];
    if (top[0x8769]) {
      const e = ifd(top[0x8769][0]), m = /^(\d{4}):(\d\d):(\d\d) (\d\d:\d\d:\d\d)/.exec(e[0x9003] ?? '');
      const zone = /^[+-]\d\d:\d\d$/.test(e[0x9011] ?? '') ? e[0x9011] : ''; // with none, the reader's own zone
      const when = m && Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}${zone}`);
      if (when) out.t = new Date(when).toISOString();
    }
    if (top[0x8825]) {
      const g = ifd(top[0x8825][0]);
      const deg = (v, ref, neg) => v?.length === 3 && ref ? (v[0] + v[1] / 60 + v[2] / 3600) * (ref[0] === neg ? -1 : 1) : NaN;
      const lat = deg(g[2], g[1], 'S'), lon = deg(g[4], g[3], 'W');
      if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon)) out.at = { lat, lon, acc: g[0x1f]?.[0] > 0 ? g[0x1f][0] : undefined };
    }
  } catch { /* cut short or malformed: what was read so far stands */ }
  return out;
}
