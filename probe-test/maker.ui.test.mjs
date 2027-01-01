// The maker in real Chromium: a drawn photo in, its x-rays out and kept, the same photo not read again, the key asked
// only when pressed, and all of it there with the origin gone. Run: node probe-test/maker.ui.test.mjs
import { findChromium, withPage } from "./harness.mjs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0;
const ok = (c, m) => { if (!c) { console.error("FAIL: " + m); fails++; } else console.log("  ok: " + m); };
const chromium = findChromium();
if (!chromium) { console.log("skip: no chromium in this environment (set CHROMIUM=/path/to/chromium to run)"); process.exit(0); }

// A test photo, plainly one: a QR tag with an invented number, drawn in the page.
const DRAW = `(async () => {
  const { encodeQR } = await import("/composer/qr-encode.mjs");
  const g = Object.assign(document.createElement("canvas"), { width: 900, height: 700 }).getContext("2d");
  g.fillStyle = "#e8641e"; g.fillRect(0, 0, 900, 700); g.fillStyle = "#fff"; g.fillRect(300, 200, 330, 330); g.fillStyle = "#000";
  const m = encodeQR("https://scooters.example/TEST-0001").modules;
  m.forEach((row, y) => [...row].forEach((on, x) => Number(on) && g.fillRect(320 + x * 290 / m.length, 220 + y * 290 / m.length, 290 / m.length + .5, 290 / m.length + .5)));
  window.photo = new File([await new Promise((f) => g.canvas.toBlob(f, "image/jpeg", .9))], "x.jpg", { type: "image/jpeg" });
})()`;
const ADD = `(() => { const d = new DataTransfer(); d.items.add(window.photo); const i = document.getElementById("add"); i.files = d.files; i.onchange(); })()`;
const LINES = `[...document.querySelectorAll("#shots li")].map((l) => l.textContent)`, SETTLED = `document.querySelectorAll("#shots .shot").length === 1 && !document.querySelector(".busy") && document.querySelectorAll("#shots li").length > 0`;
const ready = (page) => page.waitFor("document.documentElement.dataset.ready === '1'");

await withPage({ chromium, origins: { "anecdote.channel": { root } } }, async (page, { server }) => {
  const url = server.urlFor("anecdote.channel", "/maker/");
  await page.goto(url); await ready(page);
  ok(await page.eval("document.body.innerText.trim()") === "", "the page says nothing");
  ok(await page.eval(`[...document.querySelectorAll("button, input, textarea")].every((n) => n.getAttribute("aria-label"))`), "and every control has a name for a screen reader");

  await page.eval(DRAW); await page.eval(ADD); await page.waitFor(SETTLED);
  const lines = await page.eval(LINES);
  ok(["format.jpeg", "exif.none", "code.qr.link", "link.https://scooters..example/TEST-0001", "color.orange"].every((l) => lines.includes(l)), "each reader's lines show: " + lines.join(" | "));
  ok(await page.eval(`!document.querySelector("#shots [aria-label^=Read]")`), "with no key, no model is offered");

  await page.eval(`(() => { window.asked = []; window.fetch = async (u, i) => { asked.push([String(u), i.body]); return { ok: true, json: async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ read: ["ABCDE"], claims: [], items: [], unreadable: [] }) }] }) }; };
    const k = document.querySelector("#key input"); k.value = "test-key"; k.onchange(); })()`);
  await page.waitFor(`!!document.querySelector("#shots [aria-label='Read with haiku']")`);
  ok(await page.eval("asked.length") === 0, "giving a key sends nothing");
  await page.eval(`document.querySelector("#shots [aria-label='Read with haiku']").click()`);
  await page.waitFor(`${LINES}.includes("read.ABCDE")`);
  ok(await page.eval("asked.length === 1 && asked[0][0].startsWith('https://api.anthropic.com/') && !/gps|taken/.test(asked[0][1].slice(-400))"), "pressing it asks once");

  await page.eval(`(() => { document.getElementById("say").value = "by the fence"; document.getElementById("make").requestSubmit(); })()`);
  await page.waitFor(`document.querySelectorAll("article").length === 1`);
  await page.waitFor(`(async () => !!(await navigator.serviceWorker.ready) && !!(await (await caches.open("anecdote-held")).match("/maker/readers/model.mjs")))()`, { timeout: 60000 });
  const stored = await page.eval(`new Promise((f) => { const r = indexedDB.open("anecdote-maker", 1); r.onsuccess = () => { const q = r.result.transaction("own").objectStore("own").get("key"); q.onsuccess = () => f([q.result.lock.extractable, new TextDecoder().decode(q.result.sealed).includes("test-key")]); }; })`);
  ok(stored.join() === "false,false", "the key is kept sealed, under a lock that can't be taken out");

  server.close(); // the origin is gone
  await page.goto(url); await ready(page);
  ok(await page.eval(`fetch("/gone-" + Date.now()).then(() => false, () => true)`), "the origin answers nothing");
  ok(await page.eval(`document.querySelector("article").innerText.includes("read.ABCDE")`), "with the origin gone it opens, and what was read is still here");
  await page.eval(`window.fetch = () => { throw new Error("no") }`);
  await page.eval(DRAW); await page.eval(ADD); await page.waitFor(SETTLED);
  ok((await page.eval(LINES)).includes("read.ABCDE"), "the same photo again comes back with all its lines, unasked");
  await page.eval(`(() => { const f = document.getElementById("find"); f.value = "orange abcd"; f.oninput(); })()`);
  ok(await page.eval(`document.querySelectorAll("article").length`) === 1, "found by any words its lines say");
  await page.eval(`(() => { const f = document.getElementById("find"); f.value = "green"; f.oninput(); })()`);
  ok(await page.eval(`document.querySelectorAll("article").length`) === 0, "and not by others");

  const pinned = (acc) => page.eval(`(() => { Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (f) => f({ coords: { latitude: 40.123456, longitude: -105.654321, accuracy: ${acc} } }) } });
    const p = document.getElementById("pin"); if (p.ariaPressed === "true") p.click(); p.click(); return document.querySelector("#shots a").textContent + " " + document.querySelector("#shots a").href; })()`);
  ok(await pinned(8) === "gps.at.40..123456.-105..654321 geo:40.123456,-105.654321?q=40.123456,-105.654321", "a fix to a few meters is a spot, with a pin");
  ok(await pinned(4127.3) === "gps.near.40..12.-105..65 geo:40.12,-105.65?z=11", "one to a few kilometers is an area, with none");
});
if (fails) process.exit(1);
console.log("maker.ui: all ok");
