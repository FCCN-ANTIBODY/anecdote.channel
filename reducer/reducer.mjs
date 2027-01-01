// Anecdote reducer — the merge-only label core (CONSTITUTION §"Mobile LLM" / §"Responses").

export function cos(a, b) {            // a, b are unit vectors
  let d = 0;
  for (let i = 0; i < a.length; i++) d += a[i] * b[i];
  return d;
}

export class Reducer {
  // embed: (text) => (unit vector | Promise<unit vector>) — the pinned instrument name.
  constructor({ embed, name, assignT = 0.5, mergeT = 0.62, reducerVersion = "toy/v0" }) {
    this.embed = embed;
    this.name = name;
    this.assignT = assignT;
    this.mergeT = mergeT;
    this.reducerVersion = reducerVersion;   // a label's vec is derived; this is its constitution_sha
    this.labels = [];                       // { id, name, vec, members:[text], aliases:[name] }
    this._n = 0;
  }

  async _mint(text) {
    const name = await this.name(text);     // name may be sync (heuristic v0) or async (generative v1)
    const l = { id: ++this._n, name, vec: await this.embed(name), members: [], aliases: [] };
    this.labels.push(l);
    return l;
  }

  // Assign an utterance to every label it clears assignT for (multi-label); mint if none.
  async assign(text) {
    const v = await this.embed(text);
    let hits = this.labels
      .map((l) => [l, cos(v, l.vec)])
      .filter(([, s]) => s >= this.assignT)
      .sort((a, b) => b[1] - a[1])
      .map(([l]) => l);
    if (!hits.length) hits = [await this._mint(text)];
    for (const l of hits) l.members.push(text);
    return hits;
  }

  // Merge-only ratchet to a fixpoint.
  ratchet() {
    let merges = 0;
    for (;;) {
      let did = false;
      outer:
      for (let i = 0; i < this.labels.length; i++) {
        for (let j = i + 1; j < this.labels.length; j++) {
          if (cos(this.labels[i].vec, this.labels[j].vec) >= this.mergeT) {
            const A = this.labels[i], B = this.labels[j];   // keep the earlier as canonical
            A.members.push(...B.members);                    // one way: B folds into A
            A.aliases.push(B.name, ...B.aliases);
            this.labels.splice(j, 1);
            merges++; did = true;
            break outer;
          }
        }
      }
      if (!did) break;        // fixpoint: no pair within mergeT remains
    }
    return merges;
  }

  // Coarse, publishable view: each label, how many utterances collided on it, its aliases.
  summary() {
    return this.labels
      .map((l) => ({ name: l.name, count: l.members.length, aliases: l.aliases }))
      .sort((a, b) => b.count - a.count);
  }

  // ---- Local cache (CONSTITUTION §"Mobile LLM") ---------------------------------------

  toJSON() {
    return {
      reducerVersion: this.reducerVersion,
      _n: this._n,
      labels: this.labels.map(({ id, name, members, aliases }) => ({ id, name, members, aliases })),
    };
  }

  // Rebuild a reducer from a snapshot, RE-DERIVING every vector from its durable name with the supplied embedder.
  static async from(snapshot, opts) {
    const r = new Reducer(opts);
    if (snapshot && snapshot.reducerVersion && snapshot.reducerVersion !== r.reducerVersion) {
      throw new Error(
        `reducerVersion mismatch: snapshot "${snapshot.reducerVersion}" != embedder "${r.reducerVersion}". ` +
        `Re-reduce from source utterances under the new embedder rather than reusing stale vectors.`
      );
    }
    const labels = (snapshot && snapshot.labels) || [];
    r.labels = await Promise.all(labels.map(async (l) => ({
      id: l.id,
      name: l.name,
      vec: await r.embed(l.name),                 // derived, not loaded
      members: l.members ? [...l.members] : [],
      aliases: l.aliases ? [...l.aliases] : [],
    })));
    r._n = (snapshot && snapshot._n) || r.labels.reduce((m, l) => Math.max(m, l.id || 0), 0);
    return r;
  }

  // Persist the snapshot through a pluggable, domain-scoped store (see store.mjs).
  async save(store, key = "anecdote:dictionary") {
    await store.set(key, JSON.stringify(this.toJSON()));
  }

  // Load a snapshot through a store and re-derive.
  static async load(store, key = "anecdote:dictionary", opts) {
    const raw = await store.get(key);
    return Reducer.from(raw ? JSON.parse(raw) : null, opts);
  }
}
