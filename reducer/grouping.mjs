// the LATE GROUPING PASS: upgrade a node-map's STALLED labels with a typifying namer, IF one is available…

import { resolveCapability } from "../composer/probe-engine.mjs";
import { collectTerms, slice } from "./doc-nodemap.mjs";

// A node is STALLED (worth regrouping) when it is not a term and its subtree holds MORE THAN ONE distinct content…
export function isStalled(node) {
  return node && node.kind !== "term" && collectTerms(node).size > 1;
}

// Re-label the stalled nodes of a map with an async typifying `namer`.
export async function regroup(map, text, { namer, onlyStalled = true } = {}) {
  if (typeof namer !== "function") return map; // no grouper held → keep the subtractive labels
  const walk = async (node) => {
    if (!node || node.kind === "term") return;
    if (!onlyStalled || isStalled(node)) {
      const label = await namer(slice(text, node.span));
      if (label) node.label = String(label);
    }
    for (const c of node.children || []) await walk(c);
  };
  await walk(map);
  return map;
}

// The `namer` capability CONTRACT, made concrete: a resolved namer capability's client exposes a typifying name op.
export function namerFromCapability(cap) {
  if (!cap || !cap.present || !cap.client) return null;
  const c = cap.client;
  if (typeof c.name === "function") return async (text) => c.name(text);
  if (typeof c.invoke === "function") return async (text) => {
    const res = await c.invoke("name", { text });
    return res && (res.label ?? (Array.isArray(res.frames) ? res.frames[0] : res));
  };
  return null;
}

// Probe the models hub's preference list for a `namer` and return an async namer + its teardown, or a null namer…
export async function resolveGroupingNamer({ platformKey, embed, names = ["flan-t5-namer"], timeoutMs, resolve } = {}) {
  const cap = resolve
    ? await resolve({ tag: "namer", names, platformKey, embed, timeoutMs })
    : await resolveCapability({ tag: "namer", names, platformKey, embed, timeoutMs });
  const namer = namerFromCapability(cap);
  return {
    present: !!namer,
    namer,
    reason: namer ? undefined : (cap && cap.reason) || "no namer capability available",
    teardown: () => { try { cap && cap.teardown && cap.teardown(); } catch {} },
  };
}
