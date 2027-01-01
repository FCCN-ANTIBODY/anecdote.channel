// the CONSUMER bootstrap that closes the install loop.

import { verifyInstall as defaultVerify } from "./install.mjs";
import { loadInstall as defaultLoad } from "./install-loader.mjs";
import { engineBottleUrl } from "./bottle-uri.mjs";

const firstFrame = (res) => (res && Array.isArray(res.frames) && res.frames.length ? res.frames[0] : null);

// client: a connected probe client exposing invoke(op, input, opts) => Promise<{ frames }>.
export async function openEngine(client, { platformKey, verify, load, wire, loadOpts } = {}) {
  if (!client || typeof client.invoke !== "function") throw new Error("open-engine: needs a connected probe client (invoke)");
  if (!platformKey) throw new Error("open-engine: needs the consumer's pinned platformKey");

  const manifest = firstFrame(await client.invoke("install", {})); // Rung 0: no confirmation to read blobs
  const verified = await (verify || defaultVerify)(manifest, { platformKey });
  if (!verified.ok) throw new Error("open-engine: install did not verify against the pin: " + (verified.reason || "unknown"));

  const loaded = await (load || defaultLoad)(verified, loadOpts || {});
  const wireFn = wire || ((module, invoke) => {
    const make = module && (module.default || module.make);
    if (typeof make !== "function") throw new Error("open-engine: the install entry must default-export make(invoke)");
    return make(invoke);
  });

  try {
    return { client: wireFn(loaded.module, client.invoke), module: loaded.module, revoke: loaded.revoke, verified };
  } catch (e) {
    loaded.revoke(); // a bad entry shape leaves no Blob URLs behind
    throw e;
  }
}

// The consumer's FRONT DOOR: resolve a storage adapter NAME to its canonical engine bottle.
export async function openEngineByName(adapter, { embed, platformKey, ...rest } = {}) {
  if (typeof embed !== "function") throw new Error("open-engine: openEngineByName needs an embed(url) transport");
  const url = engineBottleUrl(adapter);
  if (!url) throw new Error("open-engine: '" + adapter + "' is not a resolvable engine name");
  const embedded = await embed(url);
  try {
    const opened = await openEngine(embedded.client, { platformKey, ...rest });
    return { ...opened, url, teardown: embedded.teardown };
  } catch (e) {
    if (embedded && typeof embedded.teardown === "function") embedded.teardown();
    throw e;
  }
}

export default openEngine;
