// Web Worker: hosts an embedder off the main thread and answers id-tagged RPCs from model-bus.mjs.

import { toyEmbed, fewestVerbs } from "../reducer/embedders.mjs";
import { reduceWithNlp } from "../reducer/pos-schedule.mjs";

const REAL = new URLSearchParams(self.location.search).get("real") === "1";

let embedImpl = (text) => Array.from(toyEmbed(text));   // default backend
let backend = "toy";

// The `name` seam: POS-guided fewest-verbs reduction over the vendored compromise bundle.
let nameImpl = (text) => fewestVerbs(text || "");
async function tryPosReduce() {
  const nlp = (await import("../runtime/compromise.bundle.mjs")).default;
  nlp("smoke test");                                    // surface a load failure here, not on first RPC
  return (text) => reduceWithNlp(nlp, text || "");
}

async function tryMiniLm() {
  // VENDORED browser runtime — committed under /runtime/, no node_modules, no CDN (see DELIVERY.md).
  const { pipeline, env } = await import("../runtime/transformers.bundle.mjs");
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  // Page/worker-RELATIVE strings, not full hrefs: a full-URL localModelPath breaks transformers' tokenizer loading.
  env.localModelPath = "../models/";                  // -> <base>/models/Xenova/...
  env.backends.onnx.wasm.wasmPaths = "../runtime/";   // vendored onnx wasm + loader
  const extract = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", {
    dtype: "q8",
    progress_callback: (p) => self.postMessage({ type: "progress", ...p }),
  });
  // Smoke-test one embed so a non-callable-tokenizer failure surfaces here and we fall back to toy.
  await extract("ready?", { pooling: "mean", normalize: true });
  return async (text) => Array.from((await extract(text, { pooling: "mean", normalize: true })).data);
}

(async () => {
  try { nameImpl = await tryPosReduce(); }             // the reducer's real `name`, independent of the embed backend
  catch (e) { self.postMessage({ type: "progress", status: "name-fallback", message: String(e?.message || e) }); }
  if (REAL) {
    try { embedImpl = await tryMiniLm(); backend = "minilm"; }
    catch (e) { self.postMessage({ type: "progress", status: "fallback", message: String(e?.message || e) }); }
  }
  self.postMessage({ type: "ready", backend });
})();

// Serialize RPCs: the transformers pipeline is not reentrant — concurrent embed() calls.
let queue = Promise.resolve();
self.addEventListener("message", (ev) => {
  const { cmd, id, text } = ev.data || {};
  if (id == null) return;                       // dormant: only respond to addressed RPCs
  queue = queue.then(async () => {
    try {
      if (cmd === "embed") self.postMessage({ id, result: await embedImpl(text || "") });
      else if (cmd === "name") self.postMessage({ id, result: nameImpl(text || "") });
      else self.postMessage({ id, error: `unknown cmd: ${cmd}` });
    } catch (e) {
      self.postMessage({ id, error: String(e?.message || e) });
    }
  });
});
