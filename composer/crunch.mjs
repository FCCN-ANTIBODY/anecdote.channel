// Crunch — the ranking brain for the "chase your meaning" proof.

import { cos } from "../reducer/reducer.mjs";

export { cos as cosineSim };

// dict: [{ label, vec }] (all vectors from the SAME embedder/backend as queryVec).
export function nearest(queryVec, dict, n = 5) {
  if (!queryVec || !dict?.length) return [];
  return dict
    .map((d, i) => ({ label: d.label, score: cos(queryVec, d.vec), i }))
    .sort((a, b) => (b.score - a.score) || (a.i - b.i))
    .slice(0, Math.max(0, n))
    .map(({ label, score }) => ({ label, score }));
}

// Trailing debounce — the crunch fires after you pause, "chasing" not racing every keystroke.
export function debounce(fn, ms = 180) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
