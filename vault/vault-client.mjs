// the vault CLIENT: the "request half" the vault engine delivers over the install grammar.

const dataFrame = (res, key) => (res && res.frames ? res.frames.find((f) => f && f[key] !== undefined) || res.frames[0] || null : null);

export function makeVaultClient(invoke) {
  if (typeof invoke !== "function") throw new Error("vault-client: needs a probe invoke(op, input, opts)");
  const confirmed = (op, input) => invoke(op, input, { confirmed: true });
  return {
    // the whole picture: { total, members, workingSet, residentBytes, verifiedBytes, complete, … }
    stat: () => invoke("vault.stat", {}).then((r) => { const f = dataFrame(r, "stat"); return f ? f.stat : null; }),
    // the seek: logical bytes [offset, offset+length) → Uint8Array, pulled through the shard VFS
    read: (offset, length) => invoke("vault.read", { offset, length }).then((r) => { const f = dataFrame(r, "bytes"); return f ? f.bytes : null; }),
    // page every member once, verifying each (the intake→seal pass) → the resulting stat
    verify: () => invoke("vault.verify", {}).then((r) => { const f = dataFrame(r, "stat"); return f ? f.stat : null; }),
    // Rung 1 — the crown-gated commit of staged shards into the user's durable vault → the promote result
    promote: (receipt) => confirmed("vault.promote", { receipt }).then((r) => { const f = dataFrame(r, "promoted"); return f ? f.promoted : null; }),
  };
}

export default makeVaultClient;
