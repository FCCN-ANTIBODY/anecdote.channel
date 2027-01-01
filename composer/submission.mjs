// the BACKEND-BLIND core of answering a poll (docs/backend-seam.md).

export const SUBMISSION_SCHEMA = "tell.submission/v1";
// The default mailbox address a QR assumes when it names none.
export const CANONICAL_REPO = "FCCN-ANTIBODY/tell.anecdote.channel";
const REPO_RE = /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/;

// Parse a Tell QR into the answer config. `input` is a URL, a raw query string, or a params object.
export function parseQR(input, { canonicalRepo = CANONICAL_REPO } = {}) {
  let search = "", hash = "";
  if (input && typeof input === "object" && !(input instanceof URL)) {
    return normalize(input, { canonicalRepo, rawQuery: toQuery(input) });
  }
  const s = String(input || "");
  if (s.includes("://") || s.startsWith("data:") || s.startsWith("http")) {
    try { const u = new URL(s); search = u.search.replace(/^\?/, ""); hash = (u.hash || "").replace(/^#/, ""); } catch {}
  } else if (s.startsWith("#")) { hash = s.replace(/^#/, ""); }
  else { search = s.replace(/^\?/, ""); }

  const out = {};
  const take = (src) => { try { new URLSearchParams(src).forEach((v, k) => { if (!(k in out)) out[k] = v; }); } catch {} };
  take(search); take(hash);
  const rawQuery = search || hash;      // where bin/qr puts the params; hash is the fallback
  return normalize(out, { canonicalRepo, rawQuery });
}

// Remove the `post=` credential pair from a raw query, preserving the rest byte-for-byte.
function stripCred(q) {
  return String(q || "").replace(/(?:^|&)post=[^&]*/g, "").replace(/^&/, "");
}

function normalize(cfg, { canonicalRepo, rawQuery }) {
  const loaded = !!(cfg.pile && cfg.poll && cfg.round && cfg.tok);
  const options = (cfg.opts ? String(cfg.opts).split(",") : []).map((s) => s.trim()).filter(Boolean);
  const repo = cfg.repo && REPO_RE.test(cfg.repo) ? cfg.repo : canonicalRepo;
  return {
    loaded,
    // ---- anecdote's namespace: self-describing, promised, read by the core -----------------------
    pile: cfg.pile, poll: cfg.poll, round: cfg.round, tok: cfg.tok,
    type: cfg.type || "open", asker: cfg.asker || "", guidance: cfg.guidance || "",
    // the TERMS pointer (antidote docs/faces.md — "the constitution of the question").
    constitution: /^sha256:[0-9a-f]{64}$/.test(cfg.constitution || "") ? cfg.constitution : "",
    question: cfg.q || (cfg.pile && cfg.poll ? `Reply to ${cfg.pile} / ${cfg.poll}` : ""),
    options, sig: cfg.sig || null,  // SUGGESTED answers (may be empty); sig is anecdote's provenance
    rawQuery: stripCred(rawQuery),  // the credential NEVER rides in the provenance field or the submission body
    // ---- the backend namespace: opaque to the core — CARRIED, NEVER READ here --------------------
    backend: {
      repo,                         // OWNER/NAME address the adapter resolves (never a URL the core builds)
      canonical: /^[0-9]+$/.test(cfg.canonical || "") ? String(cfg.canonical) : null, // the poll's one thread
      cred: cfg.post || null,       // legacy semi-public post token (decoded), if any
      submitUrl: /^https:\/\//.test(cfg.submit || "") ? cfg.submit : null,   // a relay address (`submit=`), https-only
    },
  };
}

function toQuery(obj) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj)) if (v != null) p.set(k, String(v));
  return p.toString();
}

// The tell.submission/v1 block for a chosen answer.
export function submissionBlock(cfg, answer, { ts } = {}) {
  const block = {
    schema: SUBMISSION_SCHEMA,
    pile: cfg.pile, poll: cfg.poll, round: cfg.round,
    type: cfg.type || "open", asker: cfg.asker || "",
    shown_guidance: cfg.guidance || "",
  };
  // the terms pointer rides only when the poll carries one, so every prior block stays byte-identical.
  if (cfg.constitution) block.constitution = cfg.constitution;
  block.tok = cfg.tok; block.answer = answer; block.ts = ts || new Date().toISOString();
  if (cfg.sig) block.qr = cfg.rawQuery;   // carry the signed QR verbatim for the Tell to verify provenance
  return block;
}

// The view-model a chamber renders: the question + guidance + SUGGESTED options.
export function answerView(cfg) {
  if (!cfg.loaded) return {
    loaded: false,
    why: {
      rawQueryBytes: (cfg.rawQuery || "").length,
      params: [...new Set([...new URLSearchParams(cfg.rawQuery || "").keys()])],
      missing: ["pile", "poll", "round", "tok"].filter((k) => !cfg[k]),
    },
  };
  return {
    loaded: true,
    pile: cfg.pile, poll: cfg.poll, round: cfg.round, type: cfg.type,
    question: cfg.question, guidance: cfg.guidance, signed: !!cfg.sig,   // repo is the backend's namespace — not surfaced here
    constitution: cfg.constitution || "",  // the terms pointer, surfaced so the respondent SEES the law their answer wears
    alwaysCustom: true,                                             // anecdote's invariant
    options: cfg.options.map((o) => ({ answer: o })),              // suggestions only, no destinations
  };
}
