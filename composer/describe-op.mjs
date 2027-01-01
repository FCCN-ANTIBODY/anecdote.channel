// the SELF-DESCRIPTION half of the bottle grammar.

export const DESCRIBE = "anecdote.describe/v1";

// Shape gate for a descriptor: minimal on purpose.
export function isDescriptor(d) {
  return !!d && d.schema === DESCRIBE && typeof d.as_of === "string" && d.as_of.length > 0;
}

// Vend one op, `describe`, that emits the pre-crunched descriptor.
export function describeOps({ descriptor } = {}) {
  if (!isDescriptor(descriptor))
    throw new Error("describe-op: needs a descriptor ({ schema:'" + DESCRIBE + "', as_of, … })");
  return {
    // Rung 0 — read-only. The whole snapshot; the caller sifts.
    "describe": async (_input, api) => { api.emit(descriptor); },
  };
}

export default describeOps;
