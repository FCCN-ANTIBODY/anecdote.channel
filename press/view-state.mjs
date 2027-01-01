// WHERE YOU WERE, and nothing else.

import { normalizeAddress, isLabel } from "./hosts.mjs";

export const VIEW_KEY = "anecdote.press.view/v1";
const MODES = ["ice", "live"];

function readAll(storage) {
  try { const v = JSON.parse(storage.getItem(VIEW_KEY) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; }
  catch { return {}; }
}

// Remember the view `skin` is showing — a place ({ address, path, mode }) or a pile on this device ({ pile, path }).
const clean = (v) => {
  if (!v || typeof v.path !== "string" || v.path.split("/").includes("..")) return null;
  if (v.pile != null) return isLabel(v.pile) ? { pile: v.pile, path: v.path } : null;
  const a = normalizeAddress(v.address == null ? "" : v.address);
  return a === null ? null : { address: a, path: v.path, mode: MODES.includes(v.mode) ? v.mode : "ice" };
};

export function remember(storage, skin, view = {}) {
  const v = clean({ path: "", ...view });
  if (!skin || !v) return false;
  const all = readAll(storage);
  all[skin] = v;
  try { storage.setItem(VIEW_KEY, JSON.stringify(all)); return true; } catch { return false; }   // quota / private mode: the session still works
}

export function recall(storage, skin) { return clean(readAll(storage)[skin]); }

// Forgetting leaves no residue: the last skin out removes the key itself.
export function forget(storage, skin) {
  const all = readAll(storage);
  delete all[skin];
  try { if (Object.keys(all).length) storage.setItem(VIEW_KEY, JSON.stringify(all)); else storage.removeItem(VIEW_KEY); } catch { /* already gone */ }
}
