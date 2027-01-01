// Composer routing — the experience core (CONSTITUTION §"Mobile LLM" / §"Responses").

import { content, fewestVerbs } from "../reducer/embedders.mjs";

// Reduce an utterance to its intent: the fewest-verbs label plus its content tokens.
export function intentOf(text, name = fewestVerbs) {
  const label = name(text || "");
  return { label, tokens: content(label) };
}

// Why a destination is or isn't offered for THIS intent.
export function verdict(intent, dest, muted = []) {
  const has = (topic) => intent.tokens.includes(topic);
  const mutedHit = muted.find(has);
  if (mutedHit) {
    return { eligible: false, by: "you", topic: mutedHit, reason: `you muted “${mutedHit}” here` };
  }
  const exclHit = (dest.excludes || []).find(has);
  if (exclHit) {
    const where = dest.kind === "atlas" ? "this Atlas’s constitution excludes" : "this Tell declines";
    return { eligible: false, by: "constitution", topic: exclHit, reason: `${where} “${exclHit}”` };
  }
  return { eligible: true, by: null, topic: null, reason: dest.kind === "atlas" ? "public · routable" : "you address this" };
}

// Build the full routing plan for an utterance against the local cache.
export function plan(text, cache = {}) {
  const intent = intentOf(text, cache.name);
  const mutes = cache.muted || {};
  const stamp = (dest) => ({ ...dest, verdict: verdict(intent, dest, mutes[dest.id] || []) });
  const sort = (list) => list
    .map(stamp)
    .sort((a, b) => (a.verdict.eligible === b.verdict.eligible ? 0 : a.verdict.eligible ? -1 : 1));
  const tells = sort(cache.tells || []);
  const atlases = sort(cache.atlases || []);
  return {
    intent,
    groups: [
      { kind: "tell", title: "Tells — you address these directly", dests: tells },
      { kind: "atlas", title: "Atlases — public, by jurisdiction", dests: atlases },
    ],
    routableCount: [...tells, ...atlases].filter((d) => d.verdict.eligible).length,
  };
}

// A prepared anecdote — what a CONFIRMED send would hand off.
export function prepare(text, dest, cache = {}) {
  const intent = intentOf(text, cache.name);
  const v = verdict(intent, dest, (cache.muted || {})[dest.id] || []);
  if (!v.eligible) throw new Error(`not routable to ${dest.id}: ${v.reason}`);
  return { to: { id: dest.id, kind: dest.kind, url: dest.url }, label: intent.label, text };
}
