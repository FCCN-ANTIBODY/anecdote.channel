// node maker/maker.test.mjs
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { validate } from "../composer/anecdote.mjs";
import { envelope, finds, gpsLines, gpsOf, line, parts } from "./xray.mjs";
import { due, next, READERS } from "./readers/index.mjs";
import { exif } from "./readers/exif.mjs";
import { format } from "./readers/file.mjs";
import { said as qrSaid } from "./readers/qr.mjs";
import { said as barSaid } from "./readers/bars.mjs";
import { colors } from "./readers/color.mjs";
import { haiku, sonnet } from "./readers/model.mjs";
import { readStripes } from "./stripes.mjs";

// lines
assert.equal(line("link", "https://a.example/T.1"), "link.https://a..example/T..1");
assert.deepEqual(parts("acres.89..56"), ["acres", "89.56"]);
assert.ok(finds("scooter test00", ["item.1.kind.electric scooter", "read.TEST0001"]) && !finds("scooter 9", ["item.1.kind.scooter"]));
assert.deepEqual(gpsOf(gpsLines({ lat: 40.5, lon: -105.25, acc: 4.2 }, "phone")), { lat: 40.5, lon: -105.25, acc: 5 });
assert.deepEqual(gpsLines({ lat: 40.123456, lon: -105.654321, acc: 4127.3 }), ["gps.near.40..12.-105..65", "gps.within.4128.meters"]);

// where a photo says it was, to the last digit the file holds: degrees, minutes, seconds as fractions, and both signs
function placed(lat, lon, [ns, ew], acc) {
  const b = new DataView(new ArrayBuffer(160)), n = acc ? 5 : 4;
  const tag = (i, id, type, count, v) => { const o = 28 + i * 12; b.setUint16(o, id); b.setUint16(o + 2, type); b.setUint32(o + 4, count); type === 2 ? b.setUint8(o + 8, v.charCodeAt(0)) : b.setUint32(o + 8, v); };
  const put = (at, fr) => fr.forEach(([a, c], i) => { b.setUint32(at + i * 8, a); b.setUint32(at + i * 8 + 4, c); });
  b.setUint32(0, 0x4d4d002a); b.setUint32(4, 8); b.setUint16(8, 1); b.setUint16(10, 0x8825); b.setUint16(12, 4); b.setUint32(14, 1); b.setUint32(18, 26); b.setUint16(26, n);
  tag(0, 1, 2, 2, ns); tag(1, 2, 5, 3, 100); tag(2, 3, 2, 2, ew); tag(3, 4, 5, 3, 124); if (acc) tag(4, 0x1f, 5, 1, 148);
  put(100, lat); put(124, lon); if (acc) put(148, [acc]);
  return exif.read({ bytes: new Uint8Array(b.buffer) });
}
assert.deepEqual(placed([[40, 1], [7, 1], [2444, 100]], [[105, 1], [39, 1], [1556, 100]], "NW", [47, 10]), ["gps.at.40..123456.-105..654322", "gps.within.5.meters"]);
assert.deepEqual(placed([[40, 1], [7407360, 1000000], [0, 1]], [[105, 1], [3925926, 100000], [0, 1]], "SE"), ["gps.at.-40..123456.105..654321", "gps.within.unstated"]);
assert.deepEqual(placed([[40, 1], [7, 1], [2444, 100]], [[105, 1], [39, 1], [1556, 100]], "NW", [4127331, 1000]), ["gps.near.40..12.-105..65", "gps.within.4128.meters"]);

// each reader's own lines
assert.deepEqual([format(Uint8Array.of(0xff, 0xd8, 0xff)), format(new TextEncoder().encode("\0\0\0\x18ftypheic\0\0\0\0")), format(new Uint8Array(20))], ["jpeg", "heic", null]);
assert.deepEqual(qrSaid("https://a.example/r/T-1?who=me"), ["code.qr.link", "link.https://a..example/r/T-1", "link.query.withheld"]);
assert.deepEqual(qrSaid("WIFI:T:WPA;S:porch;P:secret;;"), ["code.qr.wifi.network.porch"]);
assert.deepEqual(barSaid({ format: "ean_13", text: "9780306406157" }), ["code.ean_13.9780306406157", "isbn.9780306406157"]);
const px = (...c) => ({ data: Uint8ClampedArray.from(c.flatMap(([n, ...rgb]) => Array.from({ length: n }, () => [...rgb, 255]).flat())) });
assert.deepEqual(colors(px([90, 120, 100, 70], [6, 240, 80, 20])), ["color.orange"]);

// stripes: widths written by another program's encoder (zxing-cpp), whole, turned, and scratched
const BARS = [["code_128", "TEST0001", "2112142133111321132131132133111131412122222221221112242331112"], ["ean_13", "9780306406157", "11113123121112314111123111411111113232111114222112311312111"]];
function drawn(widths, { turn, scratch } = {}) {
  const unit = 3, n = [...widths].reduce((s, w) => s + Number(w), 0) * unit, W = n + 80, H = 160, at = new Uint8Array(W).fill(240);
  let x = 40, dark = true;
  for (const w of widths) { if (dark) at.fill(20, x, x + w * unit); x += w * unit; dark = !dark; }
  const [w, h] = turn ? [H, W] : [W, H], data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) data.fill(y < 20 || y > 140 || (scratch && y < 110 && Math.abs(i - y * 2 - 60) < 9) ? 240 : at[i], ...(turn ? [(i * w + H - 1 - y) * 4, (i * w + H - 1 - y) * 4 + 3] : [(y * w + i) * 4, (y * w + i) * 4 + 3]));
  return { data, width: w, height: h };
}
for (const [format, text, widths] of BARS) for (const how of [{}, { turn: true }, { scratch: true }]) assert.deepEqual(readStripes(drawn(widths, how)), [{ format, text }], `${text} ${JSON.stringify(how)}`);
assert.deepEqual(readStripes(drawn(BARS[0][2].replace("2142133", "2142331"))), [], "one that fails its own sum is not a reading");
assert.deepEqual(readStripes({ data: new Uint8ClampedArray(300 * 300 * 4).map((_, i) => (i * 7919) % 251), width: 300, height: 300 }), []);

// nothing is read twice, and a new reader leaves the others alone
const rec = { hash: "ab".repeat(32), type: "image/jpeg", readers: {} };
assert.deepEqual(due(rec, ["file", "image"]).map((r) => r.name), ["file", "exif", "qr", "bars", "color"]);
for (const r of READERS.filter((x) => x.of !== "key" && x.name !== "color")) rec.readers[r.name] = { v: r.v, lines: [] };
assert.deepEqual(due(rec, ["file", "image"]).map((r) => r.name), ["color"]);
rec.readers.qr.v = 0;
assert.deepEqual(due(rec, ["image"], true).map((r) => r.name), ["color"], "the kept copy fills gaps and never redoes a better reading");
assert.equal(next(rec).name, "haiku");
rec.readers.haiku = { v: 1, lines: ["read.ABCDE"] };
assert.equal(next(rec).name, "sonnet");
rec.readers.sonnet = { v: 1, lines: [] };
assert.equal(next(rec), undefined);

// the key: what goes, and what comes back
const answer = (over) => async (url, init) => { answer.sent = { url, ...init, body: JSON.parse(init.body) }; return { ok: true, json: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ read: ["ABCDE"], claims: [{ about: "frame", says: "id", value: "C.1", sure: "low" }], items: [{ name: "scooter", kinds: ["Scooter", "vehicle"], traits: [], sure: "high" }], unreadable: [] }) }], ...over }) }; };
const ctx = { key: "k", jpeg: "AAAA", known: ["code.qr.link"] };
assert.deepEqual(await haiku.read({ ...ctx, ask: answer() }), ["read.ABCDE", "maybe.frame.id.C..1", "item.1.claim.scooter", "item.1.kind.scooter", "item.1.kind.vehicle"]);
assert.equal(new URL(answer.sent.url).host, "api.anthropic.com");
assert.ok(answer.sent.body.model === "claude-haiku-5-5" && !answer.sent.body.fallbacks && answer.sent.body.messages[0].content[1].text.includes("code.qr.link"));
await sonnet.read({ ...ctx, ask: answer() });
assert.ok(answer.sent.body.fallbacks === "default" && answer.sent.headers["anthropic-beta"]);
for (const [ask, why] of [[answer({ stop_reason: "refusal" }), "refusal"], [async () => ({ ok: false, status: 401 }), "401"], [async () => { throw new TypeError(); }, "offline"], [answer({ content: [] }), "unparsed"]]) await assert.rejects(haiku.read({ ...ctx, ask }), { message: why });

// a post is an anecdote/v1 with receipts, and no photo in it
const a = await envelope({ at: "2027-01-01T00:00:00Z", text: "", lines: ["gps.at.1.2"] }, [rec]);
assert.ok(validate(a).ok && a.body[0].text === "ABCDE" && a.body.some((p) => p.kind === "ref" && !p.bytes));

// every file the page needs is held for when there is no network
const shell = readFileSync(new URL("../sw.js", import.meta.url), "utf8"), here = new URL("./", import.meta.url);
for (const f of readdirSync(here, { recursive: true }).filter((x) => /\.(mjs|css|html)$/.test(x) && !/\.test\./.test(x))) assert.ok(shell.includes(`"/maker/${f}"`), `sw.js holds /maker/${f}`);
console.log("ok: maker");
