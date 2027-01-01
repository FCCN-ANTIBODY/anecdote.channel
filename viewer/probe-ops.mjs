// the system viewer as probe-line capabilities (docs/system-viewer.md).

import { repoListView } from "./repos.mjs";
import { repoDetail, readFile } from "./repo-detail.mjs";
import { parseAnecdoteUrl } from "./anecdote-url.mjs";
import { enumerateAll } from "./enumerators.mjs";
import { pollView } from "./poll.mjs";
import { mergeAtlasIndex } from "./atlas-index.mjs";
import { atlasView, matchOffline } from "./atlas-offline.mjs";

export function viewerOps({ registry, storage, judge } = {}) {
  if (!registry) throw new Error("viewer ops: need a repoRegistry");
  const resolve = (idOrLabel) => {
    const p = parseAnecdoteUrl(idOrLabel);
    return registry.get(p ? p.id : idOrLabel);
  };
  return {
    // Rung 0 — the account-page index of everything you host locally.
    "viewer.repos": async (_input, api) => { api.emit({ view: repoListView(registry) }); },

    // Rung 0 — the mixed Atlas feed (#90, docs/atlas-index.md).
    "viewer.atlasFeed": async (_input, api) => { api.emit({ view: mergeAtlasIndex(registry) }); },

    // Rung 0 — what's ACTUALLY on the device: raw storage surfaces.
    "viewer.storage": async (_input, api) => { api.emit({ storage: await enumerateAll(storage || {}) }); },

    // Rung 0 — open a repo on ice: its commit timeline + tree at a ref.
    "viewer.repo": async (input, api) => {
      const entry = resolve(input.id);
      if (!entry) return api.emit({ error: "no such repo", repo: input.id });
      api.emit({ repo: input.id, label: entry.label, kind: entry.kind, downstreams: entry.downstreams,
                 detail: repoDetail(entry.repo, { ref: input.ref, limit: input.limit }) });
    },

    // Rung 0 — open a poll pile as its data object: question + mini-constitution + options with a live tally.
    "viewer.poll": async (input, api) => {
      const entry = resolve(input.id);
      if (!entry) return api.emit({ error: "no such repo", repo: input.id });
      const view = pollView(entry, { ref: input.ref, now: input.now });
      if (view.error) return api.emit({ error: view.error, repo: input.id });
      api.emit({ repo: input.id, view });
    },

    // Rung 0 — a single file's contents at a ref (the on-ice document view; text-decoded).
    "viewer.file": async (input, api) => {
      const entry = resolve(input.id);
      if (!entry) return api.emit({ error: "no such repo", repo: input.id });
      const f = readFile(entry.repo, input.ref, input.path);
      api.emit(f ? { repo: input.id, path: input.path, content: new TextDecoder().decode(f.content), size: f.size }
                 : { error: "no such file", path: input.path });
    },

    // Rung 0 — the offline Atlas (civic-node#73).
    "atlas.view": async (input, api) => {
      const entry = resolve(input.id);
      if (!entry || entry.kind !== "atlas.snapshot") return api.emit({ error: "no such atlas copy", repo: input.id });
      const view = atlasView(entry);
      api.emit(view ? { repo: input.id, view } : { error: "empty atlas copy", repo: input.id });
    },

    // Rung 0 read over the local slice + the SAME matcher contract working for you offline.
    "atlas.match": async (input, api) => {
      const entry = resolve(input.id);
      if (!entry || entry.kind !== "atlas.snapshot") return api.emit({ error: "no such atlas copy", repo: input.id });
      const view = atlasView(entry);
      if (!view) return api.emit({ error: "empty atlas copy", repo: input.id });
      api.emit({ repo: input.id, result: await matchOffline(view, { judge: judge || null, needs: input.needs || [] }) });
    },
  };
}
