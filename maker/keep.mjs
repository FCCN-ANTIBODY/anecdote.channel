// What this device keeps: x-rays by the photo's hash, posts, and the key, sealed so that a copy of the store can't be read.
const open = () => new Promise((ok, no) => {
  const r = indexedDB.open("anecdote-maker", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore("xrays", { keyPath: "hash" }); r.result.createObjectStore("posts", { keyPath: "id" }); r.result.createObjectStore("own"); };
  r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => no(r.error);
});

export async function keep() {
  const db = await open().catch(() => null), loose = { xrays: new Map(), posts: new Map(), own: new Map() };
  const run = (store, mode, f) => new Promise((ok, no) => {
    const tx = db.transaction(store, mode), r = f(tx.objectStore(store));
    tx.oncomplete = () => ok(r.result); tx.onerror = tx.onabort = () => no(tx.error);
  });
  const at = (store, v, k) => k ?? v[store === "xrays" ? "hash" : "id"];
  const box = {
    get: (s, k) => (db ? run(s, "readonly", (o) => o.get(k)) : Promise.resolve(loose[s].get(k))),
    all: (s) => (db ? run(s, "readonly", (o) => o.getAll()) : Promise.resolve([...loose[s].values()])),
    put: (s, v, k) => (db ? run(s, "readwrite", (o) => o.put(v, k)) : Promise.resolve(loose[s].set(at(s, v, k), v))),
    drop: (s, k) => (db ? run(s, "readwrite", (o) => o.delete(k)) : Promise.resolve(loose[s].delete(k))),
  };
  return {
    ...box,
    async key() {
      const k = await box.get("own", "key");
      return k ? new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: k.iv }, k.lock, k.sealed)) : "";
    },
    async setKey(text) {
      if (!text) return box.drop("own", "key");
      const lock = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]), iv = crypto.getRandomValues(new Uint8Array(12));
      return box.put("own", { lock, iv, sealed: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, lock, new TextEncoder().encode(text)) }, "key");
    },
  };
}
