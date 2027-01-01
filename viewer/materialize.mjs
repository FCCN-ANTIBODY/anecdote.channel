// where git materializes its files here (#91).

import { anecdoteUrl } from "./anecdote-url.mjs";
import { fetchFileAt } from "../git-enough/fetch-pack.mjs";

const dec = new TextDecoder();

// The path-keyed cache. `label` is the pile's own local name (viewer/repos.mjs's registry label).
export function materializedStore(store) {
  if (!store) throw new Error("materialize: need a {get,set,delete} store");
  const key = (label, path) => anecdoteUrl("repo", `${label}/${path}`);
  return {
    async get(label, path) { return (await store.get(key(label, path))) || null; },
    async put(label, path, { oid, tip, content }) {
      const record = { oid, tip: tip ?? null, content, fetchedAt: Date.now() };
      await store.set(key(label, path), record);
      return record;
    },
    async delete(label, path) { await store.delete(key(label, path)); },
  };
}

// Fetch-and-cache one file. `current` is { oid, tip? } from a listing the caller already ran.
export async function hydrateFile(materialized, { url, credential, label, path, treeOid, current, inflate, fetch } = {}) {
  if (!current || !current.oid) throw new Error("materialize: need the current oid from a listing");
  const cached = await materialized.get(label, path);
  if (cached && cached.oid === current.oid) return { ...cached, fromCache: true };

  const f = await fetchFileAt({ url, credential, treeOid, path, inflate, fetch });
  if (!f) return null;
  const record = await materialized.put(label, path, { oid: f.oid, tip: current.tip, content: f.content });
  return { ...record, fromCache: false };
}

// Convenience for the common case: decode a materialized record's content as text.
export function asText(record) { return record ? dec.decode(record.content) : null; }
