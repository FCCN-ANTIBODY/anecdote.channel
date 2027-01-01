// THE DEVICE'S OWN BOOK OF BOTTLES.

export const BOOK_KEY = "anecdote.bottle-book";
export const ENTRY = "anecdote.bottle-entry/v1";

// A bottle host: <label>.<storage> — one label deep on each side (the bottle-uri grammar's anchor).
const HOST = /^[a-z0-9][a-z0-9-]*\.[a-z0-9][a-z0-9-]*$/;

export function isEntry(e) {
  return !!e && e.schema === ENTRY && typeof e.host === "string" && HOST.test(e.host)
    && typeof e.saved_at === "string" && e.saved_at.length > 0;
}

export function readBook(storage) {
  try {
    const raw = storage.getItem(BOOK_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter(isEntry) : [];
  } catch { return []; }
}

function writeBook(storage, entries) {
  try { storage.setItem(BOOK_KEY, JSON.stringify(entries)); return true; }
  catch { return false; } // quota/private mode: the session still works, persistence doesn't
}

// The deliberate act: remember a bottle.
export function saveBottle(storage, { host, kind = null, label = "", descriptor = null } = {}, { now } = {}) {
  if (!host || !HOST.test(host)) throw new Error("bottle-book: not a bottle host: " + host);
  const at = now || new Date().toISOString();
  const book = readBook(storage);
  const prior = book.find((e) => e.host === host);
  const entry = {
    schema: ENTRY, host,
    kind: kind || (prior && prior.kind) || null,        // the SIGNED kind, when the caller verified one
    label: label || (prior && prior.label) || "",
    descriptor: descriptor || (prior && prior.descriptor) || null,  // last SELF-REPORT seen (cache, not truth)
    saved_at: (prior && prior.saved_at) || at,
    seen_at: at,
  };
  const next = [...book.filter((e) => e.host !== host), entry].sort((a, b) => a.host.localeCompare(b.host));
  writeBook(storage, next);
  return next;
}

// The mild rung of deletion: the book stops knowing the name, with no residue in this storage.
export function forgetBottle(storage, host) {
  const next = readBook(storage).filter((e) => e.host !== host);
  if (next.length) writeBook(storage, next);
  else { try { storage.removeItem(BOOK_KEY); } catch { /* already gone */ } }  // an empty book leaves NO key behind
  return next;
}

// Sift the book. `kind` filters on the signed macro kind.
export function siftBook(storage, { kind = null, q = null } = {}) {
  let list = readBook(storage);
  if (kind) list = list.filter((e) => e.kind === kind);
  if (q) {
    const needle = String(q).toLowerCase();
    list = list.filter((e) =>
      e.host.includes(needle) || (e.label || "").toLowerCase().includes(needle)
      || (e.descriptor ? JSON.stringify(e.descriptor).toLowerCase().includes(needle) : false));
  }
  return list;
}

// The probe surface: how a chamber-side tool (the journal's picker) reads the book.
export function bookOps({ storage } = {}) {
  if (!storage) throw new Error("bottle-book: bookOps needs the Elevated storage");
  return {
    "bottles.list": async (input, api) => { api.emit({ bottles: siftBook(storage, input || {}) }); },
    "bottles.save": async (input, api) => { api.emit({ bottles: saveBottle(storage, input || {}) }); },
    "bottles.forget": async (input, api) => { api.emit({ bottles: forgetBottle(storage, input && input.host) }); },
  };
}
