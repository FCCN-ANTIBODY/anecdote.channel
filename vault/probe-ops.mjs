// the ENGINE half: the vault's domain ops, composed into a bottle's op surface alongside the common…

export function vaultOps({ store, promote } = {}) {
  if (!store || typeof store.read !== "function" || typeof store.stat !== "function")
    throw new Error("vault-op: needs a store (vault-store.mjs)");
  return {
    "vault.stat": async (_input, api) => { api.emit({ stat: store.stat() }); },
    "vault.read": async (input, api) => { api.emit({ bytes: await store.read(input.offset, input.length) }); },
    "vault.verify": async (_input, api) => { api.emit({ stat: await store.verifyAll() }); },
    ...(typeof promote === "function"
      ? { "vault.promote": async (input, api) => { api.emit({ promoted: await promote(input.receipt) }); } }
      : {}),
  };
}

export default vaultOps;
