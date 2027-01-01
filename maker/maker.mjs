import { envelope, finds, gpsLines, gpsOf, line, linesOf, parts } from "./xray.mjs";
import { due, next, READERS } from "./readers/index.mjs";
import { copy, picture } from "./lens.mjs";
import { keep } from "./keep.mjs";
import { defaultHash } from "../composer/anecdote.mjs";

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const icon = (name, label, onclick) => { const b = el("button", { type: "button", onclick }, $(`i-${name}`).content.cloneNode(true)); b.ariaLabel = label; return b; };

const box = await keep();
const recs = new Map((await box.all("xrays")).map((r) => [r.hash, r])), posts = await box.all("posts");
const busy = new Set(), why = new Map(), urls = new Map(), big = new Set();
let shots = [], here = [], key = await box.key().catch(() => ""), armed = null;

const save = (rec) => { recs.set(rec.hash, rec); return box.put("xrays", rec).catch((e) => console.error(e)); };
const src = (r) => { if (!urls.has(r.hash)) urls.set(r.hash, URL.createObjectURL(r.small)); return urls.get(r.hash); };

// ---- reading. What a reader has said of a photo is kept by the photo's hash, and it is not asked again.
async function run(rec, readers, ctx) {
  for (const r of readers) {
    try {
      rec.readers[r.name] = { v: r.v, lines: await r.read(ctx) };
      await save(rec);
    } catch (e) { why.set(rec.hash, line("unread", r.name, e.message)); }
    render();
  }
}

async function during(hash, work) {
  if (busy.has(hash)) return;
  busy.add(hash); why.delete(hash); render();
  try { await work(); } finally { busy.delete(hash); render(); }
}

async function take(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()), hash = (await defaultHash(bytes)).slice(7);
  if (!shots.includes(hash)) shots.push(hash);
  const rec = recs.get(hash) ?? { hash, type: file.type, small: null, readers: {} };
  recs.set(hash, rec);
  if (!due(rec, ["file", "image"]).length) return render();
  await during(hash, async () => {
    await run(rec, due(rec, ["file"]), { bytes });
    const img = await picture(file, bytes);
    if (!img) return why.set(hash, "unread.image");
    rec.small ??= await copy(img, 1568);
    await run(rec, due(rec, ["image"]), { img });
  });
}

const see = (hash) => during(hash, async () => {
  const rec = recs.get(hash), url = await new Promise((ok) => { const f = new FileReader(); f.onload = () => ok(f.result); f.readAsDataURL(rec.small); });
  const known = READERS.filter((r) => r.of !== "file").flatMap((r) => rec.readers[r.name]?.lines ?? []); // never where or when
  await run(rec, [next(rec)], { key, known, jpeg: url.split(",")[1] });
});

/** A reader that came after a photo did reads the copy kept here. */
async function fill() {
  for (const rec of [...recs.values()]) {
    const late = rec.small ? due(rec, ["image"], true) : [];
    if (late.length) await during(rec.hash, async () => run(rec, late, { img: await picture(rec.small, new Uint8Array()) }));
  }
}

// ---- showing
// A spot gets a pin. A coarse fix gets its whole circle on screen, and no pin.
function maps({ lat, lon, acc }) {
  const apple = /iPhone|iPad|Macintosh/.test(navigator.userAgent), wide = acc * 2.5 / 111320, tall = Math.max(.01, Math.cos(lat * Math.PI / 180));
  if (acc > 100) return apple ? `https://maps.apple.com/frame?center=${lat},${lon}&span=${wide.toFixed(4)},${(wide / tall).toFixed(4)}` : `geo:${lat},${lon}?z=${Math.max(1, Math.floor(Math.log2(360 * tall / wide)))}`;
  return apple ? `maps:?q=${lat},${lon}` : `geo:${lat},${lon}?q=${lat},${lon}`;
}
const seek = (q) => { $("find").value = q; render(); $("find").scrollIntoView({ block: "start" }); };
const list = (lines, failed) => el("ul", {}, ...lines.map((ln) => {
  const at = gpsOf([ln]) && gpsOf([ln, ...lines.filter((l) => l.startsWith("gps.within."))]);
  return el("li", {}, at ? el("a", { href: maps(at), textContent: ln }) : el("button", { type: "button", textContent: ln, onclick: () => seek(parts(ln).at(-1)) }));
}), ...(failed ? [el("li", { className: "why", textContent: failed })] : []));

function shot(hash, drop) {
  const r = recs.get(hash), side = el("div", { className: "side" });
  if (r?.small) {
    const img = el("img", { src: src(r), alt: "", onclick() { big.has(hash) ? big.delete(hash) : big.add(hash); render(); } });
    side.append(img);
  }
  const acts = el("div", {});
  if (key && r?.small && next(r)) { const b = icon("eye", `Read with ${next(r).name}`, () => see(hash)); b.disabled = busy.has(hash); acts.append(b); }
  if (drop) acts.append(icon("x", "Remove", drop));
  side.append(acts);
  return el("div", { className: `shot${busy.has(hash) ? " busy" : ""}${big.has(hash) ? " big" : ""}`, ariaBusy: String(busy.has(hash)) }, side, list(linesOf(r), why.get(hash)));
}

const when = (p) => p.photos.flatMap((h) => linesOf(recs.get(h))).filter((l) => l.startsWith("taken.at.")).map((l) => parts(l)[2]).sort().at(-1) ?? p.at;
function ago(t) {
  const s = (Date.now() - Date.parse(t)) / 1000;
  for (const [n, u] of [[86400, "d"], [3600, "h"], [60, "m"]]) if (s >= n) return `${Math.floor(s / n)}${u}`;
  return s < -300 ? new Date(t).toLocaleDateString() : "now";
}

function card(p) {
  const out = icon("out", "Share", async () => {
    const a = await envelope(p, p.photos.map((h) => recs.get(h)).filter(Boolean));
    const f = new File([JSON.stringify(a, null, 1)], `anecdote-${p.at.slice(0, 10)}-${p.id.slice(0, 6)}.json`, { type: "application/json" });
    if (navigator.canShare?.({ files: [f] })) return navigator.share({ files: [f] }).catch(() => {});
    const url = URL.createObjectURL(f), link = el("a", { href: url, download: f.name });
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60e3);
  });
  const bin = icon("bin", armed === p.id ? "Delete, sure" : "Delete", async () => {
    if (armed !== p.id) { armed = p.id; return render(); }
    posts.splice(posts.indexOf(p), 1);
    await box.drop("posts", p.id); // its x-rays stay, so the photo is never paid for twice
    render();
  });
  bin.classList.toggle("armed", armed === p.id);
  const t = el("time", { dateTime: when(p), textContent: ago(when(p)), title: new Date(when(p)).toLocaleString() });
  return el("article", {}, el("header", {}, t, out, bin), ...(p.text ? [el("p", { textContent: p.text })] : []),
    ...(p.lines.length ? [list(p.lines)] : []), ...p.photos.map((h) => shot(h)));
}

function render() {
  $("shots").replaceChildren(...shots.map((h) => shot(h, () => { shots = shots.filter((x) => x !== h); render(); })), ...(here.length ? [el("div", { className: "shot" }, el("span"), list(here))] : []));
  $("post").disabled = !$("say").value.trim() && !shots.length && !here.length;
  $("pin").ariaPressed = String(here.length > 0);
  $("keyed").ariaPressed = String(!!key);
  $("find").hidden = !posts.length;
  const q = $("find").value;
  $("feed").replaceChildren(...posts.filter((p) => finds(q, [p.text.replace(/\./g, ".."), ...p.lines, ...p.photos.flatMap((h) => linesOf(recs.get(h)))]))
    .sort((a, b) => (when(a) < when(b) ? 1 : -1)).map(card));
}

// ---- making
$("add").onchange = async function () {
  const files = [...this.files];
  this.value = "";
  for (const f of files) await take(f).catch((e) => console.error(e));
};
$("say").oninput = () => { $("post").disabled = !$("say").value.trim() && !shots.length && !here.length; };
$("find").oninput = render;
$("pin").onclick = () => {
  if (here.length) { here = []; return render(); }
  navigator.geolocation?.getCurrentPosition(({ coords: c }) => { here = gpsLines({ lat: c.latitude, lon: c.longitude, acc: c.accuracy }, "phone"); render(); },
    () => { here = []; $("pin").animate?.([{ translate: "-4px" }, { translate: "4px" }, { translate: 0 }], 200); }, { enableHighAccuracy: true, timeout: 15000 });
};
$("keyed").onclick = () => { $("key").hidden = !$("key").hidden; $("keyed").ariaExpanded = String(!$("key").hidden); if (!$("key").hidden) { const i = $("key").firstElementChild; i.value = key; i.focus(); } };
$("key").firstElementChild.onchange = async function () { key = this.value.trim(); await box.setKey(key); render(); };
$("make").onsubmit = async (e) => {
  e.preventDefault();
  if (document.activeElement === $("key").firstElementChild) { $("key").hidden = true; return; }
  const text = $("say").value.trim();
  if (!text && !shots.length && !here.length) return;
  const p = { id: crypto.randomUUID(), at: new Date().toISOString(), text, photos: shots, lines: here };
  posts.push(p);
  shots = []; here = []; $("say").value = ""; $("find").value = "";
  render();
  await box.put("posts", p);
  navigator.storage?.persist?.();
};
document.addEventListener("click", (e) => { if (armed && !e.target.closest(".armed")) { armed = null; render(); } });

render();
document.documentElement.dataset.ready = "1";
fill().catch((e) => console.error(e));
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { type: "module" }).catch(() => {});
