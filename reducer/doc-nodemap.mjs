// the positional GROUPER: a generic nested node-map of a document (study demo).

import { content } from "./embedders.mjs";

// The subtractive namer (v0): what the reducer does today — the content words of the combined text, capped.
export function subtractiveNamer(text, cap = 6) {
  const toks = [...new Set(content(text))];
  return toks.slice(0, cap).join(" ") + (toks.length > cap ? " …" : "");
}

// ---- build the positional node-map ---------------------------------------------------------------------
export function nodemap(text, { namer = subtractiveNamer } = {}) {
  const termsIn = (s, e) => {                                   // content words in [s,e), each with a cursor
    const seg = text.slice(s, e), out = [], re = /[A-Za-z][A-Za-z'-]+/g; let m;
    while ((m = re.exec(seg))) {
      const w = m[0];
      if (content(w).length) out.push({ kind: "term", label: w.toLowerCase(), span: { start: s + m.index, end: s + m.index + w.length } });
    }
    return out;
  };
  const lineNodes = (s, e) => {                                 // split a block into non-blank lines
    const out = []; let ls = s;
    for (const piece of text.slice(s, e).split("\n")) {
      const le = ls + piece.length;
      if (piece.trim()) {
        const a = ls + (piece.length - piece.trimStart().length), b = a + piece.trim().length;
        out.push({ kind: "line", label: namer(text.slice(a, b)), span: { start: a, end: b }, children: termsIn(a, b) });
      }
      ls = le + 1;                                              // +1 for the consumed "\n"
    }
    return out;
  };
  // blocks: runs separated by a blank line.
  const blocks = []; const re = /\n[ \t]*\n/g; let start = 0, m;
  const pushBlock = (s, e) => {
    const raw = text.slice(s, e); if (!raw.trim()) return;
    const a = s + (raw.length - raw.trimStart().length), b = a + raw.trim().length;
    blocks.push({ kind: "block", label: namer(text.slice(a, b)), span: { start: a, end: b }, children: lineNodes(a, b) });
  };
  while ((m = re.exec(text))) { pushBlock(start, m.index); start = re.lastIndex; }
  pushBlock(start, text.length);

  return { kind: "doc", label: namer(text.slice(0, Math.min(text.length, 400))), span: { start: 0, end: text.length }, children: blocks };
}

// ---- locate: a reduced question -> a cursor + its GENEALOGY + the raw text to read ----------------------
export function locate(map, question) {
  const q = new Set(content(question));
  let best = null, bestScore = 0, bestPath = [];
  const walk = (node, path) => {
    const here = [...path, node];
    const termSet = collectTerms(node);
    const score = [...termSet].filter((t) => q.has(t)).length;
    if (score > bestScore || (score === bestScore && score > 0 && here.length > bestPath.length)) {
      best = node; bestScore = score; bestPath = here;
    }
    for (const c of node.children || []) walk(c, here);
  };
  walk(map, []);
  if (!best || bestScore === 0) return { found: false, reason: "no term in this document matches the question" };
  // Widen the yank: if we landed on a term, read the nearest line (or block) ancestor instead of the word.
  let read = best;
  if (best.kind === "term") {
    for (let i = bestPath.length - 1; i >= 0; i--) {
      if (bestPath[i].kind === "line" || bestPath[i].kind === "block") { read = bestPath[i]; break; }
    }
  }
  return {
    found: true,
    span: best.span,          // the precise anchor cursor (may be a bare term)
    read: read.span,          // the span to yank raw text from (widened to the enclosing line/block)
    genealogy: bestPath.map((n) => ({ kind: n.kind, label: n.label })),
    matched: [...collectTerms(best)].filter((t) => q.has(t)),
  };
}

export function collectTerms(node) {
  const out = new Set();
  const go = (n) => { if (n.kind === "term") out.add(n.label); for (const c of n.children || []) go(c); };
  go(node); return out;
}

// yank the raw text at a span (the answer always comes from the bytes, never the labels).
export function slice(text, span) { return text.slice(span.start, span.end); }

// ---- a small inspector -------------------------------------------------------------------------------
export function printMap(node, text, depth = 0) {
  const pad = "  ".repeat(depth);
  const peek = node.kind === "term" ? "" : `  «${text.slice(node.span.start, node.span.start + 40).replace(/\n/g, " ")}${node.span.end - node.span.start > 40 ? "…" : ""}»`;
  console.log(`${pad}${node.kind}: ${node.label}${peek}`);
  if (node.kind !== "term") for (const c of node.children || []) printMap(c, text, depth + 1);
}
