// the ENGINE half of the install grammar.

import { INSTALL } from "./install.mjs";

// Vend one op, `install`, that emits the pre-minted manifest.
export function installOps({ manifest } = {}) {
  if (!manifest || manifest.schema !== INSTALL || !manifest.entry || !Array.isArray(manifest.blobs) || !manifest.blobs.length)
    throw new Error("install-op: needs a minted install manifest ({ schema:'" + INSTALL + "', entry, blobs })");
  return {
    // Rung 0 — read-only. Hand back the whole signed manifest; the consumer verifies it against its own pin.
    "install": async (_input, api) => { api.emit(manifest); },
  };
}

export default installOps;
