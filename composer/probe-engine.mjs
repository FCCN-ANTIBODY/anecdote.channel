// probeEngine: the PRESENCE-AND-DEGRADE sibling of open-engine.

import { openEngineByName } from "./open-engine.mjs";

export const DEFAULT_TIMEOUT_MS = 8000;

const TIMED_OUT = Symbol("probe-engine.timeout");

// Race a pending promise against a timeout that RESOLVES.
function raceTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => resolve(TIMED_OUT), ms);
    promise.then(
      (v) => { clearTimeout(t); resolve(v); },
      (e) => { clearTimeout(t); reject(e); },
    );
  });
}

// Probe for a model capability by canonical name.
export async function probeEngine(name, { platformKey, embed, timeoutMs = DEFAULT_TIMEOUT_MS, openByName = openEngineByName, ...rest } = {}) {
  if (!platformKey) throw new Error("probe-engine: needs the consumer's pinned platformKey");
  if (typeof embed !== "function") throw new Error("probe-engine: needs an embed(url) transport (git-enough embedBottle in the browser)");

  let captured = null;
  const capturingEmbed = async (url) => { const h = await embed(url); captured = h; return h; };
  const attempt = openByName(name, { embed: capturingEmbed, platformKey, ...rest });

  try {
    const result = await raceTimeout(attempt, timeoutMs);
    if (result === TIMED_OUT) {
      // Give up now; if the embed lands late, reclaim its frame so a slow handshake doesn't leak.
      Promise.resolve().then(async () => {
        try { await attempt; } catch {}
        if (captured && typeof captured.teardown === "function") { try { captured.teardown(); } catch {} }
      });
      return { present: false, name, reason: `no READY within ${timeoutMs}ms — the bottle offered nothing` };
    }
    return {
      present: true, name, url: result.url,
      client: result.client, module: result.module, verified: result.verified,
      teardown: result.teardown,
    };
  } catch (e) {
    // openEngineByName already tore the embed down on throw. Inauthentic install or a failed load land here.
    return { present: false, name, reason: "install/load failed: " + ((e && e.message) || String(e)) };
  }
}

// Walk a PREFERENCE LIST of canonical names for a capability tag and return the first that probes present.
export async function resolveCapability({ tag, names = [], platformKey, embed, timeoutMs, probe } = {}) {
  const tryOne = probe || ((name) => probeEngine(name, { platformKey, embed, timeoutMs }));
  const attempts = [];
  for (const name of names) {
    const r = await tryOne(name, tag);
    attempts.push({ name, present: !!(r && r.present), reason: r && r.reason });
    if (r && r.present) return { ...r, tag, attempts };
  }
  return { present: false, tag, attempts, reason: names.length ? `no listed ${tag} model is available` : "no candidate names" };
}
