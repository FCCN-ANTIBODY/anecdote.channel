// the composer, vended as probe-line capabilities (Milestone: Origin).

import { intentOf, prepare } from "./route.mjs";
import { build } from "./anecdote.mjs";
import { sign } from "./sign.mjs";
import { mintNonce, record } from "./consent.mjs";

export function composerOps(deps = {}) {
  if (!deps.identity) throw new Error("probe-ops: need a device identity");
  if (!deps.store) throw new Error("probe-ops: need a trove store");
  return {
    // Rung 0 — the LM as an assistive labeler, summoned on demand. One request → one frame.
    label: async (input, api) => {
      const intent = intentOf((input && input.text) || "", deps.name);
      api.emit({ label: intent.label, tokens: intent.tokens });
    },

    // Rung 1 — build + sign on the device key + keep the receipt. `input` = { text, destination, attachments? }.
    "sign-anecdote": async (input, api) => {
      await api.tick();                                  // yield → check-cancel BEFORE any persist
      const dest = input.destination;
      const routed = prepare(input.text, dest, { name: deps.name });
      const anecdote = await build(routed, input.attachments || [], { hash: deps.hash });
      const nonce = mintNonce({ randomBytes: deps.randomBytes });
      const signed = await sign(anecdote, deps.identity, { agent: deps.agent, nonce });
      const receipt = await record(deps.store, signed);  // the receipt stays in OUR trove
      api.emit({ receipt: { nonce: receipt.nonce, label: receipt.label, by: receipt.by, status: receipt.status },
                 to: { id: dest.id, kind: dest.kind } });
    },
  };
}
