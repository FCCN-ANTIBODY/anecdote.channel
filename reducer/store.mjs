// Local cache for the reducer's label dictionary (CONSTITUTION §"Mobile LLM").

// In-memory store. Private to the process, gone when it exits — "in memory" by construction.
export function memoryStore() {
  const m = new Map();
  return {
    async get(key) { return m.has(key) ? m.get(key) : null; },
    async set(key, value) { m.set(key, value); },
    async delete(key) { m.delete(key); },
  };
}

// Browser IndexedDB store. IndexedDB is partitioned per-origin by the browser.
export function idbStore(dbName = "anecdote", storeName = "dictionary") {
  if (typeof indexedDB === "undefined") {
    throw new Error("idbStore() requires a browser IndexedDB; use memoryStore() outside the browser.");
  }
  const open = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(storeName);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  const tx = async (mode, fn) => {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const t = db.transaction(storeName, mode);
        const os = t.objectStore(storeName);
        const out = fn(os);
        t.oncomplete = () => resolve(out._result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
    } finally {
      db.close();
    }
  };
  const wrap = (req) => { const box = {}; req.onsuccess = () => { box._result = req.result; }; return box; };
  return {
    async get(key) { return (await tx("readonly", (os) => wrap(os.get(key)))) ?? null; },
    async set(key, value) { await tx("readwrite", (os) => wrap(os.put(value, key))); },
    async delete(key) { await tx("readwrite", (os) => wrap(os.delete(key))); },
  };
}
